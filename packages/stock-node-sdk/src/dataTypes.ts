import type { MarketTz } from '@stock-sdk/core/core';
import type { ProviderId } from '@stock-sdk/core/router';
import type { SupportedMarket } from '@stock-sdk/core/sdk/index';

/** Inclusive calendar query in market-local dates. */
export interface TradingSessionsOptions {
  market?: SupportedMarket;
  startDate: string;
  endDate?: string;
}

export type TradingSessionKind = 'regular' | 'half_day' | 'closed';

/** A regular trading period with wall-clock and UTC epoch times. */
export interface TradingSessionPeriod {
  open: string;
  close: string;
  openTimestamp: number;
  closeTimestamp: number;
}

/** Published cash-equity sessions for a single date. */
export interface TradingSession {
  market: SupportedMarket;
  date: string;
  tz: MarketTz;
  kind: TradingSessionKind;
  periods: TradingSessionPeriod[];
  source: ProviderId;
}

export type CnEquityExchange = 'SSE' | 'SZSE' | 'BSE';

/** Query for a single A-share market close, in Asia/Shanghai dates. */
export interface CnDailySnapshotOptions {
  tradeDate: string;
  exchange?: CnEquityExchange;
  /** Include daily valuation and capitalisation (default true). */
  includeValuation?: boolean;
}

/** Unadjusted OHLC joined to valuation from the same date. Volume is in shares and amounts in CNY. */
export interface CnDailySnapshot {
  code: string;
  symbol: string;
  exchange: CnEquityExchange;
  tradeDate: string;
  open: number;
  high: number;
  low: number;
  close: number;
  /** Previous close as reported, including an ex-rights adjustment when supplied. */
  prevClose: number | null;
  volume: number;
  amount: number;
  turnoverRate: number | null;
  peTtm: number | null;
  pb: number | null;
  totalMarketCap: number | null;
  circulatingMarketCap: number | null;
  currency: 'CNY';
  source: ProviderId;
}

export type SecurityStatus = 'listed' | 'delisted' | 'suspended';

/** A-share directory query. activeOn filters listing validity dates. */
export interface SecurityMasterOptions {
  exchange?: CnEquityExchange;
  activeOn?: string;
  status?: SecurityStatus;
}

export interface SecurityMasterEntry {
  code: string;
  symbol: string;
  exchange: CnEquityExchange;
  name: string;
  board: string | null;
  currency: string | null;
  listDate: string | null;
  delistDate: string | null;
  status: SecurityStatus;
  source: ProviderId;
}

/** Optional inclusive market-local date bounds. */
export interface DateRangeOptions {
  startDate?: string;
  endDate?: string;
}

/** Inclusive range for historical constituent-weight snapshots. */
export interface IndexWeightsOptions extends Required<DateRangeOptions> {}

/** Weight in percent on the provider's snapshot date. */
export interface IndexWeight {
  index: string;
  symbol: string;
  tradeDate: string;
  weight: number;
  source: ProviderId;
}

/** Cumulative adjustment factor reported for one trading date. */
export interface AdjustmentFactor {
  symbol: string;
  tradeDate: string;
  factor: number;
  source: ProviderId;
}

export type CorporateActionKind = 'dividend' | 'repurchase' | 'rights' | 'shareChange' | 'split';

export interface CorporateActionsOptions extends DateRangeOptions {
  type: CorporateActionKind;
}

interface CorporateActionBase {
  code: string;
  symbol: string;
  name: string;
  source: ProviderId;
  announcementDate: string | null;
  effectiveDate: string | null;
}

export interface DividendAction extends CorporateActionBase {
  type: 'dividend';
  recordDate: string | null;
  paymentDate: string | null;
  cashPerShare: number | null;
  stockPerShare: number | null;
  currency: string | null;
  status: string | null;
}

export interface RepurchaseAction extends CorporateActionBase {
  type: 'repurchase';
  status: string | null;
  shares: number | null;
  amount: number | null;
  currency: string | null;
}

export interface RightsAction extends CorporateActionBase {
  type: 'rights';
  recordDate: string | null;
  subscriptionStartDate: string | null;
  subscriptionEndDate: string | null;
  sharesPerShare: number | null;
  subscriptionPrice: number | null;
  currency: string | null;
}

export interface ShareChangeAction extends CorporateActionBase {
  type: 'shareChange';
  totalShares: number;
  previousShares: number | null;
  reason: string | null;
}

export interface SplitAction extends CorporateActionBase {
  type: 'split';
  /** New shares per old share. */
  ratio: number;
}

export type CorporateAction = DividendAction | RepurchaseAction | RightsAction | ShareChangeAction | SplitAction;

/** Daily ECB rates in units of quote currency per unit of base currency. */
export interface FxRatesOptions extends Required<DateRangeOptions> {
  base: string;
  quote: string;
}

export interface FxRate {
  date: string;
  base: string;
  quote: string;
  rate: number;
  source: ProviderId;
}

export interface MacroSeriesOptions extends DateRangeOptions {
  /** FRED vintage date, inclusive. */
  asOf?: string;
}

export interface MacroObservation {
  series: string;
  date: string;
  value: number | null;
  vintageStart: string | null;
  vintageEnd: string | null;
  source: ProviderId;
}

export type UsBarFeed = 'sip' | 'iex';
export type UsBarAdjustment = 'raw' | 'split' | 'dividend' | 'all';

export interface UsBarsOptions extends Required<DateRangeOptions> {
  feed?: UsBarFeed;
  adjustment?: UsBarAdjustment;
}

export interface UsMarketBar {
  code: string;
  date: string;
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  feed: UsBarFeed;
  adjustment: UsBarAdjustment;
  currency: 'USD';
  source: ProviderId;
}
