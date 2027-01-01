# sdk.quotes · Real-time Quotes

The `sdk.quotes` namespace provides real-time / snapshot quotes per market: A-share full and simple, HK, US, fund, plus fund flow (simple), large orders and intraday timeline.

```ts
import { StockSDK } from 'stock-sdk'

const sdk = new StockSDK()
const list = await sdk.quotes.cn(['600519', '000001'])
```

## Methods

| Method | Description |
|---|---|
| `quotes.cn(codes)` | A-share full quotes (five-level bid/ask, turnover rate, PE/PB, limit-up/down, etc.) |
| `quotes.cnSimple(codes)` | A-share simple quotes (trimmed fields, cheaper) |
| `quotes.hk(codes)` | HK quotes |
| `quotes.us(codes)` | US quotes |
| `quotes.fund(codes)` | Fund quotes (unit NAV / accumulated NAV) |
| `quotes.fundFlow(codes)` | Real-time fund-flow snapshot (simple, Eastmoney source) |
| `quotes.largeOrder(codes)` | Large orders |
| `quotes.timeline(code)` | Intraday timeline |

> **`quotes.fundFlow` vs `sdk.fundFlow.*`**: the former is a simple real-time fund-flow snapshot (Eastmoney source, with main/small-order inflow, outflow and net amounts); the latter is the deep fund flow (Eastmoney source, with individual / market / rank / sector history). They differ in dimensions — see [fundFlow](/en/api/fund-flow).

## Examples

### A-share quotes

```ts
// Input is an array of codes; symbol forms are lenient: bare / prefixed / secid
const quotes = await sdk.quotes.cn(['600519', 'sh601318', '000001'])

for (const q of quotes) {
  console.log(q.name, q.price, q.changePercent)
}
```

### A-share simple quotes

```ts
// Fewer fields, cheaper — good for polling watchlists / market boards
const simple = await sdk.quotes.cnSimple(['600519', '000858'])
```

### HK / US

Tencent US quotes return the requested ticker (`AAPL.OQ` → `AAPL`, `BRK.B.N` → `BRK.B`). The SDK checks each row against its request key and skips mismatches.

```ts
const hk = await sdk.quotes.hk(['00700', '09988']) // 5-digit → HK
const us = await sdk.quotes.us(['AAPL', 'TSLA']) // pure letters → US
```

::: tip HK quote freshness
HK stock quotes come from Tencent's real-time quote keys (such as `r_hk00700`), so they are live during trading hours; a code the real-time key can't serve falls back to the original key. Indices such as the Hang Seng Index (`HSI`) still use the original keys and may be delayed.
:::

### Fund

```ts
const fund = await sdk.quotes.fund(['161725'])
console.log(fund[0].nav, fund[0].accNav) // unit NAV / accumulated NAV
```

### Large orders / intraday timeline

```ts
const orders = await sdk.quotes.largeOrder(['600519'])
const timeline = await sdk.quotes.timeline('600519') // single code
```

## Return: the Quote discriminated union

A-share / HK / US / fund quotes return a **union discriminated by `assetType`** named `Quote`. Narrow with `switch` first, then access market-specific fields:

```ts
const [stocks, funds] = await Promise.all([
  sdk.quotes.cn(['600519']),
  sdk.quotes.fund(['161725']),
])

for (const q of [...stocks, ...funds]) {
  switch (q.assetType) {
    case 'stock':
      console.log(q.bid, q.ask, q.turnoverRate, q.pe) // A-share specific
      break
    case 'fund':
      console.log(q.nav, q.accNav) // fund specific
      break
  }
}
```

### Shared fields of `Quote`

| Field | Type | Description |
|---|---|---|
| `code` | `string` | Bare code (no prefix, e.g. `600519`) |
| `name` | `string` | Name |
| `market` | `'CN' \| 'HK' \| 'US'` | Trading region |
| `assetType` | `'stock' \| 'fund' \| 'index'` | Asset type (union discriminant) |
| `source` | `string` | Data source (`tencent` / `eastmoney` / `sina`) |
| `timestamp` | `number \| null` | UTC ms; `null` when unparseable |
| `tz` | `MarketTz` | Market timezone |

### Quote fields (stock-type)

| Field | Type | Description |
|---|---|---|
| `price` | `number` | Current price (the SDK follows the provider's raw convention) |
| `prevClose` / `open` / `high` / `low` | `number` | Prev close / open / high / low |
| `change` | `number` | Change amount |
| `changePercent` | `number` | Change percent (percentage number, e.g. `5.2`) |
| `volume` | `number` | Volume (the SDK follows the provider's raw convention) |
| `amount` | `number` | Turnover (the SDK follows the provider's raw convention) |

`FullQuote` includes five levels of `bid` and `ask`, `turnoverRate`, `pe` and `pb`. Hong Kong quotes include `lotSize` and `currency`. US quotes include `pe` and `pb`. Stocks and indices have `time`. For funds use `navDate`, `nav`, `accNav` and `change`.

::: tip Unit conventions
- Percentages are **percentage numbers** (`5.2` means 5.2%, not `0.052`).
- Amounts / prices target each market's **base quote currency** (CN = CNY / HK = HKD / US = USD), with **no cross-currency conversion**.
- Volume targets the **shares** unit.
- Runtime values still follow each provider's raw convention (for example, Tencent A-share volume is lots and turnover is in 10k CNY).
- Invalid timestamps are `null` (no longer `NaN`).
- Use [`batch.raw`](/en/api/batch) to inspect raw Tencent quotes.
:::

> `quotes.cnSimple` returns `SimpleQuote[]`. These compact quotes omit timestamps and depth. For full field definitions see [the quote types](https://github.com/chengzuopeng/stock-sdk/blob/master/src/types/quotes.ts).
