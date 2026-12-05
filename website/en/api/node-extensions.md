# Node Extensions API <Badge type="tip" text="Node Only · stock-node-sdk" />

The following namespaces are exclusive to `stock-node-sdk`. All methods are orchestrated by `SourceRouter` with unified output schemas and accept an optional trailing `RouteOptions` parameter (e.g., `{ source: 'cninfo' }`).

## `financial` · Financial Statements & Fundamentals (CN / HK / US)

CN and HK financial methods use Eastmoney. US statements try Eastmoney, Nasdaq, and SEC EDGAR by default. For HK, `reportingCurrency` describes the report and `tradingCurrency` the exchange counter. A missing reporting currency is `null`. The legacy `currency` field carries a known CNY, HKD, or USD reporting currency.

| Method | Description |
|---|---|
| `sdk.financial.indicators(symbol, options?, route?)` | CN/HK/US key financial metrics across reporting periods (EPS, BPS, ROE, revenue/profit YoY, gross margin) |
| `sdk.financial.income(symbol, options?, route?)` | CN/HK/US income statements (revenue, operating costs, expenses, operating/net profit) |
| `sdk.financial.balance(symbol, options?, route?)` | CN/HK/US balance sheets (total assets, cash, receivables, inventory, liabilities, equity, debt ratio) |
| `sdk.financial.cashflow(symbol, options?, route?)` | CN/HK/US cash flow statements (operating, investing, financing cash flows) |
| `sdk.financial.forecast(options?, route?)` | A-share performance forecasts (filterable by `symbol` or `reportDate`) |
| `sdk.financial.express(options?, route?)` | A-share performance express reports (filterable by `symbol` or `reportDate`) |

```ts
// Identical API & schema across CN / HK / US
const [cnInd, hkInd, usIncome] = await Promise.all([
  sdk.financial.indicators('600519', { pageSize: 4 }),
  sdk.financial.indicators('00700', { pageSize: 4 }),
  sdk.financial.income('AAPL', { pageSize: 4 }),
]);

const forecasts = await sdk.financial.forecast({ reportDate: '2026-12-31', pageSize: 20 });
```

### SEC statements as of a filing date

```ts
const sdk = new StockNodeSDK({ secUserAgent: 'My Research research@example.com' });
const income = await sdk.financial.income('AAPL', { asOf: '2024-11-01', period: 'annual', pageSize: 4 });
```

