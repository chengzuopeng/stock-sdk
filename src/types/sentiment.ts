import type { QuoteSource } from './quotes';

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
