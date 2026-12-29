# reference · Reference Data

Use `sdk.reference` for dividends, the trading calendar, share capital and listing dates.

| Method | Description |
|---|---|
| `sdk.reference.shareCapital(symbol, options?)` | Share capital history in shares |
| `sdk.reference.listingDates(options?)` | A-share listing dates |
| `sdk.reference.dividendDetail(symbol)` | A-share per-stock dividend & bonus history |
| `sdk.reference.tradingCalendar()` | A-share trading calendar (raw date array) |

> `dividendDetail` focuses on "the full dividend/bonus record of a single stock"; for "whole-market fund dividends" use [`sdk.fund.dividendList()`](./fund.md).

## sdk.reference.shareCapital(symbol, options?)

Returns `ShareCapitalRecord[]` with the most recent change first. Both bounds are inclusive and accept YYYYMMDD or YYYY-MM-DD. The SDK fetches all advertised pages before filtering, sorting and slicing the result. Use `order: 'asc'` for oldest first. Missing values remain `null`. Listed A shares plus restricted shares need not equal total shares.

## sdk.reference.listingDates(options?)

Returns `StockListingDate[]`. Omit `symbol` to follow the current `codes.cn()` directory in order. Missing data or an exchange conflict leaves the listing date null. A single-symbol query checks Eastmoney directly and consults the directory if there is no match. An unknown symbol with no data yields an empty array. The current directory is unsuitable for reconstructing a historical universe with delistings.

Both APIs return all matching rows unless `page` or `pageSize` is specified. Pages start at 1. With only `page`, the sizes are 200 and 100 respectively. Dates use Shanghai time. Per-instance caches last 6 hours for share capital and 24 hours for the listing report.

```ts
const latest = await sdk.reference.shareCapital('000333', { pageSize: 1 })
const history = await sdk.reference.shareCapital('600519', {
  startDate: '2020-01-01', endDate: '2025-12-31', order: 'asc'
})
const listing = await sdk.reference.listingDates({ symbol: '000001' })
const page = await sdk.reference.listingDates({ page: 1, pageSize: 50 })
```

```ts
export interface ShareCapitalOptions {
  startDate?: string;
  endDate?: string;
  order?: 'desc' | 'asc';
  page?: number;
  pageSize?: number;
}

export interface ShareCapitalRecord extends TimeMeta {
  code: string;
  date: string;
  totalShares: number | null;
  limitedShares: number | null;
  unlimitedShares: number | null;
  listedAShares: number | null;
  freeShares: number | null;
  changeReason: string | null;
  source: 'eastmoney';
}

export interface ListingDatesOptions {
  symbol?: string;
  page?: number;
  pageSize?: number;
}

export interface StockListingDate extends TimeMeta {
  code: string;
  name: string | null;
  exchange: 'SSE' | 'SZSE' | 'BSE';
  listDate: string | null;
  source: 'eastmoney' | null;
}
```

## sdk.reference.dividendDetail

Get the dividend & bonus history of a given A-share stock, including bonus/transfer shares, cash dividends, financial metrics, and key dates.

### Parameters

| Param | Type | Required | Description |
|---|---|---|---|
| `symbol` | `string` | Yes | Stock symbol, e.g. `'600519'` / `'sh600519'` / `'600519.SH'` |

> Symbols are parsed leniently via `normalizeSymbol`, so prefix style doesn't matter. See [Symbols & Code Rules](../guide/symbols.md).

### Example

```ts
import { StockSDK } from 'stock-sdk';

const sdk = new StockSDK();

// Dividend history of Kweichow Moutai
const dividends = await sdk.reference.dividendDetail('600519');
console.log('records:', dividends.length);

const latest = dividends[0];
console.log('name:', latest.name);
console.log('report date:', latest.reportDate);
console.log('pretax dividend per 10 shares:', latest.dividendPretax, 'CNY');
console.log('description:', latest.dividendDesc);
console.log('ex-dividend date:', latest.exDividendDate);
console.log('progress:', latest.assignProgress);
```

### Returns

Returns `Promise<DividendDetail[]>`, sorted by report date descending (latest first):

```ts
interface DividendDetail {
  code: string;
  name: string;
  reportDate: string | null;       // report period YYYY-MM-DD
  planNoticeDate: string | null;   // plan announcement date
  disclosureDate: string | null;   // earnings disclosure date

  // bonus / transfer shares
  assignTransferRatio: number | null; // total bonus+transfer (X shares per 10)
  bonusRatio: number | null;          // bonus shares (X per 10)
  transferRatio: number | null;       // transferred shares (X per 10)

  // cash dividend
  dividendPretax: number | null;    // raw pretax dividend (per 10 shares for CN; per 1 share for HK/US)
  dividendPerShare?: number | null; // normalized per-share pretax cash dividend (CN = dividendPretax / 10, HK/US = dividendPretax)
  shareUnit?: 1 | 10;               // share base of dividendPretax (10 for CN, 1 for HK/US)
  currency?: string;                // dividend currency (e.g. 'CNY' / 'HKD' / 'USD')
  dividendDesc: string | null;      // description, e.g. "10派2.36元(含税...)"
  dividendYield: number | null;     // dividend yield

  // financial metrics
  eps: number | null;              // earnings per share (CNY)
  bps: number | null;              // net assets per share (CNY)
  capitalReserve: number | null;   // capital reserve per share (CNY)
  unassignedProfit: number | null; // undistributed profit per share (CNY)
  netProfitYoy: number | null;     // net profit YoY growth (percent)
  totalShares: number | null;      // total shares

  // key dates
  equityRecordDate: string | null; // equity record date YYYY-MM-DD
  exDividendDate: string | null;   // ex-dividend date YYYY-MM-DD
  payDate: string | null;          // cash payment date YYYY-MM-DD

  // progress
  assignProgress: string | null;   // plan progress (e.g. "实施分配")
  noticeDate: string | null;       // latest announcement date YYYY-MM-DD
}
```

> Some fields may be `null` (missing or not applicable); newly listed or non-dividend-paying companies may return an empty array. Exact fields follow the implementation.

## sdk.reference.tradingCalendar

Get the raw A-share trading-day array (ascending).

This is the low-level calendar data; for most use cases prefer the high-level conveniences in [`sdk.calendar.*`](./calendar.md) (is-trading-day / jump-to-trading-day / market status).

### Parameters

None.

### Example

```ts
const days = await sdk.reference.tradingCalendar();

console.log('total trading days:', days.length);
console.log('earliest:', days[0], 'latest:', days[days.length - 1]);

// Check a date yourself
const isOpen = days.includes('2026-06-01');
```

### Returns

Returns `Promise<string[]>`, elements being `'YYYY-MM-DD'` strings sorted ascending. Backed by a cache (~12 hours); the first call fetches the full list.

## Notes

1. **Cache**: `tradingCalendar` is backed by a ~12-hour cache, which the trading-day methods in `sdk.calendar.*` reuse.
2. **Market scope**: In the universal `stock-sdk` package, both the trading calendar and `dividendDetail` target A-shares. When using the Node enhanced edition `stock-node-sdk`, `dividendDetail` also supports **HK (Eastmoney direct) and US (Eastmoney direct + Nasdaq fallback)** stocks, plus Eastmoney / Sina HTML dual-source failover for A-shares (see [Node Enhanced Guide](../guide/node-sdk.md)).
3. **Prefer high-level conveniences**: for "is trading day / next trading day / market status", prefer [`sdk.calendar`](./calendar.md) instead of handling the raw array yourself.
