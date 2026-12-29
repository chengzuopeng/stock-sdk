import { getClientScopedCache, InvalidArgumentError, MARKET_TZ } from '../core';
import { parseReportDate } from '../providers/eastmoney/f10';
import { fetchShareCapital } from '../providers/eastmoney/shareCapital';
import { toIsoDate } from '../providers/eastmoney/utils';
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
}
