import { InvalidArgumentError } from '@stock-sdk/core/core';
import type { RouteOptions, SourceRouter } from '@stock-sdk/core/router';
import { normalizeSymbol } from '@stock-sdk/core/symbols';
import type {
  AdjustmentFactor, CnDailySnapshot, CnDailySnapshotOptions, CnEquityExchange, CorporateAction, CorporateActionsOptions,
  DateRangeOptions, FxRate, FxRatesOptions, IndexWeight, IndexWeightsOptions, MacroObservation, MacroSeriesOptions,
  SecurityMasterEntry, SecurityMasterOptions, UsBarsOptions, UsMarketBar,
} from '../dataTypes';
import { requireDate, resolveDateRange } from '../dateRange';

const EXCHANGE_SUFFIX = { SSE: 'SH', SZSE: 'SZ', BSE: 'BJ' } as const;
const ACTION_TYPES = ['dividend', 'repurchase', 'rights', 'shareChange', 'split'] as const;

function validateExchange(exchange: CnEquityExchange | undefined): void {
  if (exchange !== undefined && !Object.hasOwn(EXCHANGE_SUFFIX, exchange)) throw new InvalidArgumentError('exchange must be SSE, SZSE or BSE');
}

function equitySymbol(input: string, cnOnly = false): string {
  const symbol = normalizeSymbol(input);
  if (symbol.assetType !== 'stock' || (cnOnly && symbol.market !== 'CN')) {
    throw new InvalidArgumentError('The method requires an equity symbol in a supported market');
  }
  if (symbol.market === 'CN' && Object.hasOwn(EXCHANGE_SUFFIX, symbol.exchange) && /^\d{6}$/.test(symbol.code)) {
    return `${symbol.code}.${EXCHANGE_SUFFIX[symbol.exchange as CnEquityExchange]}`;
  }
  if (symbol.market === 'HK' || symbol.market === 'US') return symbol.code;
  throw new InvalidArgumentError('The method requires an equity symbol in a supported market');
}

function actionDate(action: CorporateAction): string | null {
  return action.type === 'repurchase'
    ? action.announcementDate ?? action.effectiveDate
    : action.effectiveDate ?? action.announcementDate;
}

function requiredRange(options: Required<DateRangeOptions>): Required<DateRangeOptions> {
  const startDate = requireDate(options.startDate, 'startDate');
  const endDate = requireDate(options.endDate, 'endDate');
  if (startDate > endDate) throw new InvalidArgumentError('startDate must be on or before endDate');
  return { startDate, endDate };
}

/** Historical closes, reference data, company actions and macro series. */
export class NodeDataService {
  constructor(private readonly router: SourceRouter) {}

  async cnDaily(options: CnDailySnapshotOptions, route?: RouteOptions): Promise<CnDailySnapshot[]> {
    const tradeDate = requireDate(options.tradeDate, 'tradeDate');
    validateExchange(options.exchange);
    return this.router.execute('batch.cnDaily', { ...options, tradeDate }, route);
  }

  async securities(options: SecurityMasterOptions = {}, route?: RouteOptions): Promise<SecurityMasterEntry[]> {
    validateExchange(options.exchange);
    if (options.status !== undefined && !['listed', 'delisted', 'suspended'].includes(options.status)) {
      throw new InvalidArgumentError('status must be listed, delisted or suspended');
    }
    const activeOn = options.activeOn === undefined ? undefined : requireDate(options.activeOn, 'activeOn');
    return this.router.execute('reference.securities', { ...options, activeOn }, route);
  }

  async indexWeights(index: string, options: IndexWeightsOptions, route?: RouteOptions): Promise<IndexWeight[]> {
    const code = index.trim().toUpperCase();
    if (!/^\d{6}(?:\.(?:SH|SZ|CSI))?$/.test(code)) {
      throw new InvalidArgumentError('index must be an exchange-qualified index code such as 000300.SH');
    }
    const normalized = code.includes('.') ? code : `${code}.${code.startsWith('399') ? 'SZ' : 'SH'}`;
    return this.router.execute('reference.indexWeights', { index: normalized, options: requiredRange(options) }, route);
  }

  async adjustmentFactors(symbol: string, options: DateRangeOptions = {}, route?: RouteOptions): Promise<AdjustmentFactor[]> {
    return this.router.execute('corporate.adjustmentFactors', { symbol: equitySymbol(symbol, true), options: resolveDateRange(options) }, route);
  }

  async actions(symbol: string, options: CorporateActionsOptions, route?: RouteOptions): Promise<CorporateAction[]> {
    if (!ACTION_TYPES.includes(options.type)) throw new InvalidArgumentError('type must be dividend, repurchase, rights, shareChange or split');
    const range = resolveDateRange(options);
    const canonical = equitySymbol(symbol);
    const rows = await this.router.execute<{ symbol: string; options: CorporateActionsOptions }, CorporateAction[]>(
      `corporate.actions.${options.type}`, { symbol: canonical, options: range }, route
    );
    return rows.filter((row) => {
      const date = actionDate(row);
      return (!range.startDate || (date !== null && date >= range.startDate)) &&
        (!range.endDate || (date !== null && date <= range.endDate));
    }).sort((a, b) => (actionDate(b) ?? '').localeCompare(actionDate(a) ?? ''));
  }

  async fx(options: FxRatesOptions, route?: RouteOptions): Promise<FxRate[]> {
    const base = options.base.trim().toUpperCase();
    const quote = options.quote.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(base) || !/^[A-Z]{3}$/.test(quote) || base === quote) {
      throw new InvalidArgumentError('base and quote must be different three-letter currency codes');
    }
    return this.router.execute('macro.fx', { base, quote, ...requiredRange(options) }, route);
  }

  async series(series: string, options: MacroSeriesOptions = {}, route?: RouteOptions): Promise<MacroObservation[]> {
    const code = series.trim().toUpperCase();
    if (!/^[A-Z0-9_]{1,64}$/.test(code)) throw new InvalidArgumentError('Invalid FRED series identifier');
    const asOf = options.asOf === undefined ? undefined : requireDate(options.asOf, 'asOf');
    return this.router.execute('macro.series', { series: code, options: { ...resolveDateRange(options), asOf } }, route);
  }

  async usBars(symbol: string, options: UsBarsOptions, route?: RouteOptions): Promise<UsMarketBar[]> {
    const code = normalizeSymbol(symbol, { market: 'US' });
    if (code.assetType !== 'stock' || !/^[A-Z][A-Z0-9]*(?:[.-][A-Z0-9]+)?$/.test(code.code)) {
      throw new InvalidArgumentError('kline.usBars requires a US equity symbol');
    }
    const { feed = 'sip', adjustment = 'raw' } = options;
    if (!['iex', 'sip'].includes(feed) || !['raw', 'split', 'dividend', 'all'].includes(adjustment)) {
      throw new InvalidArgumentError('Invalid US bar feed or adjustment');
    }
    return this.router.execute('kline.usBars', { symbol: code.code, options: { ...requiredRange(options), feed, adjustment } }, route);
  }
}
