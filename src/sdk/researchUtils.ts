import { assertPositiveInteger, InvalidArgumentError } from '../core';
import { normalizeSymbol } from '../symbols';
import type { PageQuery } from '../providers/eastmoney/utils';

interface StockIdentity {
  code: string;
  exchange: 'SSE' | 'SZSE' | 'BSE';
  symbol: string;
}

/** 将 A 股输入转换为东财 F10 使用的带交易所后缀代码。拒绝指数、基金和冲突的交易所。 */
export function normalizeResearchStock(input: string): StockIdentity {
  if (typeof input !== 'string' || !input.trim()) {
    throw new InvalidArgumentError('A 股代码不能为空');
  }
  const { code, exchange, market, assetType } = normalizeSymbol(input);
  if (market === 'CN' && assetType === 'stock' && /^\d{6}$/.test(code)) {
    if (exchange === 'SSE' && /^6/.test(code)) return { code, exchange: 'SSE', symbol: code + '.SH' };
    if (exchange === 'SZSE' && /^(00|30)/.test(code)) return { code, exchange: 'SZSE', symbol: code + '.SZ' };
    if (exchange === 'BSE' && /^(92|4|8)/.test(code)) return { code, exchange: 'BSE', symbol: code + '.BJ' };
  }
  throw new InvalidArgumentError('仅支持沪深北 A 股代码', { input });
}

/** 在请求前验证分页参数。 */
export function assertPagination({ page, pageSize }: PageQuery): void {
  if (page !== undefined) assertPositiveInteger(page, 'page');
  if (pageSize !== undefined) assertPositiveInteger(pageSize, 'pageSize');
}

/** 无分页参数时返回全部，显式页码从 1 起。 */
export function pageItems<T>(items: readonly T[], { page, pageSize }: PageQuery, defaultSize: number): T[] {
  if (page === undefined && pageSize === undefined) return items.slice();
  const size = pageSize ?? defaultSize;
  const start = ((page ?? 1) - 1) * size;
  return items.slice(start, start + size);
}
