/**
 * 行业板块列表项
 */
export interface IndustryBoard {
  /** 排名 */
  rank: number;
  /** 板块名称 */
  name: string;
  /** 板块代码，如 BK1027 */
  code: string;
  /** 最新价 */
  price: number | null;
  /** 涨跌额 */
  change: number | null;
  /** 涨跌幅% */
  changePercent: number | null;
  /** 总市值 */
  totalMarketCap: number | null;
  /** 换手率% */
  turnoverRate: number | null;
  /** 上涨家数 */
  riseCount: number | null;
  /** 下跌家数 */
  fallCount: number | null;
  /** 领涨股名称 */
  leadingStock: string | null;
  /** 领涨股涨跌幅% */
  leadingStockChangePercent: number | null;
}

/**
 * 行业板块实时行情指标
 */
export interface IndustryBoardSpot {
  item: string;
  value: number | null;
}

/**
 * 行业板块成分股
 */
export interface IndustryBoardConstituent {
  /** 排名 */
  rank: number;
  /** 股票代码 */
  code: string;
  /** 股票名称 */
  name: string;
  /** 最新价 */
  price: number | null;
  /** 涨跌幅% */
  changePercent: number | null;
  /** 涨跌额 */
  change: number | null;
  /** 成交量 */
  volume: number | null;
  /** 成交额 */
  amount: number | null;
  /** 振幅% */
  amplitude: number | null;
  /** 最高价 */
  high: number | null;
  /** 最低价 */
  low: number | null;
  /** 开盘价 */
  open: number | null;
  /** 昨收 */
  prevClose: number | null;
  /** 换手率% */
  turnoverRate: number | null;
  /** 市盈率 */
  pe: number | null;
  /** 市净率 */
  pb: number | null;
}

/**
 * 行业板块历史 K 线
 */
export interface IndustryBoardKline {
  date: string;
  open: number | null;
  close: number | null;
  high: number | null;
  low: number | null;
  volume: number | null;
  amount: number | null;
  amplitude: number | null;
  changePercent: number | null;
  change: number | null;
  turnoverRate: number | null;
}

/**
 * 行业板块 1 分钟分时
 */
export interface IndustryBoardMinuteTimeline {
  time: string;
  open: number | null;
  close: number | null;
  high: number | null;
  low: number | null;
  volume: number | null;
  amount: number | null;
  /** 最新价 */
  price: number | null;
}

/**
 * 行业板块分钟 K 线（5/15/30/60）
 */
export interface IndustryBoardMinuteKline {
  time: string;
  open: number | null;
  close: number | null;
  high: number | null;
  low: number | null;
  volume: number | null;
  amount: number | null;
  amplitude: number | null;
  changePercent: number | null;
  change: number | null;
  turnoverRate: number | null;
}

/**
 * 概念板块类型复用行业板块结构
 */
export type ConceptBoard = IndustryBoard;
export type ConceptBoardSpot = IndustryBoardSpot;
export type ConceptBoardConstituent = IndustryBoardConstituent;
export type ConceptBoardKline = IndustryBoardKline;
export type ConceptBoardMinuteTimeline = IndustryBoardMinuteTimeline;
export type ConceptBoardMinuteKline = IndustryBoardMinuteKline;

/** 个股所属板块。无法确认归类的东财标签保留为 other。 */
export interface StockBoard {
  code: string;
  name: string;
  boardCode: string;
  boardName: string;
  type: 'industry' | 'region' | 'concept' | 'other';
  rawType: string | null;
  rank: number | null;
  isPrecise: boolean | null;
  source: 'eastmoney';
}

/** 按板块类型筛选个股归属，默认返回全部。 */
export interface StockBoardOptions {
  type?: 'all' | StockBoard['type'];
}

/** 同一只股票在各数据源的概念分类与入选理由。 */
export interface StockConcept {
  code: string;
  /** 东财 BK 代码或同花顺概念指数代码。无指数代码的同花顺概念为 null。 */
  conceptCode: string | null;
  name: string;
  reason: string | null;
  rank: number | null;
  /** 东财精准概念为 true，同花顺未提供对应标记。 */
  isPrecise: boolean | null;
  source: 'eastmoney' | 'ths';
}

/** 默认按东财精准概念查询。两套分类口径不同，不跨源降级。 */
export interface StockConceptOptions {
  conceptSource?: StockConcept['source'];
}
