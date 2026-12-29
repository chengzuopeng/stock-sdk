/**
 * 指标信号层（B1）单测
 */
import { describe, it, expect } from 'vitest';
import { calcSignals } from '../../../src/signals';
import { addIndicators, type KlineWithIndicators } from '../../../src/indicators';
import type { HistoryKline } from '../../../src/types';

type K = KlineWithIndicators<HistoryKline>;

function k(ts: number | null, extra: Partial<K>): K {
  return {
    date: '',
    timestamp: ts,
    tz: 'Asia/Shanghai',
    code: '600519',
    open: null,
    close: null,
    high: null,
    low: null,
    volume: null,
    amount: null,
    amplitude: null,
    changePercent: null,
    change: null,
    turnoverRate: null,
    ...extra,
  } as K;
}

describe('calcSignals — MA cross', () => {
  it('detects golden & death cross', () => {
    const klines = [
      k(1, { ma: { ma5: 9, ma20: 10 } }),
      k(2, { ma: { ma5: 11, ma20: 10 } }), // golden
      k(3, { ma: { ma5: 9, ma20: 10 } }), // death
    ];
    const sigs = calcSignals(klines, { ma: { fast: 5, slow: 20 } });
    expect(sigs).toContainEqual(
      expect.objectContaining({ type: 'ma_golden_cross', at: 2, index: 1 })
    );
    expect(sigs).toContainEqual(
      expect.objectContaining({ type: 'ma_death_cross', at: 3, index: 2 })
    );
  });
});

describe('calcSignals — MACD / KDJ / RSI / BOLL / SAR', () => {
  it('MACD golden cross', () => {
    const klines = [
      k(1, { macd: { dif: -1, dea: 0, macd: -2 } }),
      k(2, { macd: { dif: 1, dea: 0, macd: 2 } }),
    ];
    expect(calcSignals(klines, { macd: true })).toContainEqual(
      expect.objectContaining({ type: 'macd_golden_cross', at: 2 })
    );
  });

  it('detects low-price MACD crosses at the same bars regardless of display precision', () => {
    const bars = Array.from({ length: 120 }, (_, i) =>
      k(i, { close: Number((0.6 + Math.sin(i / 7) * 0.02 + Math.sin(i / 2) * 0.006).toFixed(3)) })
    );
    for (const decimals of [0, 3, 10]) {
      const rows = addIndicators(bars, { macd: { decimals } });
      const signals = calcSignals(rows, { macd: true });
      expect(signals.map(({ index, type }) => [index, type])).toEqual([
        [38, 'macd_golden_cross'],
        [60, 'macd_death_cross'],
        [81, 'macd_golden_cross'],
        [106, 'macd_death_cross'],
      ]);
      expect(Object.keys(rows[81].macd!)).toEqual(['dif', 'dea', 'macd']);
    }
  });

  it('does not turn floating-point noise on flat closes into MACD crosses', () => {
    const bars = Array.from({ length: 100 }, (_, i) => k(i, { close: 10.1 }));
    expect(calcSignals(addIndicators(bars, { macd: true }), { macd: true })).toEqual([]);
  });

  it('uses supplied MACD data after serialization and skips incomplete bars', () => {
    const rows = [
      k(1, { macd: { dif: 0, dea: 0, macd: -0.001 } }),
      k(2, { macd: { dif: 0, dea: 0, macd: 0.001 } }),
      k(3, { macd: { dif: 0.001, dea: 0, macd: 0.001 } }),
      k(4, { macd: { dif: null, dea: null, macd: null } }),
      k(5, { macd: { dif: -1, dea: 0, macd: -2 } }),
    ];
    expect(calcSignals(rows, { macd: true })).toEqual([
      { type: 'macd_golden_cross', at: 2, index: 1 },
    ]);
  });

  it('KDJ overbought / oversold + cross', () => {
    const klines = [
      k(1, { kdj: { k: 50, d: 55, j: 40 } }),
      k(2, { kdj: { k: 85, d: 60, j: 120 } }), // golden cross + overbought
      k(3, { kdj: { k: 15, d: 30, j: 0 } }), // death cross + oversold
    ];
    const sigs = calcSignals(klines, { kdj: {} });
    const types = sigs.map((s) => s.type);
    expect(types).toContain('kdj_golden_cross');
    expect(types).toContain('kdj_overbought');
    expect(types).toContain('kdj_death_cross');
    expect(types).toContain('kdj_oversold');
  });

  it('RSI overbought / oversold', () => {
    const klines = [
      k(1, { rsi: { rsi6: 50 } }),
      k(2, { rsi: { rsi6: 75 } }),
      k(3, { rsi: { rsi6: 25 } }),
    ];
    const sigs = calcSignals(klines, { rsi: { period: 6 } });
    expect(sigs.map((s) => s.type)).toEqual(
      expect.arrayContaining(['rsi_overbought', 'rsi_oversold'])
    );
  });

  it('BOLL break upper / lower', () => {
    const klines = [
      k(1, { close: 10, boll: { mid: 10, upper: 12, lower: 8, bandwidth: 4 } }),
      k(2, { close: 13, boll: { mid: 10, upper: 12, lower: 8, bandwidth: 4 } }),
      k(3, { close: 7, boll: { mid: 10, upper: 12, lower: 8, bandwidth: 4 } }),
    ];
    const sigs = calcSignals(klines, { boll: true });
    expect(sigs.map((s) => s.type)).toEqual(
      expect.arrayContaining(['boll_break_upper', 'boll_break_lower'])
    );
  });

  it('SAR reversal up / down', () => {
    const klines = [
      k(1, { sar: { sar: 10, trend: -1, ep: 9, af: 0.02 } }),
      k(2, { sar: { sar: 9, trend: 1, ep: 11, af: 0.02 } }), // up
      k(3, { sar: { sar: 12, trend: -1, ep: 8, af: 0.02 } }), // down
    ];
    const sigs = calcSignals(klines, { sar: true });
    expect(sigs.map((s) => s.type)).toEqual(
      expect.arrayContaining(['sar_reversal_up', 'sar_reversal_down'])
    );
  });
});

