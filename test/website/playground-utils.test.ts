import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  contractYYMM,
  monthISO,
} from '../../website/.vitepress/theme/components/playground/utils';
import { buildArgs } from '../../website/.vitepress/theme/components/playground/runner';
import { buildCode } from '../../website/.vitepress/theme/components/playground/codegen';
import { methodsById } from '../../website/.vitepress/theme/components/playground/derive';
import { DEFAULT_VALUES } from '../../website/.vitepress/theme/components/playground/overrides';

describe('个股研究和市场情绪演示', () => {
  it.each([
    ['board.byStock', [['600519', '000001']]],
    ['board.concept.byStock', [['300750'], { conceptSource: 'eastmoney' }]],
    ['reference.shareCapital', ['000333', { pageSize: 20 }]],
    ['reference.listingDates', [{ symbol: '600519' }]],
    ['sentiment.popularity', [{ pageSize: 20, includeQuotes: true }]],
    ['sentiment.hotStocks', [{ pageSize: 20 }]],
    ['sentiment.hotBoards', [{ type: 'concept' }]],
  ] as const)('%s 的默认参数可以直接传入 SDK', (id, args) => {
    const method = methodsById[id];
    expect(buildArgs(method, DEFAULT_VALUES[id])).toEqual(args);
    expect(buildCode(method, DEFAULT_VALUES[id])).toContain('sdk.' + id + '(');
  });

  it('取消默认勾选的补价选项后，调用与示例都显式传 false', () => {
    const method = methodsById['sentiment.popularity'];
    const values = { includeQuotes: 'false' };
    expect(buildArgs(method, values)).toEqual([{ includeQuotes: false }]);
    expect(buildCode(method, values)).toContain('includeQuotes: false');
  });
});

describe('website playground date utils', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps month offsets stable at month end', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-31T12:00:00+08:00'));

    expect(contractYYMM(1)).toBe('2602');
    expect(monthISO(1)).toBe('2026-02');
  });
});

describe('website playground buildArgs / buildCode (#65 stockChanges 分页)', () => {
  const method = methodsById['marketEvent.stockChanges'];

  it('type 留空只填分页:type 以 undefined 占位,options 落在第 2 个实参', () => {
    expect(buildArgs(method, { page: '2', pageSize: '50' })).toEqual([
      undefined,
      { page: 2, pageSize: 50 },
    ]);
    expect(buildCode(method, { page: '2' })).toContain(
      'sdk.marketEvent.stockChanges(undefined, {\n  page: 2\n})'
    );
  });

  it('只填 type / 全部留空:保持原有实参形态', () => {
    expect(buildArgs(method, { type: 'all' })).toEqual(['all']);
    expect(buildArgs(method, {})).toEqual([]);
    expect(buildArgs(method, { type: 'all', page: '1' })).toEqual(['all', { page: 1 }]);
  });
});
