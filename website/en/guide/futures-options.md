# Futures & Options

stock-sdk exposes futures and options data under two namespaces: `sdk.futures` and `sdk.options`. This page gives an overview; per-method parameters and return shapes live in the API chapters [futures](/en/api/futures) and [options](/en/api/options).

::: tip Contract codes
The examples show the expected code formats. For live quotes, use a current contract. For inventory, use the product code from `inventorySymbols()`.
:::

## Futures: sdk.futures

`sdk.futures` covers domestic futures K-lines, global (overseas) futures quotes / K-lines, and exchange inventory data.

| Method | Description |
|---|---|
| `futures.kline(symbol, opts?)` | Domestic futures historical K-line |
| `futures.globalSpot(opts?)` | Global futures real-time quote (COMEX / NYMEX / CBOT / LME, etc.) |
| `futures.globalKline(symbol, opts?)` | Global futures historical K-line |
| `futures.inventorySymbols()` | List of futures varieties with inventory data |
| `futures.inventory(symbol, opts?)` | Inventory data for a given variety |
| `futures.comexInventory(metal, opts?)` | COMEX inventory for `'gold'` or `'silver'` |

### Examples

```ts
import { StockSDK } from 'stock-sdk'

const sdk = new StockSDK()

// Domestic futures K-line: rebar steel 2510 contract
const rbKline = await sdk.futures.kline('rb2510', { period: 'daily' })

// Global futures real-time quote
const quotes = await sdk.futures.globalSpot({ pageSize: 20 })

// Global futures K-line
const wtiKline = await sdk.futures.globalKline('CL00Y', { period: 'daily' })

// Inventory: list available varieties first, then fetch specific inventory
const symbols = await sdk.futures.inventorySymbols()
const inv = await sdk.futures.inventory('rb')

// COMEX inventory
const comexInv = await sdk.futures.comexInventory('gold')
```

Exact parameters (period, range, adjustment, etc.) and return fields follow the implementation.

## Options: sdk.options

`sdk.options` splits by underlying category into four sub-namespaces—`index` (index options), `etf` (ETF options), `commodity` (commodity options), `cffex` (CFFEX options)—plus a top-level `options.lhb` (options dragon-tiger list).

| Sub-namespace | Methods | Description |
|---|---|---|
| `options.index` | `spot` / `kline` | Index option real-time quote / K-line |
| `options.etf` | `months` / `expireDay` / `minute` / `dailyKline` / `fiveDayMinute` | ETF options: contract months / expiry / intraday / daily K / five-day intraday |
| `options.commodity` | `spot` / `kline` | Commodity option real-time quote / K-line |
| `options.cffex` | `quotes` | CFFEX option quotes |
| `options` (top-level) | `lhb(symbol, date)` | Options dragon-tiger list |

### Index options

```ts
// Index option real-time quote and K-line
const idxSpot = await sdk.options.index.spot('io', 'io2504')
const idxKline = await sdk.options.index.kline('io2504C3600')
```

### ETF options

A typical ETF-options flow is "list months → get expiry → fetch quotes / K-line":

```ts
// 1. Tradable months for an ETF option
const { months } = await sdk.options.etf.months('50ETF')

// 2. Expiry day for a given month
if (months.length) {
  const expiry = await sdk.options.etf.expireDay('50ETF', months[0])
  console.log(expiry.expireDay)
}

// 3. Market data
const minute = await sdk.options.etf.minute('10004336')        // intraday
const dailyK = await sdk.options.etf.dailyKline('10004336')    // daily K
const fiveDay = await sdk.options.etf.fiveDayMinute('10004336') // five-day intraday
```

### Commodity and CFFEX options

```ts
// Commodity options
const cmdSpot = await sdk.options.commodity.spot('m', 'm2409')
const cmdKline = await sdk.options.commodity.kline('m2409C3200')

// CFFEX option quotes
const cffex = await sdk.options.cffex.quotes()

// Options dragon-tiger list (top-level method)
const lhb = await sdk.options.lhb('510050', '2025-06-06')
```

## Interpreting results

- Futures and option daily bars carry `date`. ETF option minute data has both `date` and `time`. Prices use the contract's quote unit.
- `globalSpot` returns a list. Match its `code` to the desired contract. The `pageSize` option sets the number of items per upstream request.
- Option quotes contain `calls` and `puts`. Use a contract with a direction and strike price to fetch its daily bars. See the [options API](/en/api/options).
