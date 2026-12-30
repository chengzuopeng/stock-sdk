import { afterEach, describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { AbortedError, RequestClient, clearClientScopedCaches } from '../../../../src/core';
import { SentimentService } from '../../../../src/sdk/sentimentService';
import { server } from '../../../mocks/server';

const RANK = 'https://emappdata.eastmoney.com/stockrank/getAllCurrentList';
const QUOTE = 'https://qt.gtimg.cn/';

// 2026-12-29 东财实测榜单节选。腾讯对应两只股票的行情用 GBK 返回。
const first = { sc: 'SZ002212', rk: 1, rc: 0, hisRc: 1 };
const second = { sc: 'SZ002086', rk: 2, rc: 0, hisRc: 7 };
const third = { sc: 'SZ000837', rk: 3, rc: 0, hisRc: 0 };
const ranking = { code: 0, status: 0, message: 'OK', data: [second, third, first] };
const quoteA = 'v_sz002212="51~\xcc\xec\xc8\xda\xd0\xc5~002212~10.25~9.32~9.24~2314812~1290701~1024111~10.25~339647~10.24~4035~10.23~297~10.22~199~10.21~145~0.00~0~0.00~0~0.00~0~0.00~0~0.00~0~~20261229161251~0.93~9.98~10.25~9.01~10.25/2314812/2276713057~2314812~227671";';
const quoteB = 'v_sz002086="51~\xb6\xab\xb7\xbd\xba\xa3\xd1\xf3~002086~6.79~6.35~5.72~6891100~3803354~3087746~6.79~62264~6.78~13834~6.77~2840~6.76~1097~6.75~3062~6.80~12532~6.81~4472~6.82~5299~6.83~3851~6.84~2292~~20261229161312~0.44~6.93~6.98~5.72~6.79/6891100/4257713699~6891100~425771";';

function prices(text: string) {
  return new HttpResponse(Uint8Array.from(Buffer.from(text, 'latin1')));
}

function setup() {
  const client = new RequestClient({ retry: { maxRetries: 0 } });
  const service = new SentimentService(client);
  const calls = vi.fn();
  server.use(http.post(RANK, async ({ request }) => {
    calls(request.headers.get('content-type'), await request.json());
    return HttpResponse.json(ranking);
  }));
  return { client, service, calls };
}

describe('sentiment.popularity', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('POST 固定前 100，按 rk 排名和市场代码补价，保留缺报价的条目', async () => {
    const { calls, service } = setup();
    server.use(http.get(QUOTE, () => prices(quoteB + quoteA)));
    const result = await service.getPopularity();
    expect(calls).toHaveBeenCalledWith(expect.stringContaining('application/json'), {
      appId: 'appId01', globalId: '786e4c21-70dc-435a-93bb-38', marketType: '', pageNo: 1, pageSize: 100,
    });
    expect(result).toEqual([
      { rank: 1, code: '002212', name: '天融信', rankChange: null, price: 10.25, change: 0.93,
        changePercent: 9.98, source: 'eastmoney', quoteSource: 'tencent' },
      { rank: 2, code: '002086', name: '东方海洋', rankChange: null, price: 6.79, change: 0.44,
        changePercent: 6.93, source: 'eastmoney', quoteSource: 'tencent' },
      { rank: 3, code: '000837', name: null, rankChange: null, price: null, change: null,
        changePercent: null, source: 'eastmoney', quoteSource: null },
    ]);
  });

  it('报价市场与排名市场不符时不合并', async () => {
    const { service } = setup();
    server.use(http.get(QUOTE, () => prices(quoteA.replace('51~', '1~'))));
    const [item] = await service.getPopularity({ pageSize: 1 });
    expect(item).toMatchObject({ code: '002212', quoteSource: null, price: null });
  });

  it('先分页后补价，关闭补价及空页均不请求行情', async () => {
    const { calls, service } = setup();
    const quotes = vi.fn();
    server.use(http.get(QUOTE, ({ request }) => {
      quotes(new URL(request.url).searchParams.get('q'));
      return prices(quoteB);
    }));
    const noQuote = await service.getPopularity({ includeQuotes: false });
    expect(noQuote.every((r) => r.price === null && r.name === null)).toBe(true);
    noQuote[0].code = 'modified';
    expect(await service.getPopularity({ page: 2 })).toEqual([]);
    expect(quotes).not.toHaveBeenCalled();
    const [row] = await service.getPopularity({ page: 2, pageSize: 1 });
    expect(row).toMatchObject({ code: '002086', rank: 2, price: 6.79 });
    expect(quotes).toHaveBeenCalledExactlyOnceWith('sz002086');
    expect((await service.getPopularity({ includeQuotes: false }))[0].code).toBe('002212');
    expect(calls).toHaveBeenCalledTimes(1);
  });

  it('报价失败只降级本次调用，并发复用排名和报价，下一次可补回', async () => {
    const { calls, service } = setup();
    const quotes = vi.fn()
      .mockImplementationOnce(() => new HttpResponse(null, { status: 503 }))
      .mockImplementation(() => prices(quoteA));
    server.use(http.get(QUOTE, () => quotes()));
    const [a, b] = await Promise.all([service.getPopularity(), service.getPopularity()]);
    expect(a).toEqual(b);
    expect(a).toHaveLength(3);
    expect(a[0].price).toBeNull();
    expect(quotes).toHaveBeenCalledTimes(1);
    expect((await service.getPopularity())[0].price).toBe(10.25);
    expect(calls).toHaveBeenCalledTimes(1);
    expect(quotes).toHaveBeenCalledTimes(2);
  });

  it('用户取消补价时继续抛出 ABORTED', async () => {
    const { client, service } = setup();
    vi.spyOn(client, 'getTencentQuote').mockRejectedValue(new AbortedError());
    await expect(service.getPopularity()).rejects.toMatchObject({ code: 'ABORTED' });
  });

  it.each([
    [{ code: 1, message: 'error' }, 'UPSTREAM_ERROR'],
    [{ ...ranking, data: [] }, 'UPSTREAM_EMPTY'],
    [{ ...ranking, data: [first, first] }, 'PARSE_ERROR'],
    [{ ...ranking, data: [first, { ...third, rk: 1 }] }, 'PARSE_ERROR'],
    [{ ...ranking, data: [null] }, 'PARSE_ERROR'],
    [{ ...ranking, data: [{ ...first, sc: 'invalid' }] }, 'PARSE_ERROR'],
    [{ ...ranking, data: [{ ...first, rk: 0 }] }, 'PARSE_ERROR'],
    [{}, 'PARSE_ERROR'],
  ] as const)('排名异常不缓存，允许下次重取（%#）', async (response, code) => {
    const { service } = setup();
    server.use(http.post(RANK, () => HttpResponse.json(response), { once: true }));
    await expect(service.getPopularity()).rejects.toMatchObject({ code, provider: 'eastmoney' });
    expect(await service.getPopularity({ includeQuotes: false })).toHaveLength(3);
  });

  it('缓存按实例隔离、30 秒过期、支持 clearCaches', async () => {
    const { service, calls, client } = setup();
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const read = (s = service) => s.getPopularity({ includeQuotes: false });
    await read();
    await read();
    expect(calls).toHaveBeenCalledTimes(1);
    await read(new SentimentService(new RequestClient()));
    expect(calls).toHaveBeenCalledTimes(2);
    now.mockReturnValue(1_030_001);
    await read();
    expect(calls).toHaveBeenCalledTimes(3);
    clearClientScopedCaches(client);
    await read();
    expect(calls).toHaveBeenCalledTimes(4);
  });

  it('非法分页及补价选项在请求前报错', async () => {
    const { service, calls } = setup();
    for (const options of [{ page: 0 }, { pageSize: 1.5 }, { includeQuotes: 'false' }]) {
      await expect(service.getPopularity(options as never)).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    }
    expect(calls).not.toHaveBeenCalled();
  });
});
