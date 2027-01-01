# Stock SDK

[![npm version](https://img.shields.io/npm/v/stock-sdk.svg?label=stock-sdk)](https://www.npmjs.com/package/stock-sdk)
[![npm downloads](https://img.shields.io/npm/dm/stock-sdk.svg)](https://www.npmjs.com/package/stock-sdk)
[![license](https://img.shields.io/npm/l/stock-sdk)](https://github.com/chengzuopeng/stock-sdk/blob/master/LICENSE)
[![MCP](https://img.shields.io/badge/protocol-MCP-blue)](https://stock-sdk.linkdiary.cn/en/mcp/)

English | **[中文](./README.md)**

**Fetch market data directly in your browser.** Use TypeScript to build watchlists and charts for mainland Chinese, Hong Kong and US stocks. Compute indicators, screen stocks and backtest strategies without a backend, Python or runtime dependencies.

[Playground](https://stock-sdk.linkdiary.cn/en/playground/) · [Quick start](https://stock-sdk.linkdiary.cn/en/guide/getting-started) · [API reference](https://stock-sdk.linkdiary.cn/en/api/) · [Browser guide](https://stock-sdk.linkdiary.cn/en/guide/browser)

> **Building a market data service or an AI research assistant?** Browsers restrict cross-origin requests and certain headers. Providers that require private API keys are also a poor fit for client-side code.
>
> [stock-node-sdk](https://github.com/chengzuopeng/stock-node-sdk) runs on Node.js and gives services and AI agents access to more providers, cross-market quotes, financial metrics, historical valuations and institutional holdings. For more reliable quotes, it can retry missing symbols with other providers and report the source, freshness and any remaining gaps.

## Install and get started

```bash
npm install stock-sdk
```

```ts
import { StockSDK } from 'stock-sdk';

const sdk = new StockSDK();

// Namespaced API (v2) — symbol input is tolerant: '600519' / 'sh600519' / '600519.SH' all work
const quotes = await sdk.quotes.cnSimple(['sh000001', 'sz000858', 'sh600519']);
quotes.forEach((q) => {
  console.log(`${q.name}: ${q.price} (${q.changePercent}%)`);
});

// History K-line + technical indicators
const kline = await sdk.kline.withIndicators('600519', {
  period: 'daily',
  indicators: { ma: { periods: [5, 10, 20] }, macd: {} },
});

// Whole-market A-share quotes (5000+ stocks, built-in concurrency control)
const all = await sdk.batch.cn({ concurrency: 5 });
console.log(`${all.length} stocks`);
```

Requests are subject to provider CORS rules and your page’s content security policy. Try them from your network in the Playground. Use `quotes` and `kline` for charts or import pure functions from `stock-sdk/indicators` to work offline with your own price series.

Includes ESM, CommonJS and TypeScript declarations. Compatible with Node.js 18+.

## A-share research and sentiment

> These seven methods require `stock-sdk` 2.6.0 or later.

Look up board membership and selection reasons, review share capital and listing dates, or compare popularity rankings. Eastmoney and Tonghuashun use distinct concept codes.

```ts
import { StockSDK } from 'stock-sdk'

const sdk = new StockSDK()
const codes = ['600519', 'sz000001', '300750.SZ']
const [boards, concepts] = await Promise.all([
  sdk.board.byStock(codes),
  sdk.board.concept.byStock(codes),
])
const ths = await sdk.board.concept.byStock(['300750'], { conceptSource: 'ths' })
const changes = await sdk.reference.shareCapital('000333', { pageSize: 5 })
const dates = await sdk.reference.listingDates({ symbol: '600519' })
const popularity = await sdk.sentiment.popularity({ pageSize: 20 })
const stocks = await sdk.sentiment.hotStocks({ pageSize: 20 })
const industries = await sdk.sentiment.hotBoards({ type: 'industry' })
```

[board](https://stock-sdk.linkdiary.cn/en/api/board) / [reference](https://stock-sdk.linkdiary.cn/en/api/reference) / [sentiment](https://stock-sdk.linkdiary.cn/en/api/sentiment)

## Signals / screener / backtest

MACD and BIAS round only their outputs. Pass enriched bars directly to `calcSignals` to preserve the MACD crossover direction through rounding. Serializing to JSON discards that extra precision.

```ts
import { StockSDK } from 'stock-sdk';
import { calcSignals } from 'stock-sdk/signals';
import { screen, backtest } from 'stock-sdk/screener';

const sdk = new StockSDK();
const kline = await sdk.kline.withIndicators('600519', {
  indicators: { ma: [5, 20], rsi: true },
});
const all = await sdk.batch.cn();

// Event detection (golden/death cross, overbought/oversold) on indicator-enriched K-lines
const signals = calcSignals(kline, {
  ma: { fast: 5, slow: 20 },
  rsi: {},
});

// Chainable screening over any quote array — purely local, no network
const picks = screen(all)
  .where((q) => q.pe != null && q.pe < 20)
  .where((q) => q.changePercent != null && q.changePercent > 3)
  .sortBy((q) => q.amount ?? 0)
  .top(20);

// Local backtest
const report = backtest({
  klines: kline,
  strategy: (bar, i, all) => 'hold', // return 'buy' | 'sell' | 'hold'
});
console.log(report.totalReturn, report.winRate, report.maxDrawdown);
```

---

## Request governance & errors

```ts
import { StockSDK } from 'stock-sdk';
import { HttpError, getSdkErrorCode } from 'stock-sdk/errors';

const sdk = new StockSDK({
  retry: { maxRetries: 2, baseDelay: 500 },
  providerPolicies: {
    eastmoney: { timeout: 12000, rateLimit: { requestsPerSecond: 3, maxBurst: 3 } },
  },
});

try {
  await sdk.quotes.cnSimple(['sh600519']);
} catch (error) {
  // v2 only throws SdkError, each carrying a stable code
  if (error instanceof HttpError) console.log(error.status, error.statusText);
  console.log(getSdkErrorCode(error)); // HTTP_ERROR / NETWORK_ERROR / TIMEOUT / ABORTED / PARSE_ERROR ...
}
```

---

## Subpath exports

For pure-compute use (indicators / symbols / signals / screener), import from a subpath so the bundle doesn't pull in `RequestClient` or any provider:

```ts
// 14 indicators, 17 pure functions in total (the MA family ships calcSMA /
// calcEMA / calcWMA variants): calcSMA / calcEMA / calcWMA / calcMA /
// calcMACD / calcBOLL / calcKDJ / calcRSI / calcWR / calcBIAS / calcCCI /
// calcATR / calcOBV / calcROC / calcDMI / calcSAR / calcKC
import { calcMACD, calcKDJ } from 'stock-sdk/indicators';
import { normalizeSymbol, toTencentSymbol } from 'stock-sdk/symbols';
import { calcSignals } from 'stock-sdk/signals';
import { screen, backtest } from 'stock-sdk/screener';
import { MemoryCacheStore, cacheThrough } from 'stock-sdk/cache';
import { SdkError, isSdkError, getSdkErrorCode } from 'stock-sdk/errors';
```

[`calcRSI`](https://stock-sdk.linkdiary.cn/en/api/indicators#calcrsi) returns a neutral `50` after a flat warm-up. A missing close and the next bar both yield `null`.

[`calcCCI`](https://stock-sdk.linkdiary.cn/en/api/indicators#calccci) returns `0` when typical prices in a full window differ only by floating-point rounding. It returns `null` during warm-up or if any high, low or close is missing.

---

## Market coverage matrix

Coverage varies by market — this table helps you quickly check whether the SDK fits your scenario.

- ✅ Supported ｜ ⚠️ Partial (see notes) ｜ ❌ Not yet ｜ — Not applicable

| Capability | A-share | HK | US | Mutual fund | Futures | Options |
|------|:----:|:----:|:----:|:--------:|:----:|:----:|
| Real-time quotes | ✅ | ✅ | ✅ | ✅ | ✅ global | ✅ ETF / CFFEX / commodity |
| History K-line (D/W/M) | ✅ | ✅ | ✅ | ⚠️ listed ETF/LOF | ✅ domestic + global | ✅ |
| Minute K-line (5/15/30/60) | ✅ | ✅ `kline.hkMinute` | ✅ `kline.usMinute` | ⚠️ listed ETF/LOF | ❌ | ❌ |
| Chip distribution (CYQ) | ✅ `chips.cn` | ✅ `chips.hk` | ✅ `chips.us` | — | — | — |
| Intraday (1-min) | ✅ `quotes.timeline` | ✅ `kline.hkMinute`(period='1') | ✅ `kline.usMinute`(period='1') | ⚠️ listed ETF/LOF | ❌ | ✅ ETF options |
| Dividends | ✅ | ❌ | ❌ | ✅ Funds + ETF | — | — |
| Fund flow | ✅ stock/market/rank/sector | ❌ | ❌ | — | — | — |
| Sectors (industry / concept) | ✅ | ❌ | ❌ | ❌ | — | — |
| Dragon-tiger list | ✅ | — | — | — | — | ✅ option LHB |
| Stock Connect / northbound | ✅ northbound | ✅ southbound | — | — | — | — |
| Block trades / margin | ✅ | ❌ | ❌ | — | — | — |
| Limit-up pool / abnormal moves | ✅ | — | — | — | — | — |
| Code list / batch quotes | ✅ 5000+ | ✅ | ✅ | ✅ codes | ❌ | ❌ |
| Inventory data | — | — | — | — | ✅ domestic + COMEX | — |
| Trading calendar | ✅ `calendar.*` | ⚠️ market status only | ⚠️ market status only | — | — | — |

> **Data latency**: real-time quotes come from public endpoints (Tencent Finance / Eastmoney, etc.), **not exchange matching feeds** — typically delayed by seconds to minutes. Not suitable for high-frequency trading decisions.
>
> Eastmoney is the primary source for CN stocks. Adjusted history (`qfq` by default, or `hfq`) can fall back to matching Tencent bars. Adjusted 5/15/30/60-minute bars require Eastmoney. Set `adjust: ''` to allow raw bars from Tencent and then Sina. Use `new StockSDK({ klineFallback: false })` to disable fallback.
>
> `calendar.marketStatus` recognizes scheduled holidays in mainland China and Hong Kong for 2024–2027 and in the US for 2024–2028, including early closes in Hong Kong and the US. Tencent US quotes return the requested ticker (`AAPL.OQ` → `AAPL`, `BRK.B.N` → `BRK.B`). The SDK checks each row against its request key and skips mismatches.

---

## API overview (namespaces)

💡 Full API in the [documentation](https://stock-sdk.linkdiary.cn/en/api/). In v2, every method lives under a namespace:

| Namespace | Representative methods |
|---|---|
| `sdk.quotes` | `.cn` / `.cnSimple` / `.hk` / `.us` / `.fund` / `.fundFlow` / `.largeOrder` / `.timeline` |
| `sdk.codes` | `.cn` / `.us` / `.hk` / `.fund` |
| `sdk.batch` | `.cn` / `.hk` / `.us` / `.byCodes` / `.raw` |
| `sdk.kline` | `.cn` / `.cnMinute` / `.hk` / `.hkMinute` / `.us` / `.usMinute` / `.withIndicators` / `.signals` |
| `sdk.chips` | `.cn` / `.hk` / `.us` (chip distribution: profit ratio / avg cost / cost ranges / chip peak) |
| `sdk.sentiment` | `.popularity` / `.hotStocks` / `.hotBoards` |
| `sdk.board` | `.byStock` / `.concept.byStock` / `.industry.*` / `.concept.*` (`list` / `spot` / `constituents` / `kline` / `minuteKline`) |
| `sdk.options` | `.index.*` / `.etf.*` / `.commodity.*` / `.cffex.*` / `.lhb` |
| `sdk.futures` | `.kline` / `.globalSpot` / `.globalKline` / `.inventory` / `.comexInventory` … |
| `sdk.fundFlow` | `.individual` / `.market` / `.rank` / `.sectorRank` (both rankings support `page` / `pageSize`) / `.sectorHistory` |
| `sdk.northbound` | `.minute` / `.summary` / `.holdingRank` / `.history` / `.individual` |
| `sdk.marketEvent` | `.ztPool` / `.stockChanges` (multi-type / `'all'` / `page` paging) / `.boardChanges` / `.individualChanges` / `.individualChangesHistory` (per-stock changes) / `.unusualFluctuation` (regulatory fluctuation alerts) |
| `sdk.dragonTiger` | `.detail` / `.stockStats` / `.institution` / `.branchRank` / `.seatDetail` |
| `sdk.blockTrade` / `sdk.margin` | block trades / margin trading |
| `sdk.fund` | `.dividendList` / `.navHistory` / `.rankHistory` / `.profile` / `.theme.*` (`getThemeList` / `getThemeFunds`) |
| `sdk.calendar` | `.isTradingDay` / `.nextTradingDay` / `.prevTradingDay` / `.marketStatus` |
| `sdk.reference` | `.shareCapital` / `.listingDates` / `.dividendDetail` / `.tradingCalendar` |
| top-level | `sdk.search(keyword)` |

Use `sdk.quotes.fundFlow(codes)` for A-share fund flow snapshots and `sdk.fundFlow.*` for history, rankings and sectors.

> Migrating from the v1 flat API? See the [v1 → v2 migration guide](https://stock-sdk.linkdiary.cn/en/guide/migration-v1-to-v2) (with the full `sdk.getXxx()` → `sdk.<ns>.<method>()` mapping).

## CLI and MCP

On Node.js 18+, the CLI supports 101 methods. MCP exposes 31 tools by default. Set `STOCK_SDK_MCP_TOOLS=full` for all 100 tools.

```bash
npx stock-sdk quote 600519 --pretty
npx stock-sdk kline 600519 --period daily --limit 30
npx stock-sdk mcp
```

[CLI](https://stock-sdk.linkdiary.cn/en/cli/) · [MCP](https://stock-sdk.linkdiary.cn/en/mcp/installation)

## Dev checks

```bash
pnpm typecheck
pnpm build
pnpm test
pnpm docs:check
pnpm test:integration:smoke   # provider smoke tests (real network)
pnpm test:pack
pnpm test:integration:full
```

---

## License

[ISC](./LICENSE)

---

🌐 [Website](https://stock-sdk.linkdiary.cn) | 📦 [NPM (`stock-sdk`)](https://www.npmjs.com/package/stock-sdk) | 📖 [GitHub](https://github.com/chengzuopeng/stock-sdk) | 🎮 [Live Demo](https://stock-sdk.linkdiary.cn/playground/) | 🧭 [Stock Dashboard](https://chengzuopeng.github.io/stock-dashboard/) | 🐛 [Issues](https://github.com/chengzuopeng/stock-sdk/issues)

---

If this project helps you, a Star ⭐ or an Issue is very welcome.
