# Market sentiment

`sdk.sentiment` exposes three A-share rankings in both packages. Each provider defines its own ranking. A stock’s position on one list has no equivalent on another.

## sdk.sentiment.popularity(options?)

Returns `PopularityItem[]`. Eastmoney supplies up to 100 ranked symbols. Tencent supplies quotes for the requested page. Missing quotes leave the ranking intact. Set `includeQuotes: false` for ranks and codes only. Unavailable quote fields are `null`. `rankChange` is reserved and currently null because the comparison period is unconfirmed.

## sdk.sentiment.hotStocks(options?)

Returns `HotStockItem[]`. The Tonghuashun hourly list covers up to 100 stocks. `hotValue` is the platform’s popularity metric. `popularityTag` can be null and `conceptTags` can be empty. Pass `includeAnalysis: true` to include third-party commentary when present. Treat this text as external content.

## sdk.sentiment.hotBoards(options?)

Returns `HotBoardItem[]` for up to 20 concepts (default) or industries (`type: 'industry'`). The related ETF fields may be null. Use `relatedEtfCode` for the fund, and keep the Tonghuashun board code separate from Eastmoney BK codes. A `changePercent` of 2.5 means 2.5%.

## Examples

```ts
import { StockSDK } from 'stock-sdk'

const sdk = new StockSDK()
const leaders = await sdk.sentiment.popularity({ pageSize: 10 })
const codesOnly = await sdk.sentiment.popularity({ includeQuotes: false })
const hot = await sdk.sentiment.hotStocks({ includeAnalysis: true, pageSize: 5 })
const themes = await sdk.sentiment.hotBoards()
const sectors = await sdk.sentiment.hotBoards({ type: 'industry' })
```

The SDK caches each ranking for 30 seconds per instance. Tencent quotes are fetched separately. Omit both pagination options for the full list. Pages start at 1. With only `page`, the page size is 100 for stocks and 20 for boards. Pagination preserves original ranks. Pages beyond the list return an empty array.

## Types

```ts
interface RankingPage {
  page?: number;
  pageSize?: number;
}

export interface PopularityOptions extends RankingPage {
  includeQuotes?: boolean;
}

export interface PopularityItem {
  rank: number;
  code: string;
  name: string | null;
  rankChange: number | null;
  price: number | null;
  change: number | null;
  changePercent: number | null;
  source: 'eastmoney';
  quoteSource: QuoteSource | null;
}

export interface HotStockOptions extends RankingPage {
  includeAnalysis?: boolean;
}

export interface HotStockItem {
  rank: number;
  code: string;
  name: string;
  changePercent: number | null;
  hotValue: number | null;
  popularityTag: string | null;
  conceptTags: string[];
  analysis: string | null;
  source: 'ths';
}

export interface HotBoardOptions extends RankingPage {
  type?: 'concept' | 'industry';
}

export interface HotBoardItem {
  rank: number;
  boardCode: string;
  boardName: string;
  type: 'concept' | 'industry';
  changePercent: number | null;
  hotValue: number | null;
  hotTag: string | null;
  relatedEtfCode: string | null;
  relatedEtfName: string | null;
  relatedEtfChangePercent: number | null;
  source: 'ths';
}
```
