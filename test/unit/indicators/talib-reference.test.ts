/**
 * Live reference test: the indicators that share TA-Lib's definition are checked
 * against the npm `ta-lib` package (a devDependency, used by tests only) on every bar.
 *
 * Outputs with a `decimals` option are compared twice:
 * - at full precision (`decimals: 15`), to 1e-9 of the output's scale, with the same
 *   warm-up (null) pattern;
 * - at the default 3 decimals, to half a unit of the last decimal.
 * TR, OBV and ROC are compared once, at the precision they are returned in.
 *
 * BOLL upper/lower still use a rounded mean, so only their full precision is checked.
 *
 * Not compared at all, because the definition or the seeding differs from TA-Lib's:
 * - ATR: seeded one bar earlier here (TR[0] = high - low); its TR is compared from bar 1.
 * - DMI (+DI / -DI / ADX): different seeding; ADXR averages with ADX `period` bars back,
 *   TA-Lib with `period - 1`.
 * - KDJ: K and D start at 50 here; TA-Lib seeds with a simple average.
 * - SAR: different rules for the initial trend and at a reversal.
 * - KC: centred on the EMA of the close here, on the EMA of the typical price in TA-Lib.
 * - MACD against TA-Lib's own MACD: the EMAs are seeded differently for the first bars,
 *   so it is compared against three TA-Lib EMA calls instead, which is the same formula.
 */
import { describe, it, expect } from 'vitest';
import { bbands, cci, ema, obv, roc, rsi, sma, trange, willr, wma } from 'ta-lib/js';
import {
  calcSMA,
  calcEMA,
  calcWMA,
  calcMACD,
  calcBOLL,
  calcRSI,
  calcWR,
  calcBIAS,
  calcCCI,
  calcATR,
  calcOBV,
  calcROC,
} from '../../../src/indicators';
import type { OHLCV } from '../../../src/indicators';
import { genBars } from './__fixtures__/gen';

type Series = (number | null)[];

interface Sample {
  name: string;
  bars: OHLCV[];
  high: number[];
  low: number[];
  close: number[];
  volume: number[];
  /** Price level of the series, the unit the tolerance is relative to. */
  scale: number;
}

const FULL = 15;
const RELATIVE_TOLERANCE = 1e-9;
const HALF_UNIT = 0.0005;

function toSample(name: string, bars: OHLCV[]): Sample {
  const close = bars.map((b) => b.close as number);
  return {
    name,
    bars,
    high: bars.map((b) => b.high as number),
    low: bars.map((b) => b.low as number),
    close,
    volume: bars.map((b) => b.volume as number),
    scale: Math.max(...close),
  };
}

/** Seeded random walk from the shared fixture generator, moved to another price level. */
function walk(name: string, seed: number, factor: number, decimals?: number): Sample {
  const quote = (v: number): number => {
    const scaled = v * factor;
    if (decimals === undefined) return scaled;
    const unit = Math.pow(10, decimals);
    return Math.round(scaled * unit) / unit;
  };
  return toSample(
    name,
    genBars(seed, 300).map((b) => ({
      open: quote(b.open as number),
      high: quote(b.high as number),
      low: quote(b.low as number),
      close: quote(b.close as number),
      volume: b.volume,
    }))
  );
}

/** 40 moving bars, then 40 bars with high = low = close = price. */
function thenFlat(price: number): Sample {
  const flat: OHLCV[] = Array.from({ length: 40 }, () => ({
    open: price,
    high: price,
    low: price,
    close: price,
    volume: 1000,
  }));
  return toSample(`moving, then flat at ${price}`, [...genBars(5, 40), ...flat]);
}

const SAMPLES: Sample[] = [
  walk('full-precision prices near 100', 42, 1),
  walk('2-decimal prices near 100', 7, 1, 2),
  walk('3-decimal prices near 0.4', 11, 0.004, 3),
  walk('full-precision prices near 3000', 23, 30),
];

const FLAT_PRICES = [0.035, 0.3, 7.77, 10.1, 12.34, 157.31];

/** A TA-Lib result laid out like this SDK's output: null before `begIdx`. */
function aligned(result: { begIdx: number }, values: ArrayLike<number>, length: number): Series {
  const out: Series = new Array<number | null>(length).fill(null);
  for (let i = 0; i < values.length; i++) out[result.begIdx + i] = values[i];
  return out;
}

function column<T>(rows: T[], pick: (row: T) => number | null | undefined): Series {
  return rows.map((row) => pick(row) ?? null);
}

/**
 * Asserts `actual` equals `expected` within `tolerance` on every bar where the reference
 * has a value, and is null exactly where the reference is. Returns the values compared.
 */
