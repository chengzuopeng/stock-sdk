import { describe, expect, it } from 'vitest';
import StockSDK from '../../../../src/index';

describe('sentiment.popularity 真实人气榜与腾讯补价', () => {
  it('保留原始排名，下一页与同一份缓存排名一致', async () => {
    const sdk = new StockSDK({ timeout: 10_000, retry: { maxRetries: 0 } });
    const ranks = await sdk.sentiment.popularity({ includeQuotes: false });
    expect(ranks.length).toBeGreaterThan(10);
    expect(ranks.length).toBeLessThanOrEqual(100);
    expect(new Set(ranks.map((row) => row.code)).size).toBe(ranks.length);
    expect(ranks.every((row) => row.source === 'eastmoney' && row.price === null)).toBe(true);
    const page = await sdk.sentiment.popularity({ page: 2, pageSize: 5 });
    expect(page.map((row) => row.code)).toEqual(ranks.slice(5, 10).map((row) => row.code));
    expect(page.map((row) => row.rank)).toEqual(ranks.slice(5, 10).map((row) => row.rank));
    expect(page.some((row) => row.quoteSource === 'tencent' && row.name && row.price !== null)).toBe(true);
  }, 30_000);
});
