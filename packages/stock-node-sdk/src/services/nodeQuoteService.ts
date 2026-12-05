import {
  assertPositiveInteger, asyncPool, chunkArray, DEFAULT_BATCH_SIZE, DEFAULT_CONCURRENCY, getSdkErrorCode, MAX_BATCH_SIZE,
} from '@stock-sdk/core/core';
import type { GetAllAShareQuotesOptions } from '@stock-sdk/core/providers/tencent/batch';
import type { ProviderId, RouteOptions, SourceRouter } from '@stock-sdk/core/router';
import { normalizeSymbol, type NormalizedSymbol } from '@stock-sdk/core/symbols';
import type { QuoteBatchInput } from '../adapters/quotes';
import type { FullQuote, HKQuote, SimpleQuote, USQuote } from '../quoteTypes';

type QuoteMarket = 'CN' | 'HK' | 'US';
type QuoteRow = FullQuote | HKQuote | USQuote | SimpleQuote;
const CN_EXCHANGES: Readonly<Record<string, string>> = { '1': 'SSE', '51': 'SZSE', '62': 'BSE' };

function symbolKey(symbol: NormalizedSymbol): string {
  return symbol.market === 'CN' ? `${symbol.exchange}:${symbol.code}` : symbol.code;
}

function requestedSymbols(codes: string[], market: QuoteMarket): Map<string, string> {
  const requested = new Map<string, string>();
  for (const code of codes) {
    let key: string;
    try {
      key = symbolKey(normalizeSymbol(code, { market }));
    } catch {
      key = `invalid:${code}`;
    }
    if (!requested.has(key)) requested.set(key, code);
  }
  return requested;
}

function isValidQuoteRow(row: QuoteRow): boolean {
  if (!Number.isFinite(row.price)) return false;
  if (row.price > 0) return true;
  if (row.price !== 0) return false;
  const name = typeof row.name === 'string' ? row.name.trim() : '';
  return (
    'prevClose' in row &&
    Number.isFinite(row.prevClose) &&
    row.prevClose > 0 &&
    name.length > 0 &&
    name !== '-'
  );
}

function quoteKey(row: QuoteRow, market: QuoteMarket): string | undefined {
  if (!row || (row.market && row.market !== market) || !isValidQuoteRow(row)) return;
  try {
    const symbol = normalizeSymbol(row.code, { market });
    return market === 'CN' ? `${CN_EXCHANGES[row.marketId] ?? symbol.exchange}:${symbol.code}` : symbolKey(symbol);
  } catch {
    return undefined;
  }
}

/** Routes requested quotes while preserving the first valid row for each symbol. */
export class NodeQuoteService {
  constructor(private readonly router: SourceRouter) {}

  cn(codes: string[], route?: RouteOptions): Promise<FullQuote[]> {
    return this.fetch('quotes.cn', 'CN', codes, route);
  }

  cnSimple(codes: string[], route?: RouteOptions): Promise<SimpleQuote[]> {
    return this.fetch('quotes.cnSimple', 'CN', codes, route);
  }

  hk(codes: string[], route?: RouteOptions): Promise<HKQuote[]> {
    return this.fetch('quotes.hk', 'HK', codes, route);
  }

  us(codes: string[], route?: RouteOptions): Promise<USQuote[]> {
    return this.fetch('quotes.us', 'US', codes, route);
  }

  async byCodes(codes: string[], options: GetAllAShareQuotesOptions = {}, route?: RouteOptions): Promise<FullQuote[]> {
    const { batchSize = DEFAULT_BATCH_SIZE, concurrency = DEFAULT_CONCURRENCY, onProgress } = options;
    assertPositiveInteger(batchSize, 'batchSize');
    assertPositiveInteger(concurrency, 'concurrency');
    const uniqueCodes = [...requestedSymbols(codes, 'CN').values()];
    const chunks = chunkArray(uniqueCodes, Math.min(batchSize, MAX_BATCH_SIZE));
    let completed = 0;
    const results = await asyncPool(chunks.map((chunk) => async () => {
      const quotes = await this.cn(chunk, route).catch((error: unknown) => {
        if (getSdkErrorCode(error) === 'UPSTREAM_EMPTY') return [];
        throw error;
      });
      onProgress?.(++completed, chunks.length);
      return quotes;
    }), concurrency, true);
    return results.flat();
  }

  private fetch<Q extends QuoteRow>(capability: string, market: QuoteMarket, codes: string[], route?: RouteOptions): Promise<Q[]> {
    if (codes.length === 0) return Promise.resolve([]);
    const requested = requestedSymbols(codes, market);
    const pending = new Map(requested);
    const answered = new Map<string, { row: Q; provider: ProviderId }>();
    return this.router.execute<QuoteBatchInput, Q[]>(capability, { codes }, route, undefined, {
      get size() { return answered.size; },
      pendingInput: () => ({ codes: [...pending.values()] }),
      collect: (rows, provider) => {
        for (const row of rows) {
          const key = quoteKey(row, market);
          if (key === undefined || !pending.delete(key)) continue;
          answered.set(key, { row, provider });
        }
        return pending.size === 0;
      },
      result: () => [...requested.keys()].flatMap((key) => {
        const hit = answered.get(key);
        return hit ? [hit.row] : [];
      }),
      coverage: () => ({
        quotes: Array.from(requested).flatMap(([key, symbol]) => {
          const hit = answered.get(key);
          if (!hit) return [];
          const timestamp = 'timestamp' in hit.row ? hit.row.timestamp : null;
          return [{ symbol, provider: hit.provider, timestamp }];
        }),
        missingSymbols: [...pending.values()],
      }),
    });
  }
}
