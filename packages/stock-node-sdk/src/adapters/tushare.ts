import { addDays, asyncPool, toNumberSafe, UpstreamError } from '@stock-sdk/core/core';
import type { SourceAdapter } from '@stock-sdk/core/router';
import type {
  AdjustmentFactor, CnDailySnapshot, CnDailySnapshotOptions, CnEquityExchange, DateRangeOptions, DividendAction,
  IndexWeight, IndexWeightsOptions, SecurityMasterEntry, SecurityMasterOptions, SecurityStatus,
} from '../dataTypes';
import { isoDate } from '../dateRange';
import type { NodeHttpClient } from '../transport/nodeHttpClient';
import type { ActionInput } from './corporateActions';
import { reportingCurrency } from './financialCurrency';
import { TushareClient } from './tushareClient';

const SOURCE = 'tushare';
const LIST_STATUS = { listed: 'L', delisted: 'D', suspended: 'P' } as const;
const DAILY_FIELDS = ['ts_code', 'trade_date', 'open', 'close', 'high', 'low', 'pre_close', 'vol', 'amount'];
const DAILY_BASIC_FIELDS = ['ts_code', 'trade_date', 'turnover_rate', 'pe_ttm', 'pb', 'total_mv', 'circ_mv'];

interface EquityCode {
  code: string;
  symbol: string;
  exchange: CnEquityExchange;
}

function parseEquity(raw: unknown): EquityCode | null {
  if (typeof raw !== 'string') return null;
  const match = /^(\d{6})\.(SH|SZ|BJ)$/.exec(raw);
  if (!match) return null;
  const exchange = match[2] === 'SH' ? 'SSE' : match[2] === 'SZ' ? 'SZSE' : 'BSE';
  return { code: match[1], symbol: raw, exchange };
}

function compact(date?: string): string {
  return date?.replaceAll('-', '') ?? '';
}

function scaled(raw: unknown, multiplier: number): number | null {
  const value = toNumberSafe(raw);
  return value === null ? null : value * multiplier;
}

