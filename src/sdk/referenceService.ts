import { getClientScopedCache, InvalidArgumentError, MARKET_TZ } from '../core';
import { parseReportDate } from '../providers/eastmoney/f10';
import { fetchListingDates } from '../providers/eastmoney/listingDates';
import { fetchShareCapital } from '../providers/eastmoney/shareCapital';
import { toIsoDate } from '../providers/eastmoney/utils';
import { getAShareCodeList } from '../providers/tencent/batch';
import type {
  ListingDatesOptions, ShareCapitalOptions, ShareCapitalRecord, StockListingDate,
} from '../types/reference';
import { BaseService } from './baseService';
import { assertPagination, normalizeResearchStock, pageItems } from './researchUtils';

function dateBound(value: string | undefined, field: string): string | undefined {
  if (value === undefined) return undefined;
  const date = typeof value === 'string' && /^(?:\d{4}-\d{2}-\d{2}|\d{8})$/.test(value)
    ? parseReportDate(toIsoDate(value)) : null;
  if (!date) throw new InvalidArgumentError(`${field} 必须是有效日期（YYYY-MM-DD 或 YYYYMMDD）`);
  return date;
}

function listingKey(stock: Pick<StockListingDate, 'code' | 'exchange'>): string {
  return `${stock.exchange}:${stock.code}`;
}

/** 沪深北 A 股股本历史和上市日期。 */
export class ReferenceService extends BaseService {
  /** 按变动日筛选、排序后分页，避免只从上游首页筛选造成历史缺失。 */
  async getShareCapital(
    symbol: string,
    options: ShareCapitalOptions = {}
  ): Promise<ShareCapitalRecord[]> {
    const stock = normalizeResearchStock(symbol);
    assertPagination(options);
    const start = dateBound(options.startDate, 'startDate');
    const end = dateBound(options.endDate, 'endDate');
    if (start && end && start > end) throw new InvalidArgumentError('startDate 不能晚于 endDate');
    if (options.order !== undefined && options.order !== 'asc' && options.order !== 'desc') {
      throw new InvalidArgumentError('order 仅支持 asc 或 desc');
    }
    const cache = getClientScopedCache<ShareCapitalRecord[]>(this.client, 'eastmoney:share-capital', {
      defaultTTL: 6 * 3_600_000, maxSize: 256,
    });
    const history = await cache.getOrFetch(stock.symbol, () => fetchShareCapital(this.client, stock.symbol));
    const rows = history.filter(({ date }) => (!start || date >= start) && (!end || date <= end));
    if (options.order === 'asc') rows.reverse();
    return pageItems(rows, options, 200).map((row) => ({ ...row }));
  }

  /** 以当前 A 股名录为准，东财未覆盖的代码也保留一行；单股命中时无需下载全市场名录。 */
  async getListingDates(options: ListingDatesOptions = {}): Promise<StockListingDate[]> {
    assertPagination(options);
    const target = options.symbol === undefined ? undefined : normalizeResearchStock(options.symbol);
    const cache = getClientScopedCache<Map<string, StockListingDate>>(this.client, 'eastmoney:listing-dates', {
      defaultTTL: 24 * 3_600_000, maxSize: 1024,
    });
    const lookup = () => cache.getOrFetch(target?.symbol ?? 'all', async () => {
      const rows = await fetchListingDates(this.client, target?.code);
      return new Map(rows.map((row) => [listingKey(row), row]));
    });

    if (target) {
      // 个别东财记录与当前交易所冲突（如 600862），两种查询均不按裸代码强行关联。
      const row = (cache.get('all') ?? await lookup()).get(listingKey(target));
      if (row) return pageItems([{ ...row }], options, 100);
    }

    // IPO 表含历史标的、B 股及未上市新股，不可直接作为当前 A 股全集。
    const [codes, listings] = await Promise.all([
      getAShareCodeList(this.client),
      target ? undefined : lookup(),
    ]);
    const selected = target ? codes.filter((code) => normalizeResearchStock(code).symbol === target.symbol) : codes;
    return pageItems(selected, options, 100).map((input) => {
      const { code, exchange } = normalizeResearchStock(input);
      const row = listings?.get(listingKey({ code, exchange }));
      return row ? { ...row } : {
        code, exchange, name: null, listDate: null, timestamp: null, tz: MARKET_TZ.CN, source: null,
      };
    });
  }
}
