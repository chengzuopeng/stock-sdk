import { afterAll, describe, expect, it } from 'vitest';
import { StockNodeSDK } from '../../src/sdk';

const sdk = new StockNodeSDK({ useEnvProxy: true, timeout: 12_000, retry: { maxRetries: 0 } });
afterAll(() => sdk.close());
const range = { startDate: '2024-11-25', endDate: '2024-11-29' };

describe('Node historical data real upstream', () => {
  it('reconstructs Apple FY2024 from specified SEC filings', async () => {
    const [income] = await sdk.financial.income('AAPL', { asOf: '2024-11-01', period: 'annual', pageSize: 1 });
    expect(income).toMatchObject({ reportDate: '2024-09-28', totalRevenue: 391_035_000_000, netProfit: 93_736_000_000,
      source: 'sec', filing: { accessionNumber: '0000320193-24-000123', filedAt: '2024-11-01', unit: 'USD' } });
    const [balance] = await sdk.financial.balance('AAPL', { asOf: '2024-11-01', pageSize: 1 });
    expect(balance).toMatchObject({ reportDate: '2024-09-28', totalAssets: 364_980_000_000 });
  });

  it('reads HK currency metadata and Eastmoney corporate actions', async () => {
    const indicators = await sdk.financial.indicators('00700', { pageSize: 5 }, { source: 'eastmoney' });
    expect(indicators.some((row) => row.reportingCurrency === 'CNY' && row.tradingCurrency === 'HKD')).toBe(true);
    const changes = await sdk.corporate.actions('603392', { type: 'shareChange' });
    expect(changes[0]?.totalShares).toBeGreaterThan(0);
    const buybacks = await sdk.corporate.actions('000858', { type: 'repurchase' });
    expect(buybacks[0]).toMatchObject({ source: 'eastmoney', symbol: '000858.SZ' });
  });

  it('reads the Sina company rights offerings table', async () => {
    const data = await sdk.corporate.actions('000001', { type: 'rights', startDate: '2000-11-06', endDate: '2000-11-06' });
    expect(data).toMatchObject([{ effectiveDate: '2000-11-06', sharesPerShare: 0.3, subscriptionPrice: 8 }]);
  });

  it('reads ECB EXR observations', async () => {
    const entries = await sdk.macro.fx({ ...range, base: 'USD', quote: 'CNY' });
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.every((row) => row.rate > 5 && row.rate < 10 && row.source === 'ecb')).toBe(true);
  });

  it.skipIf(!process.env.TUSHARE_TOKEN)('reads Tushare daily tables, listing dates, index weights and factors', async () => {
    const [prices, securities, weights, factors] = await Promise.all([
      sdk.batch.cnDaily({ tradeDate: '2024-11-29', exchange: 'SSE' }),
      sdk.reference.securities({ activeOn: '2024-11-29', exchange: 'SSE', status: 'listed' }),
      sdk.reference.indexWeights('000300.SH', { startDate: '2024-11-01', endDate: '2024-11-30' }),
      sdk.corporate.adjustmentFactors('600519.SH', range),
    ]);
    expect(prices.find((row) => row.code === '600519')?.totalMarketCap).toBeGreaterThan(10_000_000_000);
    expect(securities.some((row) => row.symbol === '600519.SH' && row.listDate !== null)).toBe(true);
    expect(weights.some((row) => row.symbol === '600519.SH' && row.weight > 0)).toBe(true);
    expect(factors.length).toBeGreaterThan(0);
    expect(factors.every((row) => row.factor > 0)).toBe(true);
  });

  it.skipIf(!process.env.FRED_API_KEY)('reads a FRED vintage', async () => {
    const data = await sdk.macro.series('GDP', { startDate: '2023-10-01', endDate: '2023-10-01', asOf: '2024-01-26' });
    expect(data[0]?.value).toBeGreaterThan(10_000);
  });

  it.skipIf(!process.env.APCA_API_KEY_ID || !process.env.APCA_API_SECRET_KEY)('reads Alpaca IEX bars and the AAPL split', async () => {
    const bars = await sdk.kline.usBars('AAPL', { ...range, feed: 'iex' });
    expect(bars.length).toBeGreaterThan(0);
    expect(bars[0]).toMatchObject({ feed: 'iex', adjustment: 'raw', source: 'alpaca' });
    const splits = await sdk.corporate.actions('AAPL', { type: 'split', startDate: '2020-08-31', endDate: '2020-08-31' });
    expect(splits.some((row) => row.type === 'split' && row.ratio === 4)).toBe(true);
  });
});