function stringValue(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

async function fetchDaily(api: TushareClient, options: CnDailySnapshotOptions): Promise<CnDailySnapshot[]> {
  const { tradeDate, exchange, includeValuation = true } = options;
  const params = { trade_date: compact(tradeDate) };
  const daily = await api.query('daily', params, DAILY_FIELDS);
  if (daily.length === 0) return [];
  const metrics = includeValuation ? await api.query('daily_basic', params, DAILY_BASIC_FIELDS) : [];
  const byCode = new Map(metrics.filter((row) => isoDate(row.trade_date) === tradeDate).map((row) => [row.ts_code, row]));
  const snapshots = new Map<string, CnDailySnapshot>();
  for (const row of daily) {
    const identity = parseEquity(row.ts_code);
    const open = toNumberSafe(row.open);
    const high = toNumberSafe(row.high);
    const low = toNumberSafe(row.low);
    const close = toNumberSafe(row.close);
    const volume = scaled(row.vol, 100);
    const amount = scaled(row.amount, 1_000);
    if (!identity || isoDate(row.trade_date) !== tradeDate || open === null || high === null || low === null ||
        close === null || volume === null || amount === null) {
      throw new UpstreamError('Tushare daily returned an invalid price record or trade date', SOURCE);
    }
    if (exchange && identity.exchange !== exchange) continue;
    const extra = byCode.get(identity.symbol);
    snapshots.set(identity.symbol, {
      ...identity, tradeDate, open, high, low, close, volume, amount,
      prevClose: toNumberSafe(row.pre_close), turnoverRate: toNumberSafe(extra?.turnover_rate),
      peTtm: toNumberSafe(extra?.pe_ttm), pb: toNumberSafe(extra?.pb),
      totalMarketCap: scaled(extra?.total_mv, 10_000), circulatingMarketCap: scaled(extra?.circ_mv, 10_000),
      currency: 'CNY', source: SOURCE,
    });
  }
  return [...snapshots.values()].sort((a, b) => a.symbol.localeCompare(b.symbol));
}

async function fetchSecurities(api: TushareClient, options: SecurityMasterOptions): Promise<SecurityMasterEntry[]> {
  const { status, exchange, activeOn } = options;
  const statuses = status ? [status] : Object.keys(LIST_STATUS) as SecurityStatus[];
  const batches = await asyncPool(statuses.map((current) => async () => {
    const rows = await api.query('stock_basic', { exchange: exchange ?? '', list_status: LIST_STATUS[current] },
      ['ts_code', 'name', 'market', 'curr_type', 'list_date', 'delist_date']);
    return rows.flatMap((row): SecurityMasterEntry[] => {
      const identity = parseEquity(row.ts_code);
      if (!identity || (exchange && identity.exchange !== exchange)) return [];
      const listDate = isoDate(row.list_date);
      const delistDate = isoDate(row.delist_date);
      if (activeOn && (!listDate || listDate > activeOn || (delistDate && activeOn >= delistDate) ||
        (current === 'delisted' && !delistDate))) return [];
      return [{ ...identity, name: stringValue(row.name) ?? identity.code, board: stringValue(row.market),
        currency: reportingCurrency(row.curr_type), listDate, delistDate, status: current, source: SOURCE }];
    });
  }), 2, true);
  return [...new Map(batches.flat().map((row) => [row.symbol, row])).values()].sort((a, b) => a.symbol.localeCompare(b.symbol));
}

async function fetchIndexWeights(api: TushareClient, index: string, options: IndexWeightsOptions): Promise<IndexWeight[]> {
  const rows = new Map<string, IndexWeight>();
  for (let start = options.startDate; start <= options.endDate;) {
    const monthEnd = addDays(start, 27);
    const end = monthEnd < options.endDate ? monthEnd : options.endDate;
    const batch = await api.query('index_weight', { index_code: index, start_date: compact(start), end_date: compact(end) },
      ['index_code', 'con_code', 'trade_date', 'weight']);
    for (const row of batch) {
      const tradeDate = isoDate(row.trade_date);
      const identity = parseEquity(row.con_code);
      const weight = toNumberSafe(row.weight);
      if (row.index_code !== index || !tradeDate || tradeDate < start || tradeDate > end || !identity || weight === null) continue;
      rows.set(`${tradeDate}:${identity.symbol}`, { index, symbol: identity.symbol, tradeDate, weight, source: SOURCE });
    }
    if (end === options.endDate) break;
    start = addDays(end, 1);
  }
  return [...rows.values()].sort((a, b) => b.tradeDate.localeCompare(a.tradeDate) || b.weight - a.weight || a.symbol.localeCompare(b.symbol));
}

async function fetchAdjustmentFactors(api: TushareClient, symbol: string, options: DateRangeOptions): Promise<AdjustmentFactor[]> {
  const rows = await api.query('adj_factor', {
    ts_code: symbol, start_date: compact(options.startDate), end_date: compact(options.endDate),
  }, ['ts_code', 'trade_date', 'adj_factor']);
  const factors = new Map<string, AdjustmentFactor>();
  for (const row of rows) {
    const tradeDate = isoDate(row.trade_date);
    const factor = toNumberSafe(row.adj_factor);
    if (row.ts_code === symbol && tradeDate && factor !== null && factor > 0 &&
        (!options.startDate || tradeDate >= options.startDate) && (!options.endDate || tradeDate <= options.endDate)) {
      factors.set(tradeDate, { symbol, tradeDate, factor, source: SOURCE });
    }
  }
  return [...factors.values()].sort((a, b) => a.tradeDate.localeCompare(b.tradeDate));
}

async function fetchDividends(api: TushareClient, symbol: string): Promise<DividendAction[]> {
  const identity = parseEquity(symbol);
  if (!identity) return [];
  const rows = await api.query('dividend', { ts_code: symbol },
    ['ts_code', 'ann_date', 'imp_ann_date', 'ex_date', 'record_date', 'pay_date', 'div_proc', 'cash_div_tax', 'stk_div']);
  return rows.filter((row) => row.ts_code === symbol).map((row) => ({
    type: 'dividend', source: SOURCE, symbol, code: identity.code, name: '', currency: 'CNY',
    announcementDate: isoDate(row.imp_ann_date) ?? isoDate(row.ann_date),
    effectiveDate: isoDate(row.ex_date), recordDate: isoDate(row.record_date), paymentDate: isoDate(row.pay_date),
    cashPerShare: toNumberSafe(row.cash_div_tax), stockPerShare: toNumberSafe(row.stk_div), status: stringValue(row.div_proc),
  }));
}

/** Register token-backed A-share historical and reference adapters. */
export function createTushareAdapters(client: NodeHttpClient, token: string): SourceAdapter<unknown, unknown>[] {
  const api = new TushareClient(client, token);
  const daily: SourceAdapter<CnDailySnapshotOptions, CnDailySnapshot[]> = {
    id: 'tushare:batch.cnDaily', capability: 'batch.cnDaily', provider: SOURCE, priority: 10,
    providedFields: new Set(['open', 'high', 'low', 'close', 'volume', 'amount', 'turnoverRate', 'peTtm', 'pb', 'totalMarketCap', 'circulatingMarketCap']),
    supports: () => true, fetch: (options) => fetchDaily(api, options),
  };
  const securities: SourceAdapter<SecurityMasterOptions, SecurityMasterEntry[]> = {
    id: 'tushare:reference.securities', capability: 'reference.securities', provider: SOURCE, priority: 10,
    providedFields: new Set(['symbol', 'exchange', 'listDate', 'delistDate', 'status']),
    supports: () => true, fetch: (options) => fetchSecurities(api, options),
  };
  const weights: SourceAdapter<{ index: string; options: IndexWeightsOptions }, IndexWeight[]> = {
    id: 'tushare:reference.indexWeights', capability: 'reference.indexWeights', provider: SOURCE, priority: 10,
    providedFields: new Set(['symbol', 'tradeDate', 'weight']),
    supports: () => true, fetch: ({ index, options }) => fetchIndexWeights(api, index, options),
  };
  const factors: SourceAdapter<{ symbol: string; options: DateRangeOptions }, AdjustmentFactor[]> = {
    id: 'tushare:corporate.adjustmentFactors', capability: 'corporate.adjustmentFactors', provider: SOURCE, priority: 10,
    providedFields: new Set(['symbol', 'tradeDate', 'factor']),
    supports: ({ symbol }) => parseEquity(symbol) !== null, fetch: ({ symbol, options }) => fetchAdjustmentFactors(api, symbol, options),
  };
  const dividends: SourceAdapter<ActionInput, DividendAction[]> = {
    id: 'tushare:corporate.actions.dividend', capability: 'corporate.actions.dividend', provider: SOURCE, priority: 30,
    providedFields: new Set(['cashPerShare', 'stockPerShare', 'effectiveDate', 'announcementDate', 'recordDate', 'paymentDate']),
    supports: ({ symbol }) => parseEquity(symbol) !== null, fetch: ({ symbol }) => fetchDividends(api, symbol),
  };
  return [daily, securities, weights, factors, dividends] as SourceAdapter<unknown, unknown>[];
}
