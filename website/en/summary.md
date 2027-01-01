# Stock SDK overview

> Generated from the SDK source and package metadata.

Fetch quotes and historical prices directly in the browser. Analyze mainland Chinese, Hong Kong and US stocks, funds, futures and options in TypeScript without a backend, Python or runtime dependencies.

## Package and entry points

This page describes `stock-sdk@2.6.0`. See the [installation guide](/en/guide/installation) for the latest stable package.

| Entry file | Size | Gzip |
| --- | --- | --- |
| `dist/index.js` | 3.60 KB | 1.63 KB |
| `dist/index.cjs` | 5.18 KB | 1.72 KB |

## Requests and indicators

- [Request options](/en/guide/request-governance) include `baseUrl`, `timeout`, `retry`, `headers`, `userAgent`, `rateLimit`, `rotateUserAgent`, `circuitBreaker`, `providerPolicies`, `fetchImpl`, `signal`, `hooks`.
- [Indicators](/en/guide/indicators) support `ma`, `macd`, `boll`, `kdj`, `rsi`, `wr`, `bias`, `cci`, `atr`, `obv`, `roc`, `dmi`, `sar`, `kc`.

## SDK methods

### Real-time Quotes

- `quotes.cn`
- `quotes.cnSimple`
- `quotes.hk`
- `quotes.us`
- `quotes.fund`

### K-line & Timeline

- `kline.cn`
- `kline.hk`
- `kline.us`
- `kline.cnMinute`
- `kline.hkMinute`
- `kline.usMinute`
- `quotes.timeline`
- `kline.withIndicators`
- `kline.signals`

### Chip Distribution

- `chips.cn`
- `chips.hk`
- `chips.us`

### Boards & Extended Data

- `board.byStock`
- `board.concept.byStock`
- `board.industry.list`
- `board.industry.spot`
- `board.industry.constituents`
- `board.industry.kline`
- `board.industry.minuteKline`
- `board.concept.list`
- `board.concept.spot`
- `board.concept.constituents`
- `board.concept.kline`
- `board.concept.minuteKline`
- `quotes.fundFlow`
- `quotes.largeOrder`
- `search`
- `reference.tradingCalendar`
- `reference.shareCapital`
- `reference.listingDates`
- `calendar.isTradingDay`
- `calendar.nextTradingDay`
- `calendar.prevTradingDay`
- `calendar.marketStatus`
- `reference.dividendDetail`

### Market Sentiment

- `sentiment.popularity`
- `sentiment.hotStocks`
- `sentiment.hotBoards`

### Futures & Options

- `futures.kline`
- `futures.globalSpot`
- `futures.globalKline`
- `futures.inventorySymbols`
- `futures.inventory`
- `futures.comexInventory`
- `options.index.spot`
- `options.index.kline`
- `options.cffex.quotes`
- `options.etf.months`
- `options.etf.expireDay`
- `options.etf.minute`
- `options.etf.dailyKline`
- `options.etf.fiveDayMinute`
- `options.commodity.spot`
- `options.commodity.kline`
- `options.lhb`

### Batch & Code Lists

- `codes.cn`
- `codes.us`
- `codes.hk`
- `codes.fund`
- `batch.cn`
- `batch.hk`
- `batch.us`
- `batch.byCodes`
- `batch.raw`

### Fund Flow (Deep)

- `fundFlow.individual`
- `fundFlow.market`
- `fundFlow.rank`
- `fundFlow.sectorRank`
- `fundFlow.sectorHistory`

### Northbound / Stock Connect

- `northbound.minute`
- `northbound.summary`
- `northbound.holdingRank`
- `northbound.history`
- `northbound.individual`

### Limit-Up Pool / Stock Changes

- `marketEvent.ztPool`
- `marketEvent.stockChanges`
- `marketEvent.boardChanges`
- `marketEvent.individualChanges`
- `marketEvent.individualChangesHistory`
- `marketEvent.unusualFluctuation`

### Dragon-Tiger List

- `dragonTiger.detail`
- `dragonTiger.stockStats`
- `dragonTiger.institution`
- `dragonTiger.branchRank`
- `dragonTiger.seatDetail`

### Block Trade / Margin Trading

- `blockTrade.marketStat`
- `blockTrade.detail`
- `blockTrade.dailyStat`
- `margin.accountInfo`
- `margin.targetList`

### Fund Deep Data

- `fund.dividendList`
- `fund.navHistory`
- `fund.rankHistory`
- `fund.profile`
- `fund.theme.getThemeList`
- `fund.theme.getThemeFunds`

## Further reading

- [Quick start](/en/guide/getting-started)
- [Browser usage](/en/guide/browser)
- [API reference](/en/api/)
- [Playground](/en/playground/)
