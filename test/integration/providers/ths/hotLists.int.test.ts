import { describe, expect, it } from 'vitest';
import StockSDK from '../../../../src/index';

describe('同花顺热榜真实接口', () => {
  const sdk = new StockSDK({ timeout: 10_000, retry: { maxRetries: 0 } });

  it('A 股小时榜提供热度、代码和可选分析', async () => {
    const rows = await sdk.sentiment.hotStocks({ includeAnalysis: true });
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThanOrEqual(100);
    expect(rows.every((row) => row.source === 'ths' && /^\d{6}$/.test(row.code))).toBe(true);
    expect(rows.some((row) => Number.isFinite(row.hotValue))).toBe(true);
    expect(rows.every((row) => Array.isArray(row.conceptTags))).toBe(true);
    const brief = await sdk.sentiment.hotStocks({ pageSize: 1 });
    expect(brief[0]).toEqual({ ...rows[0], analysis: null });
  });

  it.each(['concept', 'industry'] as const)('%s 榜提供独立的排名和板块标识', async (type) => {
    const rows = await sdk.sentiment.hotBoards({ type });
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThanOrEqual(20);
    expect(rows.every((row) => row.source === 'ths' && row.type === type)).toBe(true);
    expect(new Set(rows.map((row) => row.boardCode)).size).toBe(rows.length);
    expect(rows.every((row, i) => i === 0 || rows[i - 1].rank < row.rank)).toBe(true);
    expect(rows.some((row) => Number.isFinite(row.hotValue))).toBe(true);
  });
});
