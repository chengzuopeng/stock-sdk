import { getClientScopedCache, getSdkErrorCode, InvalidArgumentError } from '../core';
import { fetchPopularity, type PopularityRank } from '../providers/eastmoney/popularity';
import { getFullQuotes } from '../providers/tencent/quote';
import { fetchHotBoards } from '../providers/ths/hotBoards';
import { fetchHotStocks } from '../providers/ths/hotStocks';
import type { FullQuote } from '../types/quotes';
import type {
  HotBoardItem, HotBoardOptions, HotStockItem, HotStockOptions, PopularityItem, PopularityOptions,
} from '../types/sentiment';
import { BaseService } from './baseService';
import { assertPagination, pageItems } from './researchUtils';

const RANKING_CACHE = { defaultTTL: 30_000, maxSize: 2 };
const TENCENT_PREFIX: Readonly<Record<string, string>> = { '1': 'sh', '51': 'sz', '62': 'bj' };

/** 东财人气榜、同花顺热股榜和板块榜，各自保留原始排名及数据口径。 */
export class SentimentService extends BaseService {
  private readonly pendingQuotes = new Map<string, Promise<FullQuote[]>>();

  /** 仅合并同一批次的在途报价，不缓存报价或降级结果。 */
  private async pageQuotes(symbols: string[]): Promise<FullQuote[]> {
    const key = symbols.join(',');
    const existing = this.pendingQuotes.get(key);
    if (existing) return existing;
    const job = getFullQuotes(this.client, symbols).catch((error: unknown) => {
      if (getSdkErrorCode(error) === 'ABORTED') throw error;
      return [];
    });
    this.pendingQuotes.set(key, job);
    try {
      return await job;
    } finally {
      this.pendingQuotes.delete(key);
    }
  }

  /** 东方财富人气榜前 100 名。先分页再批量补价，报价缺失时保留原始排名。 */
  async getPopularity(options: PopularityOptions = {}): Promise<PopularityItem[]> {
    assertPagination(options);
    const { includeQuotes = true } = options;
    if (typeof includeQuotes !== 'boolean') throw new InvalidArgumentError('includeQuotes 必须为布尔值');
    const cache = getClientScopedCache<PopularityRank[]>(this.client, 'eastmoney:popularity', RANKING_CACHE);
    const ranks = await cache.getOrFetch('all', () => fetchPopularity(this.client));
    const page = pageItems(ranks, options, 100);
    const quotes = includeQuotes && page.length
      ? await this.pageQuotes(page.map((row) => row.symbol)) : [];
    const bySymbol = new Map<string, FullQuote>();
    for (const quote of quotes) {
      const prefix = TENCENT_PREFIX[quote.marketId];
      if (prefix) bySymbol.set(prefix + quote.code, quote);
    }
    return page.map(({ symbol, rank }) => {
      const quote = bySymbol.get(symbol);
      const hasPrice = quote && Number.isFinite(quote.price) && quote.price > 0;
      return {
        rank,
        code: symbol.slice(2),
        name: quote?.name || null,
        rankChange: null,
        price: hasPrice ? quote.price : null,
        change: hasPrice && Number.isFinite(quote.change) ? quote.change : null,
        changePercent: hasPrice && Number.isFinite(quote.changePercent) ? quote.changePercent : null,
        source: 'eastmoney',
        quoteSource: quote?.source ?? null,
      };
    });
  }

  /** 同花顺 A 股小时热股榜前 100 名，默认省略分析原文。 */
  async getHotStocks(options: HotStockOptions = {}): Promise<HotStockItem[]> {
    assertPagination(options);
    const { includeAnalysis = false } = options;
    if (typeof includeAnalysis !== 'boolean') throw new InvalidArgumentError('includeAnalysis 必须为布尔值');
    const cache = getClientScopedCache<HotStockItem[]>(this.client, 'ths:hot-stocks', RANKING_CACHE);
    const rows = await cache.getOrFetch('hour', () => fetchHotStocks(this.client));
    return pageItems(rows, options, 100).map((item) => ({
      ...item,
      conceptTags: [...item.conceptTags],
      analysis: includeAnalysis ? item.analysis : null,
    }));
  }

  /** 同花顺热门板块前 20 名，可选概念或行业。 */
  async getHotBoards(options: HotBoardOptions = {}): Promise<HotBoardItem[]> {
    assertPagination(options);
    const { type = 'concept' } = options;
    if (type !== 'concept' && type !== 'industry') {
      throw new InvalidArgumentError('type 仅支持 concept 或 industry');
    }
    const cache = getClientScopedCache<HotBoardItem[]>(this.client, 'ths:hot-boards', RANKING_CACHE);
    const rows = await cache.getOrFetch(type, () => fetchHotBoards(this.client, type));
    return pageItems(rows, options, 20).map((item) => ({ ...item }));
  }
}
