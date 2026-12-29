import { eastmoney } from '../providers';
import type {
  IndustryBoard,
  IndustryBoardSpot,
  IndustryBoardConstituent,
  IndustryBoardKline,
  IndustryBoardMinuteTimeline,
  IndustryBoardMinuteKline,
  ConceptBoard,
  ConceptBoardSpot,
  ConceptBoardConstituent,
  ConceptBoardKline,
  ConceptBoardMinuteTimeline,
  ConceptBoardMinuteKline,
  StockBoard,
  StockBoardOptions,
  StockConcept,
  StockConceptOptions,
} from '../types';
import {
  asyncPool, chunkArray, getClientScopedCache, HttpError, InvalidArgumentError,
  UpstreamError, type RequestClient,
} from '../core';
import { fetchStockBoardDetails, type StockBoardDetail } from '../providers/eastmoney/stockBoard';
import { fetchThsStockConcepts } from '../providers/ths/stockConcept';
import { BaseService } from './baseService';
import { normalizeResearchStock } from './researchUtils';

const STOCK_BOARD_CACHE = { defaultTTL: 30 * 60_000, maxSize: 1000 };

function stockSymbols(codes: string[]): string[] {
  if (!Array.isArray(codes)) throw new InvalidArgumentError('codes 必须为 A 股代码数组');
  return [...new Set(codes.map((code) => normalizeResearchStock(code).symbol))];
}

/** 仅在批量过滤条件不被接受或部分股票缺失时补查。限流、取消和连接错误直接上抛。 */
async function fetchBoardGroup(client: RequestClient, symbols: string[]): Promise<StockBoardDetail[]> {
  if (symbols.length === 1) return fetchStockBoardDetails(client, symbols);
  let rows: StockBoardDetail[];
  try {
    rows = await fetchStockBoardDetails(client, symbols);
  } catch (error) {
    const rejectedFilter = error instanceof UpstreamError && error.details?.upstreamCode === 9501;
    const rejectedUrl = error instanceof HttpError && (error.status === 400 || error.status === 414);
    if (!rejectedFilter && !rejectedUrl) throw error;
    rows = [];
  }
  const returned = new Set(rows.map((item) => item.symbol));
  for (const symbol of symbols) {
    if (!returned.has(symbol)) rows.push(...await fetchStockBoardDetails(client, [symbol]));
  }
  return rows;
}

/** 行业、概念和个股板块归属。 */
export class BoardService extends BaseService {
  constructor(client: RequestClient) {
    super(client);
  }

  private async stockDetails(symbols: string[]): Promise<StockBoardDetail[]> {
    const cache = getClientScopedCache<StockBoardDetail[]>(this.client, 'eastmoney:stock-board', STOCK_BOARD_CACHE);
    const batches = chunkArray(symbols, 10).map((group) => async () => {
      const missing: string[] = [];
      let batch: Promise<StockBoardDetail[]> | undefined;
      // 逐股登记在途请求，将本轮缓存未命中的代码在下一个微任务中合并请求。
      const tasks = group.map((symbol) => cache.getOrFetch(symbol, () => {
        missing.push(symbol);
        batch ??= Promise.resolve().then(() => fetchBoardGroup(this.client, missing));
        return batch.then((rows) => rows.filter((item) => item.symbol === symbol));
      }));
      return (await Promise.all(tasks)).flat();
    });
    return (await asyncPool(batches, 2, true)).flat();
  }

  /** 按股票代码查询行业、地域、概念与其他标签，按输入代码去重并保序。 */
  async getStockBoards(codes: string[], options: StockBoardOptions = {}): Promise<StockBoard[]> {
    const type = options.type ?? 'all';
    if (!['all', 'industry', 'region', 'concept', 'other'].includes(type)) {
      throw new InvalidArgumentError('type 必须是 all、industry、region、concept 或 other');
    }
    const rows = await this.stockDetails(stockSymbols(codes));
    const known = this.conceptDirectory().get('codes');
    return rows.map(({ board }) => {
      if (board.type === 'other' && known?.has(board.boardCode)) {
        return { ...board, type: 'concept' as const };
      }
      return { ...board };
    }).filter((board) => type === 'all' || board.type === type);
  }

