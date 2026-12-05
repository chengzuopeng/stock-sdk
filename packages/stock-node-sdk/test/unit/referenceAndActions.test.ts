import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '../../../core/test/mocks/server';
import { StockNodeSDK } from '../../src/sdk';

const TS_URL = 'https://api.tushare.pro/';
const createSdk = () => new StockNodeSDK({ tushare: { token: 'test-token' }, retry: { maxRetries: 0 } });

interface Query {
  api_name: string;
  token: string;
  params: Record<string, unknown>;
  fields: string;
}

function table(query: Query, rows: Record<string, unknown>[], hasMore = false) {
  const fields = query.fields.split(',').reverse();
  return HttpResponse.json({ code: 0, data: { fields, items: rows.map((row) => fields.map((field) => row[field] ?? null)), has_more: hasMore } });
}

describe('Tushare historical A-share data', () => {
  it('joins same-day valuation and converts lots and monetary units', async () => {
    const queries: Query[] = [];
    server.use(http.post(TS_URL, async ({ request }) => {
      const query = await request.json() as Query;
      queries.push(query);
      expect(query.token).toBe('test-token');
      expect(request.redirect).toBe('error');
      if (query.api_name === 'daily') return table(query, [
        { ts_code: '000001.SZ', trade_date: '20180810', open: 9.5, high: 9.54, low: 9.4, close: 9.48, pre_close: 9.52, vol: 582207.37, amount: 551332.87 },
        { ts_code: '600519.SH', trade_date: '20180810', open: 709, high: 713, low: 700, close: 710, pre_close: 711, vol: 21178.7, amount: 1473329 },
      ]);
      return table(query, [
        { ts_code: '000001.SZ', trade_date: '20180810', turnover_rate: 0.34, pe_ttm: 7.5, pb: 0.91, total_mv: 16_200_000, circ_mv: 16_100_000 },
        { ts_code: '600519.SH', trade_date: '20180809', pe_ttm: 23.1, total_mv: 84_000_000 },
      ]);
    }));
    const sdk = createSdk();
    const [bank, liquor] = await sdk.batch.cnDaily({ tradeDate: '20180810' });
    expect(bank).toMatchObject({ exchange: 'SZSE', symbol: '000001.SZ', tradeDate: '2018-08-10', peTtm: 7.5,
      amount: 551_332_870, volume: 58_220_737, totalMarketCap: 162_000_000_000, source: 'tushare' });
    expect(liquor).toMatchObject({ peTtm: null, totalMarketCap: null });
    const filtered = await sdk.batch.cnDaily({ tradeDate: '2018-08-10', exchange: 'SSE', includeValuation: false });
    expect(filtered).toMatchObject([{ code: '600519', peTtm: null }]);
    expect(queries.map(({ api_name }) => api_name)).toEqual(['daily', 'daily_basic', 'daily']);
    expect(queries.every(({ params }) => params.trade_date === '20180810')).toBe(true);
  });

  it('uses dated listing intervals, index membership and factors', async () => {
    server.use(http.post(TS_URL, async ({ request }) => {
      const query = await request.json() as Query;
      if (query.api_name === 'stock_basic') {
        if (query.params.list_status === 'L') return table(query, [
          { ts_code: '000001.SZ', name: '平安银行', market: '主板', curr_type: 'CNY', list_date: '19910403' },
          { ts_code: '300750.SZ', name: '宁德时代', market: '创业板', curr_type: 'CNY', list_date: '20180611' },
        ]);
        if (query.params.list_status === 'D') return table(query, [
          { ts_code: '000015.SZ', name: 'PT中浩A', market: '主板', curr_type: 'CNY', list_date: '19920625', delist_date: '20011022' },
        ]);
        return table(query, []);
      }
      if (query.api_name === 'index_weight') {
        expect(query.params.index_code).toBe('000300.SH');
        return table(query, [{ index_code: '000300.SH', con_code: '000001.SZ', trade_date: '20180831', weight: 0.81 }]);
      }
      expect(query.api_name).toBe('adj_factor');
      expect(query.params.ts_code).toBe('000001.SZ');
      return table(query, [{ ts_code: '000001.SZ', trade_date: '20180810', adj_factor: 109.961 }]);
    }));
    const sdk = createSdk();
    const active = await sdk.reference.securities({ activeOn: '2001-10-21' });
    expect(active.map((row) => row.code)).toEqual(['000001', '000015']);
    const delisting = await sdk.reference.securities({ activeOn: '2001-10-22' });
    expect(delisting.map((row) => row.code)).toEqual(['000001']);
    await expect(sdk.reference.indexWeights('000300.SH', { startDate: '2018-08-28', endDate: '2018-08-31' })).resolves.toEqual([
      { index: '000300.SH', symbol: '000001.SZ', tradeDate: '2018-08-31', weight: 0.81, source: 'tushare' },
    ]);
    await expect(sdk.corporate.adjustmentFactors('sz000001', { startDate: '2018-08-10', endDate: '2018-08-10' }))
      .resolves.toEqual([{ symbol: '000001.SZ', tradeDate: '2018-08-10', factor: 109.961, source: 'tushare' }]);
  });

  it('paginates vendor tables and keeps a token out of vendor errors', async () => {
    const offsets: unknown[] = [];
    server.use(http.post(TS_URL, async ({ request }) => {
      const query = await request.json() as Query;
      offsets.push(query.params.offset);
      if (query.params.ts_code === '000002.SZ') return HttpResponse.json({ code: 40203, msg: 'bad test-token' });
      const more = query.params.offset === undefined;
      return table(query, [{ ts_code: query.params.ts_code, trade_date: more ? '20180810' : '20180809', adj_factor: 109.961 }], more);
    }));
    const sdk = createSdk();
    expect((await sdk.corporate.adjustmentFactors('000001')).map(({ tradeDate }) => tradeDate)).toEqual(['2018-08-09', '2018-08-10']);
    expect(offsets).toEqual([undefined, 1]);
    await expect(sdk.corporate.adjustmentFactors('000002')).rejects.toMatchObject({
      code: 'UPSTREAM_ERROR', message: 'Tushare adj_factor rejected the request (code 40203)',
    });
  });
});

