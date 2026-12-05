import { formatInTz, MARKET_TZ, parseMarketTime, todayInTz, UpstreamError } from '@stock-sdk/core/core';
import type { SourceAdapter } from '@stock-sdk/core/router';
import { normalizeSymbol } from '@stock-sdk/core/symbols';
import type { SplitAction, UsBarsOptions, UsMarketBar } from '../dataTypes';
import { isoDate } from '../dateRange';
import type { NodeHttpClient } from '../transport/nodeHttpClient';
import type { ActionInput } from './corporateActions';

const BASE = 'https://data.alpaca.markets';

/** Opt-in Alpaca market data credentials. */
export interface AlpacaOptions {
  keyId: string;
  secretKey: string;
}

interface AlpacaPage {
  next_page_token?: string | null;
}

interface AlpacaBar {
  t: string;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

interface AlpacaSplit {
  id: string;
  symbol: string;
  ex_date: string;
  old_rate: number;
  new_rate: number;
}

async function* alpacaPages<T extends AlpacaPage>(client: NodeHttpClient, credentials: AlpacaOptions, path: string, params: URLSearchParams): AsyncGenerator<T> {
  const tokens = new Set<string>();
  for (;;) {
    const data = await client.get<T>(`${BASE}${path}?${params}`, {
      provider: 'alpaca', responseType: 'json', hostFallback: false, redirect: 'error',
      headers: { 'APCA-API-KEY-ID': credentials.keyId, 'APCA-API-SECRET-KEY': credentials.secretKey },
    });
    if (!data || typeof data !== 'object') throw new UpstreamError('Invalid Alpaca page', 'alpaca');
    yield data;
    if (!data.next_page_token) return;
    if (tokens.has(data.next_page_token)) throw new UpstreamError('Alpaca pagination token repeated', 'alpaca');
    tokens.add(data.next_page_token);
    params.set('page_token', data.next_page_token);
  }
}

async function fetchBars(client: NodeHttpClient, credentials: AlpacaOptions, symbol: string, options: UsBarsOptions): Promise<UsMarketBar[]> {
  const { startDate, endDate, feed = 'sip', adjustment = 'raw' } = options;
  const start = new Date(parseMarketTime(startDate, MARKET_TZ.US)).toISOString();
  const end = new Date(parseMarketTime(`${endDate} 23:59:59`, MARKET_TZ.US) + 999).toISOString();
  const params = new URLSearchParams({ symbols: symbol, timeframe: '1Day', start, end, feed, adjustment, limit: '10000' });
  const result = new Map<string, UsMarketBar>();
  for await (const page of alpacaPages<AlpacaPage & { bars?: Record<string, AlpacaBar[]> | null }>(client, credentials, '/v2/stocks/bars', params)) {
    const bars = page.bars?.[symbol];
    if (bars !== undefined && !Array.isArray(bars)) throw new UpstreamError('Invalid Alpaca bar array', 'alpaca');
    for (const bar of bars ?? []) {
      const timestamp = Date.parse(bar.t);
      const date = formatInTz(timestamp, MARKET_TZ.US).slice(0, 10);
      if (!date || ![bar.o, bar.h, bar.l, bar.c, bar.v].every(Number.isFinite)) throw new UpstreamError('Invalid Alpaca OHLCV record', 'alpaca');
      if (date < startDate || date > endDate) continue;
      result.set(date, { code: symbol, date, timestamp, open: bar.o, high: bar.h, low: bar.l, close: bar.c, volume: bar.v,
        feed, adjustment, currency: 'USD', source: 'alpaca' });
    }
  }
  return [...result.values()].sort((a, b) => a.date.localeCompare(b.date));
}

async function fetchSplits(client: NodeHttpClient, credentials: AlpacaOptions, symbol: string): Promise<SplitAction[]> {
  const params = new URLSearchParams({ symbols: symbol, types: 'forward_split,reverse_split', limit: '1000',
    start: '1900-01-01', end: todayInTz(MARKET_TZ.US) });
  const result = new Map<string, SplitAction>();
  type SplitPage = AlpacaPage & { corporate_actions?: { forward_splits?: AlpacaSplit[]; reverse_splits?: AlpacaSplit[] } };
  // The API uses process dates. The service filters the resulting events by ex-date.
  for await (const page of alpacaPages<SplitPage>(client, credentials, '/v1/corporate-actions', params)) {
    if (!page.corporate_actions || typeof page.corporate_actions !== 'object') throw new UpstreamError('Invalid Alpaca corporate actions response', 'alpaca');
    const { forward_splits = [], reverse_splits = [] } = page.corporate_actions;
    for (const event of [...forward_splits, ...reverse_splits]) {
      const effectiveDate = isoDate(event.ex_date);
      const ratio = event.new_rate / event.old_rate;
      if (event.symbol !== symbol || !effectiveDate || !Number.isFinite(ratio) || ratio <= 0) continue;
      result.set(event.id, { type: 'split', symbol, code: symbol, name: '', source: 'alpaca', announcementDate: null, effectiveDate, ratio });
    }
  }
  return [...result.values()];
}

/** Alpaca OHLCV and US forward and reverse splits. */
export function createAlpacaAdapters(client: NodeHttpClient, options: AlpacaOptions): SourceAdapter<unknown, unknown>[] {
  const bars: SourceAdapter<{ symbol: string; options: UsBarsOptions }, UsMarketBar[]> = {
    id: 'alpaca:kline.usBars', capability: 'kline.usBars', provider: 'alpaca', priority: 10,
    providedFields: new Set(['date', 'open', 'high', 'low', 'close', 'volume', 'feed', 'adjustment']), supports: () => true,
    fetch: (input) => fetchBars(client, options, input.symbol, input.options),
  };
  const splits: SourceAdapter<ActionInput, SplitAction[]> = {
    id: 'alpaca:corporate.actions.split', capability: 'corporate.actions.split', provider: 'alpaca', priority: 10,
    providedFields: new Set(['effectiveDate', 'ratio']), supports: ({ symbol }) => normalizeSymbol(symbol).market === 'US',
    fetch: ({ symbol }) => fetchSplits(client, options, symbol),
  };
  return [bars, splits] as SourceAdapter<unknown, unknown>[];
}