function expectSeries(label: string, actual: Series, expected: Series, tolerance: number): number {
  expect(actual.length, `${label}: length`).toBe(expected.length);
  let compared = 0;
  let firstMismatch: string | null = null;
  for (let i = 0; i < expected.length && firstMismatch === null; i++) {
    const a = actual[i];
    const e = expected[i];
    if (a === null || e === null) {
      if (a !== e) firstMismatch = `bar ${i}: got ${a}, reference ${e}`;
      continue;
    }
    compared++;
    if (!(Math.abs(a - e) <= tolerance)) {
      firstMismatch = `bar ${i}: got ${a}, reference ${e} (tolerance ${tolerance})`;
    }
  }
  expect(firstMismatch, label).toBeNull();
  expect(compared, `${label}: values compared`).toBeGreaterThan(0);
  return compared;
}

/** Full precision against the reference, then the default 3 decimals against it. */
function expectBoth(
  label: string,
  full: Series,
  byDefault: Series,
  expected: Series,
  scale: number
): void {
  const tolerance = RELATIVE_TOLERANCE * scale;
  expectSeries(`${label} (full precision)`, full, expected, tolerance);
  expectSeries(`${label} (default decimals)`, byDefault, expected, HALF_UNIT + tolerance);
}

describe.each(SAMPLES)('TA-Lib reference: $name', (s) => {
  const n = s.bars.length;
  const prices = { high: s.high, low: s.low, close: s.close, volume: s.volume };

  it('SMA / EMA / WMA', () => {
    for (const period of [5, 10, 20, 30, 60, 120, 250]) {
      const options = { timePeriod: period };
      const refSma = sma(s.close, options);
      const refEma = ema(s.close, options);
      const refWma = wma(s.close, options);
      expectBoth(
        `SMA(${period})`,
        calcSMA(s.close, period, FULL),
        calcSMA(s.close, period),
        aligned(refSma, refSma.values, n),
        s.scale
      );
      expectBoth(
        `EMA(${period})`,
        calcEMA(s.close, period, FULL),
        calcEMA(s.close, period),
        aligned(refEma, refEma.values, n),
        s.scale
      );
      expectBoth(
        `WMA(${period})`,
        calcWMA(s.close, period, FULL),
        calcWMA(s.close, period),
        aligned(refWma, refWma.values, n),
        s.scale
      );
    }
  });

  it('MACD, as three EMAs', () => {
    const [short, long, signal] = [12, 26, 9];
    const fast = ema(s.close, { timePeriod: short });
    const slow = ema(s.close, { timePeriod: long });
    const lead = slow.begIdx - fast.begIdx;
    const difValues = Array.from(slow.values, (v, i) => fast.values[i + lead] - v);
    const deaResult = ema(difValues, { timePeriod: signal });
    const dif = aligned(slow, difValues, n);
    const dea = aligned({ begIdx: slow.begIdx + deaResult.begIdx }, deaResult.values, n);
    const bar: Series = dif.map((v, i) => {
      const d = dea[i];
      return v === null || d === null ? null : 2 * (v - d);
    });

    const full = calcMACD(s.close, { short, long, signal, decimals: FULL });
    const byDefault = calcMACD(s.close, { short, long, signal });
    const expected = { dif, dea, macd: bar };
    for (const key of ['dif', 'dea', 'macd'] as const) {
      expectBoth(
        `MACD ${key}`,
        column(full, (r) => r[key]),
        column(byDefault, (r) => r[key]),
        expected[key],
        s.scale
      );
    }
  });

  it('BOLL', () => {
    for (const [period, stdDev] of [
      [20, 2],
      [10, 1.5],
    ]) {
      const ref = bbands(s.close, { timePeriod: period, nbDevUp: stdDev, nbDevDn: stdDev });
      const full = calcBOLL(s.close, { period, stdDev, decimals: FULL });
      const byDefault = calcBOLL(s.close, { period, stdDev });
      const tolerance = RELATIVE_TOLERANCE * s.scale;
      expectBoth(
        `BOLL(${period}) mid`,
        column(full, (r) => r.mid),
        column(byDefault, (r) => r.mid),
        aligned(ref, ref.outMiddleBand, n),
        s.scale
      );
      expectSeries(
        `BOLL(${period}) upper`,
        column(full, (r) => r.upper),
        aligned(ref, ref.outUpperBand, n),
        tolerance
      );
      expectSeries(
        `BOLL(${period}) lower`,
        column(full, (r) => r.lower),
        aligned(ref, ref.outLowerBand, n),
        tolerance
      );
    }
  });

  it('RSI', () => {
    const periods = [6, 12, 24];
    const full = calcRSI(s.close, { periods, decimals: FULL });
    const byDefault = calcRSI(s.close, { periods });
    for (const period of periods) {
      const ref = rsi(s.close, { timePeriod: period });
      expectBoth(
        `RSI(${period})`,
        column(full, (r) => r[`rsi${period}`]),
        column(byDefault, (r) => r[`rsi${period}`]),
        aligned(ref, ref.values, n),
        100
      );
    }
  });

  it('WR, the negative of WILLR', () => {
    const periods = [6, 10];
    const full = calcWR(s.bars, { periods, decimals: FULL });
    const byDefault = calcWR(s.bars, { periods });
    for (const period of periods) {
      const ref = willr(prices, { timePeriod: period });
      expectBoth(
        `WR(${period})`,
        column(full, (r) => r[`wr${period}`]),
        column(byDefault, (r) => r[`wr${period}`]),
        aligned(ref, Array.from(ref.values, (v) => 0 - v), n),
        100
      );
    }
  });

  it('BIAS, from SMA', () => {
    const periods = [6, 12, 24];
    const full = calcBIAS(s.close, { periods, decimals: FULL });
    const byDefault = calcBIAS(s.close, { periods });
    for (const period of periods) {
      const ref = sma(s.close, { timePeriod: period });
      const bias = Array.from(ref.values, (m, i) => ((s.close[ref.begIdx + i] - m) / m) * 100);
      expectBoth(
        `BIAS(${period})`,
        column(full, (r) => r[`bias${period}`]),
        column(byDefault, (r) => r[`bias${period}`]),
        aligned(ref, bias, n),
        100
      );
    }
  });

  it('CCI', () => {
    for (const period of [14, 20]) {
      const ref = cci(prices, { timePeriod: period });
      expectBoth(
        `CCI(${period})`,
        column(calcCCI(s.bars, { period, decimals: FULL }), (r) => r.cci),
        column(calcCCI(s.bars, { period }), (r) => r.cci),
        aligned(ref, ref.values, n),
        100
      );
    }
  });

  it('true range (the TR output of calcATR), from the second bar', () => {
    const ref = trange(prices);
    const tr = column(calcATR(s.bars, { decimals: FULL }), (r) => r.tr);
    expect(ref.begIdx).toBe(1);
    expectSeries('TR', tr.slice(1), aligned(ref, ref.values, n).slice(1), RELATIVE_TOLERANCE * s.scale);
  });

  it('OBV', () => {
    const ref = obv(s.close, prices);
    const expected = aligned(ref, ref.values, n);
    const largest = Math.max(...ref.values.map((v) => Math.abs(v)));
    expectSeries('OBV', column(calcOBV(s.bars), (r) => r.obv), expected, RELATIVE_TOLERANCE * largest);
  });

  it('ROC', () => {
    for (const period of [1, 12]) {
      const ref = roc(s.close, { timePeriod: period });
      expectSeries(
        `ROC(${period})`,
        column(calcROC(s.bars, { period }), (r) => r.roc),
        aligned(ref, ref.values, n),
        RELATIVE_TOLERANCE * 100
      );
    }
  });
});

