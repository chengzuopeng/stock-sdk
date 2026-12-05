import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '../../../core/test/mocks/server';
import { StockNodeSDK } from '../../src/sdk';

const TICKERS = 'https://www.sec.gov/files/company_tickers.json';
const FACTS = 'https://data.sec.gov/api/xbrl/companyfacts/CIK0000320193.json';
const EM_WEB = 'https://datacenter-web.eastmoney.com/api/data/v1/get';
const EM_F10 = 'https://datacenter.eastmoney.com/securities/api/data/v1/get';

// Apple FY2024 and Q3 filing contexts from SEC accessions 0000320193-24-000123 and 0000320193-24-000081.
const annual = { start: '2023-10-01', end: '2024-09-28', filed: '2024-11-01', accn: '0000320193-24-000123', form: '10-K' };
const quarter = { start: '2024-03-31', end: '2024-06-29', filed: '2024-08-02', accn: '0000320193-24-000081', form: '10-Q' };
const amendment = { ...annual, filed: '2024-12-01', form: '10-K/A', accn: '0000320193-24-000199' };
const appleFacts = { cik: 320193, entityName: 'Apple Inc.', facts: { 'us-gaap': {
  RevenueFromContractWithCustomerExcludingAssessedTax: { units: { USD: [
    { ...annual, val: 391_035_000_000 }, { ...quarter, val: 85_777_000_000 },
    // A modeled amendment exercises version selection and accession isolation.
    { ...amendment, val: 392_000_000_000 },
  ] } },
  NetIncomeLoss: { units: { USD: [{ ...annual, val: 93_736_000_000 }] } },
  Assets: { units: { USD: [{ ...annual, start: undefined, val: 364_980_000_000 }] } },
  Liabilities: { units: { USD: [{ ...annual, start: undefined, val: 308_030_000_000 }] } },
  NetCashProvidedByUsedInOperatingActivities: { units: { USD: [
    { ...annual, val: 118_254_000_000 }, { ...quarter, start: annual.start, val: 91_443_000_000 },
  ] } },
} } };

function installSec() {
  let factCalls = 0;
  server.use(
    http.get(TICKERS, () => HttpResponse.json({ '0': { cik_str: 320193, ticker: 'AAPL', title: 'Apple Inc.' } })),
    http.get(FACTS, ({ request }) => {
      expect(request.headers.get('user-agent')).toBe('test-sdk support@example.com');
      factCalls++;
      return HttpResponse.json(appleFacts);
    }),
  );
  return () => factCalls;
}
const createSdk = () => new StockNodeSDK({ secUserAgent: 'test-sdk support@example.com', retry: { maxRetries: 0 } });

describe('SEC statement versions', () => {
  it('uses the cutoff, filing accession, and period duration', async () => {
    const factCalls = installSec();
    const sdk = createSdk();
    await expect(sdk.financial.income('AAPL', { asOf: '2024-10-31', period: 'annual' })).resolves.toEqual([]);
    const [income] = await sdk.financial.income('AAPL', { asOf: '2024-11-01', period: 'annual' });
    expect(income).toMatchObject({ totalRevenue: 391_035_000_000, netProfit: 93_736_000_000,
      noticeDate: annual.filed, reportingCurrency: 'USD', tradingCurrency: 'USD', source: 'sec',
      filing: { accessionNumber: annual.accn, filedAt: annual.filed, period: 'annual', periodStart: annual.start, unit: 'USD' } });
    const [latest] = await sdk.financial.income('AAPL', { asOf: '2024-12-01', period: 'annual' });
    expect(latest).toMatchObject({ totalRevenue: 392_000_000_000, netProfit: null, filing: { accessionNumber: amendment.accn } });
    const [balance] = await sdk.financial.balance('AAPL', { asOf: '20241101' });
    expect(balance).toMatchObject({ totalAssets: 364_980_000_000, filing: { period: 'instant', periodStart: null } });
    const [cashflow] = await sdk.financial.cashflow('AAPL', { asOf: '2024-10-31', period: 'ytd' });
    expect(cashflow).toMatchObject({ operatingCashFlow: 91_443_000_000, filing: { period: 'ytd', periodStart: annual.start } });
    await expect(sdk.financial.cashflow('AAPL', { asOf: '2024-10-31', period: 'quarterly' })).resolves.toEqual([]);
    await expect(sdk.financial.income('AAPL', { asOf: '2024-10-31', period: 'quarterly' }))
      .resolves.toMatchObject([{ reportDate: '2024-06-29', filing: { period: 'quarterly' } }]);
    expect(factCalls()).toBe(1);
  });

  it('uses Company Facts as a normal fallback and protects versioned queries', async () => {
    installSec();
    server.use(http.get(EM_WEB, () => HttpResponse.json({ result: { pages: 1, count: 0, data: [] } })),
      http.get('https://api.nasdaq.com/api/company/AAPL/financials', () => new HttpResponse(null, { status: 503 })));
    const sdk = createSdk();
    const result = await sdk.withMeta(() => sdk.financial.balance('AAPL'));
    expect(result.trace).toMatchObject({ selectedProvider: 'sec', degraded: true });
    await expect(sdk.financial.balance('AAPL', { asOf: '2024-12-01' }, { source: 'eastmoney', strictCapabilities: false }))
      .rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await expect(sdk.financial.balance('00700', { asOf: '2024-12-01' })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await expect(sdk.financial.balance('AAPL', { asOf: '2024-02-30' })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
  });
});

it('distinguishes Tencent RMB figures from its HKD counter and caches report metadata', async () => {
  let summaryCalls = 0;
  server.use(
    http.get(EM_WEB, () => HttpResponse.json({ result: { pages: 1, count: 2, data: [
      { SECURITY_CODE: '00700', REPORT_DATE: '2026-09-30 00:00:00', STD_ITEM_NAME: '营运收入', AMOUNT: 608_579_000_000 },
      { SECURITY_CODE: '00700', REPORT_DATE: '2025-12-31 00:00:00', STD_ITEM_NAME: '营运收入', AMOUNT: 751_766_000_000 },
    ] } })),
    http.get(EM_F10, ({ request }) => {
      expect(new URL(request.url).searchParams.get('reportName')).toBe('RPT_CUSTOM_HKSK_APPFN_CASHFLOW_SUMMARY');
      summaryCalls++;
      return HttpResponse.json({ result: { pages: 1, data: [{ REPORT_LIST: [
        { REPORT_DATE: '2026-09-30 00:00:00', CURRENCY: '人民币' },
      ] }] } });
    }),
  );
  const sdk = createSdk();
  const [latest, prior] = await sdk.financial.income('00700');
  expect(latest).toMatchObject({ reportingCurrency: 'CNY', currency: 'CNY', tradingCurrency: 'HKD' });
  expect(prior).toMatchObject({ reportingCurrency: null, tradingCurrency: 'HKD' });
  expect(prior.currency).toBeUndefined();
  await sdk.financial.balance('00700');
  expect(summaryCalls).toBe(1);
});
