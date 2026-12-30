import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { server } from '../../../mocks/server';
import { clearClientScopedCaches, RequestClient } from '../../../../src/core';
import { ReferenceService } from '../../../../src/sdk/referenceService';
import { fetchShareCapital } from '../../../../src/providers/eastmoney/shareCapital';

const URL_F10 = 'https://datacenter.eastmoney.com/securities/api/data/v1/get';

// 2026-12-29 美的集团共 699 条。每页各保留一条真实记录，缩小测试样本。
const samples = [
  {
    END_DATE: '2026-12-10 00:00:00', TOTAL_SHARES: 7482118810, LIMITED_SHARES: 92419654,
    UNLIMITED_SHARES: 7389699156, LISTED_A_SHARES: 6738850656, FREE_SHARES: 7482118810, CHANGE_REASON: '回购',
  },
  {
    END_DATE: '2025-07-22 00:00:00', TOTAL_SHARES: 7673009587, LIMITED_SHARES: 104288890,
    UNLIMITED_SHARES: 7568720697, LISTED_A_SHARES: 6917872197, FREE_SHARES: 7673009587, CHANGE_REASON: '自主行权',
  },
  {
    END_DATE: '2018-02-23 00:00:00', TOTAL_SHARES: 6581721297, LIMITED_SHARES: 217327910,
    UNLIMITED_SHARES: 6364393387, LISTED_A_SHARES: 6364393387, FREE_SHARES: 6581721297, CHANGE_REASON: '自主行权',
  },
  {
    END_DATE: '2000-04-07 00:00:00', TOTAL_SHARES: 10368660, LIMITED_SHARES: 0,
    UNLIMITED_SHARES: 0, LISTED_A_SHARES: 0, FREE_SHARES: 0, CHANGE_REASON: '公司成立',
  },
].map((row) => ({ SECUCODE: '000333.SZ', SECURITY_CODE: '000333', ...row }));

function report(data: Record<string, unknown>[], pages = 1, count = data.length) {
  return HttpResponse.json({ success: true, code: 0, result: { data, pages, count } });
}