  /** 按股票查询概念及入选理由，默认东财精准概念，同花顺需显式指定。 */
  async getStockConcepts(codes: string[], options: StockConceptOptions = {}): Promise<StockConcept[]> {
    const source = options.conceptSource ?? 'eastmoney';
    const symbols = stockSymbols(codes);
    if (source === 'ths') {
      const cache = getClientScopedCache<StockConcept[]>(this.client, 'ths:stock-concept', STOCK_BOARD_CACHE);
      const tasks = symbols.map((symbol) => () =>
        cache.getOrFetch(symbol, () => fetchThsStockConcepts(this.client, symbol.slice(0, 6)))
      );
      return (await asyncPool(tasks, 2, true)).flat().map((row) => ({ ...row }));
    }
    if (source !== 'eastmoney') throw new InvalidArgumentError('conceptSource 必须是 eastmoney 或 ths');
    const rows = await this.stockDetails(symbols);
    return rows.filter(({ board }) => board.isPrecise === true).map(({ board, reason }) => ({
      code: board.code,
      conceptCode: board.boardCode,
      name: board.boardName,
      reason,
      rank: board.rank,
      isPrecise: true,
      source: 'eastmoney',
    }));
  }

  private conceptDirectory() {
    return getClientScopedCache<Set<string>>(this.client, 'eastmoney:concept-directory', {
      defaultTTL: STOCK_BOARD_CACHE.defaultTTL, maxSize: 1,
    });
  }

  getIndustryList(): Promise<IndustryBoard[]> {
    return eastmoney.getIndustryList(this.client);
  }

  getIndustrySpot(symbol: string): Promise<IndustryBoardSpot[]> {
    return eastmoney.getIndustrySpot(this.client, symbol);
  }

  getIndustryConstituents(symbol: string): Promise<IndustryBoardConstituent[]> {
    return eastmoney.getIndustryConstituents(this.client, symbol);
  }

  getIndustryKline(
    symbol: string,
    options?: eastmoney.IndustryBoardKlineOptions
  ): Promise<IndustryBoardKline[]> {
    return eastmoney.getIndustryKline(this.client, symbol, options);
  }

  getIndustryMinuteKline(
    symbol: string,
    options?: eastmoney.IndustryBoardMinuteKlineOptions
  ): Promise<IndustryBoardMinuteTimeline[] | IndustryBoardMinuteKline[]> {
    return eastmoney.getIndustryMinuteKline(this.client, symbol, options);
  }

  async getConceptList(): Promise<ConceptBoard[]> {
    // 只复用用户已经查到的目录，不为分类额外请求全量概念列表。
    const cache = this.conceptDirectory();
    const boards = await eastmoney.getConceptList(this.client);
    if (boards.length) cache.set('codes', new Set(boards.map((board) => board.code)));
    return boards;
  }

  getConceptSpot(symbol: string): Promise<ConceptBoardSpot[]> {
    return eastmoney.getConceptSpot(this.client, symbol);
  }

  getConceptConstituents(symbol: string): Promise<ConceptBoardConstituent[]> {
    return eastmoney.getConceptConstituents(this.client, symbol);
  }

  getConceptKline(
    symbol: string,
    options?: eastmoney.ConceptBoardKlineOptions
  ): Promise<ConceptBoardKline[]> {
    return eastmoney.getConceptKline(this.client, symbol, options);
  }

  getConceptMinuteKline(
    symbol: string,
    options?: eastmoney.ConceptBoardMinuteKlineOptions
  ): Promise<ConceptBoardMinuteTimeline[] | ConceptBoardMinuteKline[]> {
    return eastmoney.getConceptMinuteKline(this.client, symbol, options);
  }
}