describe('TA-Lib reference: CCI on flat prices', () => {
  it.each(FLAT_PRICES)('is 0 once every bar of the window is at %s', (price) => {
    const s = thenFlat(price);
    const n = s.bars.length;
    const prices = { high: s.high, low: s.low, close: s.close };
    for (const period of [5, 14, 20]) {
      const ref = cci(prices, { timePeriod: period });
      const actual = column(calcCCI(s.bars, { period }), (r) => r.cci);
      expectSeries(`CCI(${period})`, actual, aligned(ref, ref.values, n), HALF_UNIT + 1e-7);
      const flatWindows = actual.slice(40 + period - 1);
      expect(flatWindows.length).toBeGreaterThan(0);
      expect(flatWindows.every((v) => v === 0), `CCI(${period}) on the flat windows`).toBe(true);
    }
  });
});

describe('TA-Lib reference: RSI on flat prices', () => {
  it.each([2, 6, 14])('decays to neutral after a long flat run (period %i)', (period) => {
    for (const direction of [1, -1]) {
      const trend = Array.from({ length: period + 1 }, (_, i) => 100 + i * direction);
      const closes = [...trend, ...Array.from({ length: 10000 }, () => trend[period])];
      const ref = rsi(closes, { timePeriod: period });
      const actual = column(calcRSI(closes, { periods: [period] }), (r) => r[`rsi${period}`]);
      expectSeries(`RSI(${period})`, actual, aligned(ref, ref.values, closes.length), HALF_UNIT);
      expect(actual[2 * period]).toBe(direction > 0 ? 100 : 0);
      expect(actual[actual.length - 1]).toBe(50);
    }
  });

  it.each(FLAT_PRICES)('is 50 on an all-flat series at %s', (price) => {
    const closes = Array.from({ length: 40 }, () => price);
    for (const period of [6, 14]) {
      const ref = rsi(closes, { timePeriod: period });
      const actual = column(calcRSI(closes, { periods: [period] }), (r) => r[`rsi${period}`]);
      expectSeries(`RSI(${period})`, actual, aligned(ref, ref.values, closes.length), HALF_UNIT + 1e-7);
      expect(actual.slice(period).every((v) => v === 50)).toBe(true);
    }
  });
});