The US statement methods accept `asOf`, an inclusive filing date for day-level backtests. Each record carries a `filing` with the accession number, date, form, period start, and unit. Missing line items in that accession and unit are `null`. Income and cash flow support `period: 'annual' | 'quarterly' | 'ytd'`. `ytd` selects multi-quarter cumulative figures. A quarterly cash-flow query may be empty when SEC supplies cumulative figures only. [SEC EDGAR Company Facts](https://www.sec.gov/search-filings/edgar-application-programming-interfaces)

### Core Types

```ts
export interface FinancialIndicator extends FinancialReportingMetadata {
  code: string;
  name: string;
  reportDate: string;
  reportName: string;
  noticeDate: string | null;
  eps: number | null;
  bps: number | null;
  operatingCashFlowPerShare: number | null;
  totalRevenue: number | null;
  revenueYoy: number | null;
  netProfit: number | null;
  netProfitYoy: number | null;
  roe: number | null;
  grossMargin: number | null;
  source: ProviderId;
}

export interface FinancialQueryOptions {
  page?: number;
  pageSize?: number;
}

export interface PerformanceListOptions extends FinancialQueryOptions {
  symbol?: string;
  reportDate?: string;
}
```

## `news` · 24/7 Market Flash & Announcements (CN / HK / US)

| Method | Description | Multi-Source Policy |
|---|---|---|
| `sdk.news.flash(options?, route?)` | 24/7 real-time financial news feed | Eastmoney → Sina (`page > 1` routes to Sina) |
| `sdk.news.announcements(options?, route?)` | Official company disclosures & links | **CN**: Eastmoney → CNINFO POST (`keyword` routes to CNINFO)<br>**HK**: HKEXnews (direct access in mainland China)<br>**US**: SEC EDGAR (disabled when `overseas: false`) |

```ts
const flashes = await sdk.news.flash({ pageSize: 10 });
const cnNotices = await sdk.news.announcements({ symbol: '600519', keyword: '分红', pageSize: 10 });
const hkNotices = await sdk.news.announcements({ symbol: '00700', pageSize: 10 });
const usNotices = await sdk.news.announcements({ symbol: 'AAPL', keyword: '10-K', pageSize: 10 });
```

### Core Types

```ts
export interface MarketNewsFlash {
  id: string;
  title: string;
  content: string;
  publishedAt: string;
  timestamp: number | null;
  tz: MarketTz;
  url: string | null;
  tags: string[];
  relatedCodes: string[];
  source: ProviderId;
}

export interface StockAnnouncement {
  id: string;
  code: string;
  name: string;
  title: string;
  category: string | null;
  publishedAt: string;
  timestamp: number | null;
  url: string | null;
  fileType: string | null;
  source: ProviderId;
}
```

## `corporate` · Shareholders & Governance

| Method | Description |
|---|---|
| `sdk.corporate.topHolders(symbol, options?, route?)` | Top 10 tradable shareholders and position changes |
| `sdk.corporate.holderCount(symbol, options?, route?)` | Historical shareholder counts and average holdings |

```ts
const topHolders = await sdk.corporate.topHolders('600519', { pageSize: 10 });
const holderCount = await sdk.corporate.holderCount('600519', { pageSize: 10 });
```

## `bond` · Convertible Bonds

| Method | Description |
|---|---|
| `sdk.bond.convertibleList(options?, route?)` | Convertible bond directory with ratings, issue scales, conversion prices, and maturity dates |

```ts
const bonds = await sdk.bond.convertibleList({ pageSize: 20 });
```

## Trading sessions and quote coverage

```ts
const sessions = await sdk.calendar.sessions({ market: 'US', startDate: '2026-11-26', endDate: '2026-11-28' });
const { data, trace } = await sdk.withMeta(() => sdk.quotes.us(['AAPL', 'MSFT']));
console.log(sessions, data, trace?.coverage);
```

`calendar.sessions` returns the session kind, IANA time zone, regular trading periods, and UTC epoch milliseconds for each calendar date. Each query covers up to 366 days. Bundled schedules cover A shares in 2024–2026, HK in 2024–2027, and the US in 2024–2028. Other A-share dates use the LinkDiary archive within its available range. The synchronous `calendar.marketStatus` uses bundled dates when available and estimates regular hours elsewhere. [SSE](https://www.sse.com.cn/disclosure/dealinstruc/closed/) · [HKEX](https://www.hkex.com.hk/News/HKEX-Calendar?sc_lang=en) · [NYSE](https://www.nyse.com/trade/hours-calendars)

`quotes.cn`, `quotes.cnSimple`, `quotes.hk`, `quotes.us`, and `batch.byCodes` fill gaps per symbol. The first valid quote wins and results follow deduplicated request order. `withMeta().trace.coverage.quotes` records each `symbol`, `provider`, and `timestamp`. `missingSymbols` lists the remaining symbols. For chunked calls, inspect each entry in `traces`.

## Historical prices, corporate actions, and reference data

| Method | Semantics and source |
|---|---|
| `batch.cnDaily({ tradeDate, exchange?, includeValuation? }, route?)` | Tushare Pro A-share daily snapshot. Unadjusted OHLC, volume in shares, turnover amount and capitalisation in CNY, and turnover rate in percent. `daily_basic` supplies same-day valuations. Set `includeValuation: false` for prices only. |
| `reference.securities(options?, route?)` | Tushare Pro A-share directory. `activeOn` filters the interval from listing through the day before delisting. Names and statuses reflect the source's latest directory. |
| `reference.indexWeights(index, { startDate, endDate }, route?)` | Tushare Pro dated index snapshots. Returns actual snapshot dates and constituent weights in percent. |
| `corporate.actions(symbol, { type, startDate?, endDate? }, route?)` | `dividend` reports per-share amounts across all three markets. `repurchase` and `shareChange` use Eastmoney's A-share disclosures. `rights` uses Sina's A-share table and `split` uses Alpaca US splits. The split ratio is new shares per old share. Buybacks filter by announcement date. Other actions prefer the effective date. |
| `corporate.adjustmentFactors(symbol, options?, route?)` | Tushare Pro cumulative A-share adjustment factors sorted by date. Apply these to raw prices from the same source with the desired forward-adjustment anchor. |
| `kline.usBars(symbol, { startDate, endDate, feed?, adjustment? }, route?)` | Alpaca US daily bars using `sip` or `iex` (default `sip`) and `raw`, `split`, `dividend`, or `all` adjustment (default `raw`). Results label both settings. |

```ts
const snapshot = await sdk.batch.cnDaily({ tradeDate: '2024-11-29' });
const weights = await sdk.reference.indexWeights('000300.SH', { startDate: '2024-11-01', endDate: '2024-11-30' });
const rights = await sdk.corporate.actions('000001.SZ', { type: 'rights' });
```

## FX and macroeconomic data

`macro.fx({ base, quote, startDate, endDate }, route?)` returns quote currency units per base unit. Cross rates use the same day's ECB rates against the euro and require both observations. `macro.series(series, { startDate?, endDate?, asOf? }, route?)` returns FRED observations. Set `asOf` for the vintage available on that date. Missing values are `null`. [ECB reference rates](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html) · [FRED Observations API](https://fred.stlouisfed.org/docs/api/fred/series_observations.html)

```ts
const fx = await sdk.macro.fx({ base: 'USD', quote: 'CNY', startDate: '2024-11-25', endDate: '2024-11-29' });
const gdp = await sdk.macro.series('GDP', { startDate: '2023-10-01', endDate: '2023-10-01', asOf: '2024-01-26' });
```

## `StockNodeSDKOptions` Summary

In addition to all `StockSDKOptions`, `new StockNodeSDK(options)` supports:

| Option | Type | Default | Description |
|---|---|---|---|
| `overseas` | `boolean` | `true` | Enable overseas sources (`cnbc` / `nasdaq` / `sec` / `alpaca` / `ecb` / `fred`); set `false` for mainland China direct access without proxies |
| `secUserAgent` | `string` | Built-in compliant UA | Custom compliant `User-Agent` header for SEC EDGAR requests |
| `tushare` | `{ token: string }` | `TUSHARE_TOKEN` | Tushare Pro |
| `fredApiKey` | `string` | `FRED_API_KEY` | FRED |
| `alpaca` | `{ keyId: string; secretKey: string }` | `APCA_API_KEY_ID` / `APCA_API_SECRET_KEY` | Alpaca |
| `proxy` | `ProxyConfig` | — | Single proxy URL, rotating pool, or per-URL resolver |
| `useEnvProxy` | `boolean` | `false` | Honor `HTTP_PROXY` / `HTTPS_PROXY` environment variables |
| `cache` | `NodeCacheConfig` | — | Injectable `FileCacheStore` or custom `CacheStore` |
| `routing` | `Omit<SourceRouterOptions, 'onRoute'>` | — | Global `forcedSource` / `preferredSources` / `disabledProviders` / cooldown |
| `customAdapters` | `readonly SourceAdapter[]` | — | Register custom or third-party `SourceAdapter` instances at startup |
| `onRoute` | `(trace: RouteTrace) => void` | — | Global routing observability callback |
