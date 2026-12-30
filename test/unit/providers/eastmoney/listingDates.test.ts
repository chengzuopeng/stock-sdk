import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { server } from '../../../mocks/server';
import { A_SHARE_LIST_URL, EM_DATACENTER_URL, RequestClient } from '../../../../src/core';
import { fetchListingDates } from '../../../../src/providers/eastmoney/listingDates';
import { ReferenceService } from '../../../../src/sdk/referenceService';

// 东财 RPTA_APP_IPOAPPLY 及 codes.cn() 的 2026-12-29 样本。
const pingAn = {
  SECURITY_CODE: '000001', SECURITY_NAME: '平安银行', TRADE_MARKET: '深圳证券交易所',
  LISTING_DATE: '1991-04-03 00:00:00',
};
const maotai = {
  SECURITY_CODE: '600519', SECURITY_NAME: '贵州茅台', TRADE_MARKET: '上海证券交易所',
  LISTING_DATE: '2001-08-27 00:00:00',
};
const guozi = {
  SECURITY_CODE: '920953', SECURITY_NAME: '国子软件', TRADE_MARKET: '北京证券交易所',
  LISTING_DATE: '2023-08-23 00:00:00',
};
const conflict = {
  SECURITY_CODE: '600862', SECURITY_NAME: '中航高科', TRADE_MARKET: '深圳证券交易所',
  LISTING_DATE: '1994-05-20 00:00:00',
};
const pending = {
  SECURITY_CODE: '301685', SECURITY_NAME: '朗高科技', TRADE_MARKET: '深圳证券交易所', LISTING_DATE: null,
};
const codes = ['bj920953', 'sh600519', 'sh600862', 'sz000001', 'sz000333'];

function report(data: Record<string, unknown>[], pages = 1, count = data.length) {
  return HttpResponse.json({ success: true, code: 0, result: { data, pages, count } });
}

function codeList() {
  return HttpResponse.json({ success: true, list: codes });
}

function noMatch() {
  return HttpResponse.json({ result: null, success: false, code: 9201, message: '返回数据为空' });
}

