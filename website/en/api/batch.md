# sdk.batch · Batch Quotes

The `sdk.batch` namespace is for **whole-market or large-batch** quote fetching: pull a full A-share / HK / US market snapshot in one call, or fetch by a given set of codes. Compared with calling [quotes](/en/api/quotes) one by one, batch handles chunking and concurrency internally — ideal for screening, scanning and dashboards.

```ts
import { StockSDK } from 'stock-sdk'

const sdk = new StockSDK()
const all = await sdk.batch.cn()
```

## Methods

| Method | Description |
|---|---|
| `batch.cn(opts?)` | Whole-market A-share batch quotes |
| `batch.hk(opts?)` | Whole-market HK batch quotes |
| `batch.us(opts?)` | Whole-market US batch quotes |
| `batch.byCodes(codes, opts?)` | Batch A-share quotes for the specified codes |
| `batch.raw(params)` | Raw batch endpoint (passes low-level params through, returns unmerged raw structure) |

## Examples

### Whole-market snapshot

```ts
// Pull the entire A-share market at once
const all = await sdk.batch.cn()
console.log(all.length) // thousands of rows

// HK / US whole markets
const hk = await sdk.batch.hk()
const us = await sdk.batch.us()
```

### By codes

```ts
const quotes = await sdk.batch.byCodes(['600519', 'sz000001'])
const hk = await sdk.quotes.hk(['00700'])
const us = await sdk.quotes.us(['AAPL'])
```

### Progress callback

The callback receives the number of completed request batches and the total number of batches.

```ts
const all = await sdk.batch.cn({
  onProgress: (completed, total) => {
    console.log(`${completed}/${total}`)
  },
})
```

### Raw batch

`batch.raw` takes a comma-separated string of Tencent codes and returns the raw `key` and `fields` for each quote.

```ts
const raw = await sdk.batch.raw('sh600519,sz000001')
```

## Return

`batch.cn` and `batch.byCodes` return `FullQuote[]`. `batch.hk` and `batch.us` return `HKQuote[]` and `USQuote[]`. See [quote fields](/en/api/quotes).

```ts
const all = await sdk.batch.cn()

// Local screening over the whole market (or combine with stock-sdk/screener)
const hot = all.filter(
  (q) => q.assetType === 'stock' && q.changePercent > 5,
)
```

::: tip Units & caching
- Return values follow the v2 unified contract: percentages as percentage numbers, `timestamp` as `number | null`, and no `raw` field. Amount / price / volume have unified target units, but runtime values still follow each provider's raw convention.
- Whole-market snapshots pair well with a short-TTL cache to avoid repeated full pulls in a short window.
- `batch.raw` returns the raw structure and is **not** merged into the unified contract; its fields follow the underlying endpoint.
:::

> batch is often used as the input data source for `stock-sdk/screener`. Exact concurrency params, progress callback signature and raw structure are subject to the implementation.
