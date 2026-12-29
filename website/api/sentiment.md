# 市场情绪

两个包都通过 `sdk.sentiment` 提供三种 A 股榜单。每个平台独立计算排名，不能将两个榜单的热度值或名次当作同一个指标。

## sdk.sentiment.popularity(options?)

返回 `PopularityItem[]`。东财提供前 100 名，腾讯为当前页补充报价。补价失败时保留原始排名，缺失字段为 `null`。只需要代码和排名时传 `includeQuotes: false`。上游名次变化的比较基准尚未确认，`rankChange` 暂为 `null`。

## sdk.sentiment.hotStocks(options?)

返回 `HotStockItem[]`。同花顺小时榜最多 100 只，`hotValue` 是平台热度值。`popularityTag` 可空，`conceptTags` 可为空数组。显式传 `includeAnalysis: true` 才附带可用的同花顺分析原文，请作为外部内容处理。

## sdk.sentiment.hotBoards(options?)

返回 `HotBoardItem[]`，默认取前 20 个概念，改用 `type: 'industry'` 查询行业榜。关联 ETF 信息可能为空。查询 ETF 请用 `relatedEtfCode`，不要将同花顺板块代码传给东财 BK 接口。涨跌幅均为百分数，2.5 表示 2.5%。

## 示例

```ts
import { StockSDK } from 'stock-sdk'

const sdk = new StockSDK()
const leaders = await sdk.sentiment.popularity({ pageSize: 10 })
const codesOnly = await sdk.sentiment.popularity({ includeQuotes: false })
const hot = await sdk.sentiment.hotStocks({ includeAnalysis: true, pageSize: 5 })
const themes = await sdk.sentiment.hotBoards()
const sectors = await sdk.sentiment.hotBoards({ type: 'industry' })
```

榜单按实例缓存 30 秒，腾讯补价单独请求。省略分页参数返回完整榜单。页码从 1 开始，只传 `page` 时个股榜每页 100 条，板块榜每页 20 条。分页保留原始名次，超出范围返回空数组。

## 类型

```ts
/** 在上游榜单内分页。页码从 1 开始，未传分页参数时返回整个榜单。 */
interface RankingPage {
  page?: number;
  pageSize?: number;
}

/** 东方财富人气榜查询选项（前 100 名）。 */
export interface PopularityOptions extends RankingPage {
  /** 仅为当前页补充腾讯行情，默认 true。 */
  includeQuotes?: boolean;
}

/** 东方财富人气榜记录。未请求行情或行情不可用时仍保留上游名次。 */
export interface PopularityItem {
  rank: number;
  code: string;
  name: string | null;
  /** 上游名次变化的比较基准尚未确认，当前返回 null。 */
  rankChange: number | null;
  /** 最新价，元。 */
  price: number | null;
  /** 涨跌额，元。 */
  change: number | null;
  /** 涨跌幅，百分数。 */
  changePercent: number | null;
  source: 'eastmoney';
  quoteSource: QuoteSource | null;
}

/** 同花顺 A 股小时热股榜查询选项（前 100 名）。 */
export interface HotStockOptions extends RankingPage {
  /** 返回同花顺提供的分析原文，默认 false。 */
  includeAnalysis?: boolean;
}

/** 同花顺热股榜记录。 */
export interface HotStockItem {
  rank: number;
  code: string;
  name: string;
  /** 涨跌幅，百分数。 */
  changePercent: number | null;
  hotValue: number | null;
  popularityTag: string | null;
  conceptTags: string[];
  /** 仅在 includeAnalysis 为 true 且上游有此字段时提供。 */
  analysis: string | null;
  source: 'ths';
}

/** 同花顺热门板块查询选项（前 20 名）。 */
export interface HotBoardOptions extends RankingPage {
  /** 榜单类型，默认 concept。 */
  type?: 'concept' | 'industry';
}

/** 同花顺热门板块及关联 ETF。板块代码使用同花顺编码。 */
export interface HotBoardItem {
  rank: number;
  boardCode: string;
  boardName: string;
  type: 'concept' | 'industry';
  /** 涨跌幅，百分数。 */
  changePercent: number | null;
  hotValue: number | null;
  hotTag: string | null;
  relatedEtfCode: string | null;
  relatedEtfName: string | null;
  /** 关联 ETF 涨跌幅，百分数。 */
  relatedEtfChangePercent: number | null;
  source: 'ths';
}
```