describe('reference.listingDates', () => {
  it('按交易所和代码左连接，遗漏、冲突代码保留，未上市标的不混入名录', async () => {
    const params: URLSearchParams[] = [];
    server.use(
      http.get(A_SHARE_LIST_URL, codeList),
      http.get(EM_DATACENTER_URL, ({ request }) => {
        const query = new URL(request.url).searchParams;
        params.push(query);
        return report(query.get('pageNumber') === '1' ? [pending, guozi, maotai] : [conflict, pingAn], 2, 5);
      })
    );
    const service = new ReferenceService(new RequestClient());
    const [all, second] = await Promise.all([
      service.getListingDates(),
      service.getListingDates({ page: 2, pageSize: 2 }),
    ]);
    expect(params[0].get('reportName')).toBe('RPTA_APP_IPOAPPLY');
    expect(params[0].get('filter')).toBe('');
    expect(params[0].get('client')).toBe('WEB');
    expect(all.map((r) => r.code)).toEqual(codes.map((code) => code.slice(2)));
    expect(second).toEqual(all.slice(2, 4));
    expect(all[0]).toMatchObject({ exchange: 'BSE', listDate: '2023-08-23', name: '国子软件' });
    expect(all[1]).toMatchObject({ exchange: 'SSE', listDate: '2001-08-27', name: '贵州茅台' });
    expect(all[2]).toMatchObject({ exchange: 'SSE', source: null, listDate: null, timestamp: null });
    expect(all[3]).toEqual({
      code: '000001', name: '平安银行', exchange: 'SZSE', listDate: '1991-04-03',
      timestamp: Date.parse('1991-04-03T00:00:00+08:00'), tz: 'Asia/Shanghai', source: 'eastmoney',
    });
    expect(all[4]).toMatchObject({ code: '000333', name: null, listDate: null, source: null });
    all[3].name = null;
    await expect(service.getListingDates({ symbol: 'sz000001' })).resolves.toMatchObject([{ name: '平安银行' }]);
    expect(params.map((p) => p.get('pageNumber'))).toEqual(['1', '2']);
  });

  it('单股精确过滤，不依赖名录服务，规范化后共享缓存', async () => {
    const listing = vi.fn(codeList);
    const filters: string[] = [];
    server.use(
      http.get(A_SHARE_LIST_URL, listing),
      http.get(EM_DATACENTER_URL, ({ request }) => {
        filters.push(new URL(request.url).searchParams.get('filter') ?? '');
        return report([pingAn]);
      })
    );
    const service = new ReferenceService(new RequestClient());
    const result = await service.getListingDates({ symbol: '000001' });
    expect(result[0].listDate).toBe('1991-04-03');
    expect(await service.getListingDates({ symbol: '000001.SZ' })).toEqual(result);
    expect(await service.getListingDates({ symbol: 'sz000001', page: 2 })).toEqual([]);
    expect(filters).toEqual(['(SECURITY_CODE="000001")']);
    expect(listing).not.toHaveBeenCalled();
  });

  it('单股无匹配与交易所冲突时，用当前名录区分未知代码和缺日期', async () => {
    server.use(
      http.get(A_SHARE_LIST_URL, codeList),
      http.get(EM_DATACENTER_URL, ({ request }) =>
        request.url.includes('600862') ? report([conflict]) : noMatch()
      )
    );
    const service = new ReferenceService(new RequestClient());
    for (const code of ['000333', '600862']) {
      await expect(service.getListingDates({ symbol: code })).resolves.toMatchObject([
        { code, timestamp: null, listDate: null, name: null, source: null },
      ]);
    }
    await expect(service.getListingDates({ symbol: '000000' })).resolves.toEqual([]);
  });

  it('区分有报表但尚未上市的日期空值', async () => {
    server.use(http.get(EM_DATACENTER_URL, () => report([pending])));
    const service = new ReferenceService(new RequestClient());
    await expect(service.getListingDates({ symbol: '301685' })).resolves.toMatchObject([
      { code: '301685', name: '朗高科技', timestamp: null, listDate: null, source: 'eastmoney' },
    ]);
  });

  it('全表为空或返回残缺页时抛错，不覆写缓存', async () => {
    const handler = vi.fn()
      .mockImplementationOnce(noMatch)
      .mockImplementationOnce(() => report([maotai], 1, 2))
      .mockImplementation(() => report([maotai, pingAn]));
    server.use(http.get(A_SHARE_LIST_URL, codeList), http.get(EM_DATACENTER_URL, handler));
    const service = new ReferenceService(new RequestClient());
    await expect(service.getListingDates()).rejects.toMatchObject({ code: 'UPSTREAM_EMPTY' });
    await expect(service.getListingDates()).rejects.toMatchObject({ code: 'UPSTREAM_ERROR' });
    await expect(service.getListingDates()).resolves.toHaveLength(codes.length);
  });

  it.each([
    { rows: [maotai], code: 'UPSTREAM_ERROR' },
    { rows: [pingAn, pingAn], code: 'UPSTREAM_ERROR' },
    { rows: [{ ...pingAn, LISTING_DATE: '2025-02-29' }], code: 'PARSE_ERROR' },
    { rows: [{ ...pingAn, TRADE_MARKET: '未知' }], code: 'PARSE_ERROR' },
  ])('单股拒绝混股、重复和脏字段 $rows', async ({ rows, code }) => {
    server.use(http.get(EM_DATACENTER_URL, () => report(rows)));
    const service = new ReferenceService(new RequestClient());
    await expect(service.getListingDates({ symbol: '000001' })).rejects.toMatchObject({ code });
  });

  it('拒绝将非标准代码拼到东财过滤条件', async () => {
    await expect(fetchListingDates(new RequestClient(), 'sz000001')).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
    });
  });

  it.each([{ page: -1 }, { pageSize: 0 }, { symbol: '' }, { symbol: 'AAPL' }])(
    '非法参数不会触发请求 %o', async (options) => {
      const handler = vi.fn(() => report([pingAn]));
      server.use(http.get(EM_DATACENTER_URL, handler));
      const service = new ReferenceService(new RequestClient());
      await expect(service.getListingDates(options)).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
      expect(handler).not.toHaveBeenCalled();
    }
  );
});