describe('Corporate actions', () => {
  it('parses the Sina rights table and converts quantities from per ten shares', async () => {
    server.use(http.get('https://vip.stock.finance.sina.com.cn/corp/go.php/vISSUE_ShareBonus/stockid/000001.phtml', () => HttpResponse.html(`
      <title>Ping An Bank(000001)</title><table id="sharebonus_2"><tbody><tr>
      <td>2000-10-23</td><td>3</td><td>8</td><td>1551850000</td><td>2000-11-06</td><td>2000-11-03</td>
      <td>2000-11-07 00:00:00</td><td>2000-11-20</td><td>2000-12-08</td><td></td><td><a>details</a></td>
      </tr></tbody></table>`)));
    const sdk = createSdk();
    await expect(sdk.corporate.actions('000001', { type: 'rights', startDate: '2000-11-06' })).resolves.toMatchObject([{
      type: 'rights', symbol: '000001.SZ', announcementDate: '2000-10-23', effectiveDate: '2000-11-06', sharesPerShare: 0.3,
      subscriptionPrice: 8, subscriptionStartDate: '2000-11-07', source: 'sina',
    }]);
    await expect(sdk.corporate.actions('000001', { type: 'rights', endDate: '2000-10-30' })).resolves.toEqual([]);
  });

  it('separates proposed buyback limits from executed quantities and keeps previous share capital', async () => {
    server.use(
      http.get('https://datacenter-web.eastmoney.com/api/data/v1/get', () => HttpResponse.json({ result: { pages: 1, data: [
        { DIM_SCODE: '603392', REPURPROGRESS: '001', UPDATEDATE: '2025-01-10', REPURAMOUNT: 30_000_000, REPURNUM: 10_000_000 },
        { DIM_SCODE: '603392', REPURPROGRESS: '006', UPDATEDATE: '2025-02-15', REPURAMOUNT: 5_000_000, REPURNUM: 500_000 },
      ] } })),
      http.get('https://datacenter.eastmoney.com/securities/api/data/v1/get', () => HttpResponse.json({ result: { pages: 1, data: [
        { SECUCODE: '603392.SH', END_DATE: '2025-03-25', TOTAL_SHARES: 200_000_000, CHANGE_REASON: '增发' },
        { SECUCODE: '603392.SH', END_DATE: '2024-12-31', TOTAL_SHARES: 190_000_000 },
      ] } })),
    );
    const sdk = createSdk();
    expect(await sdk.corporate.actions('603392', { type: 'repurchase' })).toMatchObject([
      { announcementDate: '2025-02-15', status: '完成实施', shares: 500_000, amount: 5_000_000 },
      { announcementDate: '2025-01-10', status: '董事会预案', shares: null, amount: null },
    ]);
    await expect(sdk.corporate.actions('603392.SH', { type: 'shareChange', startDate: '2025-01-01' }))
      .resolves.toMatchObject([{ effectiveDate: '2025-03-25', previousShares: 190_000_000, totalShares: 200_000_000 }]);
  });
});
