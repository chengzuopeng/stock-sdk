import type { TimeMeta } from '../core/time';

/** 股本变动历史。省略分页参数返回整个日期区间。 */
export interface ShareCapitalOptions {
  /** 起始日期（含），YYYY-MM-DD 或 YYYYMMDD */
  startDate?: string;
  /** 结束日期（含），YYYY-MM-DD 或 YYYYMMDD */
  endDate?: string;
  /** 按变动日期排序，默认最新在前 */
  order?: 'desc' | 'asc';
  /** 页码，从 1 开始 */
  page?: number;
  /** 每页条数，仅指定 page 时默认 200 */
  pageSize?: number;
}

/** A 股股本变动，数量均以股为单位。timestamp 对应变动日上海时间零点。 */
export interface ShareCapitalRecord extends TimeMeta {
  code: string;
  /** 变动日期 YYYY-MM-DD */
  date: string;
  totalShares: number | null;
  /** 限售股 */
  limitedShares: number | null;
  /** 无限售条件股份，可能包含非 A 股 */
  unlimitedShares: number | null;
  /** 流通 A 股 */
  listedAShares: number | null;
  /** 东财 FREE_SHARES 字段 */
  freeShares: number | null;
  changeReason: string | null;
  source: 'eastmoney';
}

/** 上市日期查询。省略 symbol 时按当前 A 股名录顺序返回，省略分页参数返回全部。 */
export interface ListingDatesOptions {
  /** 单只沪深北 A 股代码 */
  symbol?: string;
  /** 页码，从 1 开始 */
  page?: number;
  /** 每页条数，仅指定 page 时默认 100 */
  pageSize?: number;
}

/** A 股上市日期。东财未覆盖的当前股票仍保留代码和交易所。 */
export interface StockListingDate extends TimeMeta {
  code: string;
  name: string | null;
  exchange: 'SSE' | 'SZSE' | 'BSE';
  /** YYYY-MM-DD，缺失时日期和时间戳均为 null */
  listDate: string | null;
  /** 无匹配报表记录时为 null */
  source: 'eastmoney' | null;
}
