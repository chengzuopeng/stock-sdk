import { getClientScopedCache, UpstreamEmptyError } from '@stock-sdk/core/core';
import type { NodeHttpClient } from '../transport/nodeHttpClient';

const SEC_TICKERS_URL = 'https://www.sec.gov/files/company_tickers.json';

interface SecTickerEntry {
  cik_str?: number;
  ticker?: string;
  title?: string;
}

/** Resolve a ticker to its EDGAR company identifier using the cached SEC list. */
export async function resolveSecCompany(
  client: NodeHttpClient,
  ticker: string,
  signal?: AbortSignal
): Promise<{ cik10: string; cikNum: string; title: string }> {
  const cache = getClientScopedCache<Map<string, { cik10: string; cikNum: string; title: string }>>(
    client,
    'sec:company-tickers',
    { defaultTTL: 24 * 3_600_000, maxSize: 2 }
  );
  const map = await cache.getOrFetch('all', async () => {
    const json = await client.get<Record<string, SecTickerEntry>>(SEC_TICKERS_URL, {
      responseType: 'json',
      provider: 'sec',
      hostFallback: false,
      headers: {
        'User-Agent': client.secUserAgent,
        Accept: 'application/json',
      },
    });
    const next = new Map<string, { cik10: string; cikNum: string; title: string }>();
    for (const item of Object.values(json ?? {})) {
      if (!item?.ticker || item.cik_str == null) continue;
      const cikNum = String(item.cik_str);
      next.set(item.ticker.toUpperCase(), {
        cik10: cikNum.padStart(10, '0'),
        cikNum,
        title: item.title ?? item.ticker,
      });
    }
    if (next.size === 0) {
      throw new UpstreamEmptyError('SEC company_tickers.json returned empty', 'sec', SEC_TICKERS_URL);
    }
    return next;
  }, undefined, signal);

  const key = ticker.toUpperCase();
  const hit = map.get(key) ?? map.get(key.replace(/\./g, '-'));
  if (!hit) {
    throw new UpstreamEmptyError(`SEC CIK not found for US ticker ${ticker}`, 'sec', SEC_TICKERS_URL);
  }
  return hit;
}