describe('reference.shareCapital', () => {
  it('收全上游页并按日期范围、顺序和分页返回；多次调用复用完整历史', async () => {
    const params: URLSearchParams[] = [];
    server.use(http.get(URL_F10, ({ request }) => {
      const query = new URL(request.url).searchParams;
      params.push(query);
      return report([samples[Number(query.get('pageNumber')) - 1]], 4, 4);
    }));
    const service = new ReferenceService(new RequestClient());
    const [history, ascending] = await Promise.all([
      service.getShareCapital('sz000333'),
      service.getShareCapital('000333.SZ', { startDate: '20180223', endDate: '2025-07-22', order: 'asc' }),
    ]);
    expect(params.map((q) => q.get('pageNumber')).sort()).toEqual(['1', '2', '3', '4']);
    expect(params[0].get('reportName')).toBe('RPT_F10_EH_EQUITY');
    expect(params[0].get('filter')).toBe('(SECUCODE="000333.SZ")');
    expect(params[0].get('pageSize')).toBe('200');
    expect(history.map((r) => r.date)).toEqual(['2026-12-10', '2025-07-22', '2018-02-23', '2000-04-07']);
    expect(history[0]).toEqual({
      code: '000333', date: '2026-12-10', timestamp: Date.parse('2026-12-10T00:00:00+08:00'),
      tz: 'Asia/Shanghai', totalShares: 7482118810, limitedShares: 92419654,
      unlimitedShares: 7389699156, listedAShares: 6738850656, freeShares: 7482118810,
      changeReason: '回购', source: 'eastmoney',
    });
    expect(history[3].limitedShares).toBe(0);
    expect(ascending.map((r) => r.date)).toEqual(['2018-02-23', '2025-07-22']);
    expect(await service.getShareCapital('000333', {
      order: 'asc', startDate: '2018-02-23', pageSize: 1, page: 2,
    })).toEqual([history[1]]);
    expect(await service.getShareCapital('000333', { page: 2 })).toEqual([]);
    history[0].totalShares = null;
    expect((await service.getShareCapital('000333', { pageSize: 1 }))[0].totalShares).toBe(7482118810);
    expect(params).toHaveLength(4);
  });

  it('旧版 Node 最小字段可复用，缺失股份数不转成 0', async () => {
    server.use(http.get(URL_F10, () => report([
      { SECUCODE: '603392.SH', END_DATE: '2024-12-31', TOTAL_SHARES: 190_000_000 },
      { SECUCODE: '603392.SH', END_DATE: '2025-03-25', TOTAL_SHARES: 200_000_000, CHANGE_REASON: '增发' },
    ])));
    const result = await fetchShareCapital(new RequestClient(), '603392.SH');
    expect(result).toMatchObject([
      { date: '2025-03-25', totalShares: 200_000_000, changeReason: '增发' },
      { date: '2024-12-31', totalShares: 190_000_000, limitedShares: null, changeReason: null },
    ]);
  });

  it('失败页不能缓存为完整历史，重试从第一页开始', async () => {
    let firstPageCalls = 0;
    server.use(http.get(URL_F10, ({ request }) => {
      const page = new URL(request.url).searchParams.get('pageNumber');
      if (page === '1') {
        firstPageCalls++;
        return report([samples[0]], 2, 2);
      }
      if (firstPageCalls === 1) return HttpResponse.json({ result: null, success: false, code: 9201 });
      return report([samples[1]], 2, 2);
    }));
    const service = new ReferenceService(new RequestClient());
    await expect(service.getShareCapital('000333')).rejects.toMatchObject({ code: 'UPSTREAM_ERROR' });
    await expect(service.getShareCapital('000333')).resolves.toHaveLength(2);
    expect(firstPageCalls).toBe(2);
  });

  it.each([
    { change: { SECUCODE: '600519.SH' }, code: 'UPSTREAM_ERROR' },
    { change: { SECURITY_CODE: '600519' }, code: 'UPSTREAM_ERROR' },
    { change: { END_DATE: '2025-02-29' }, code: 'PARSE_ERROR' },
    { change: { END_DATE: samples[0].END_DATE }, code: 'UPSTREAM_ERROR' },
  ])('拒绝混股、非法日期及重复日期 $change', async ({ change, code }) => {
    server.use(http.get(URL_F10, () => report([samples[0], { ...samples[1], ...change }])));
    const service = new ReferenceService(new RequestClient());
    await expect(service.getShareCapital('000333')).rejects.toMatchObject({ code });
  });

  it('有效格式无数据时返回空数组', async () => {
    server.use(http.get(URL_F10, () => HttpResponse.json({
      success: false, code: 9201, result: null, message: '返回数据为空',
    })));
    await expect(new ReferenceService(new RequestClient()).getShareCapital('000000')).resolves.toEqual([]);
  });

  it('拒绝将无交易所后缀的代码拼到 F10 过滤条件', async () => {
    await expect(fetchShareCapital(new RequestClient(), '000333')).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
    });
  });

  it('日期区间两端均包含，允许闰日，空区间正常返回空数组', async () => {
    server.use(http.get(URL_F10, () => report(samples)));
    const service = new ReferenceService(new RequestClient());
    await expect(service.getShareCapital('000333', {
      startDate: '20180223', endDate: '2018-02-23',
    })).resolves.toMatchObject([{ date: '2018-02-23' }]);
    await expect(service.getShareCapital('000333', {
      startDate: '2024-02-29', endDate: '20240229',
    })).resolves.toEqual([]);
  });

  it('缓存按实例隔离并能主动清除', async () => {
    const handler = vi.fn(() => report(samples));
    server.use(http.get(URL_F10, handler));
    const client = new RequestClient();
    const service = new ReferenceService(client);
    await service.getShareCapital('000333');
    await service.getShareCapital('000333');
    await new ReferenceService(new RequestClient()).getShareCapital('000333');
    clearClientScopedCaches(client);
    await service.getShareCapital('000333');
    expect(handler).toHaveBeenCalledTimes(3);
  });

  it.each([
    { startDate: '20230229' }, { endDate: '2026-02-01 00:00:00' }, { endDate: 'not-a-date' },
    { startDate: '20260102', endDate: '2026-01-01' }, { page: 0 }, { pageSize: 0.5 },
  ])('请求前校验 %o', async (options) => {
    const handler = vi.fn(() => report(samples));
    server.use(http.get(URL_F10, handler));
    const service = new ReferenceService(new RequestClient());
    await expect(service.getShareCapital('000333', options)).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(handler).not.toHaveBeenCalled();
  });
});