describe('calcSignals — timestamp 一致性约定', () => {
  it('skips klines whose timestamp is null', () => {
    const klines = [
      k(1, { ma: { ma5: 9, ma20: 10 } }),
      k(null, { ma: { ma5: 11, ma20: 10 } }), // 本应金叉，但 timestamp null → 跳过
    ];
    expect(calcSignals(klines, { ma: { fast: 5, slow: 20 } })).toHaveLength(0);
  });
});

describe('calcSignals — RSI 平盘与缺失价格', () => {
  it('stops reporting overbought after a prolonged flat run', () => {
    const bars = Array.from({ length: 4007 }, (_, i) => k(i + 1, { close: 10 + Math.min(6, i) }));
    const rows = addIndicators(bars, { rsi: { periods: [6] } });
    const signals = calcSignals(rows, { rsi: { period: 6 } });
    expect(signals[0].type).toBe('rsi_overbought');
    expect(rows[4006].rsi?.rsi6).toBe(50);
    expect(signals[signals.length - 1].index).toBeLessThan(4006);
  });

  it('flat and all-null close series do not emit false rsi_overbought signals', () => {
    const flatBars = Array.from({ length: 15 }, (_, i) =>
      k(i + 1, { open: 10, high: 10, low: 10, close: 10 })
    );
    const flatWithRsi = addIndicators(flatBars, { rsi: { periods: [6] } });
    expect(calcSignals(flatWithRsi, { rsi: { period: 6 } })).toEqual([]);

    const nullBars = Array.from({ length: 15 }, (_, i) => k(i + 1, {}));
    const nullWithRsi = addIndicators(nullBars, { rsi: { periods: [6] } });
    expect(calcSignals(nullWithRsi, { rsi: { period: 6 } })).toEqual([]);
  });
});
