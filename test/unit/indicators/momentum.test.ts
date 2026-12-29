import { describe, it, expect } from 'vitest';
import {
  calcMACD,
  calcBOLL,
  calcKDJ,
  calcRSI,
  calcWR,
  calcBIAS,
  calcCCI,
  calcATR,
  calcDMI,
} from '../../../src/indicators';

describe('Indicators - Momentum and Volatility', () => {
  describe('calcMACD', () => {
    it('should calculate MACD correctly', () => {
      const data = Array.from({ length: 50 }, (_, i) => 100 + i);
      const macd = calcMACD(data, { short: 12, long: 26, signal: 9 });
      expect(macd.length).toBe(50);
      expect(macd[0].dif).toBeNull();
      expect(macd[49].dif).not.toBeNull();
      expect(macd[49].dea).not.toBeNull();
      expect(macd[49].macd).not.toBeNull();
    });
  });

  describe('calcBOLL', () => {
    it('should calculate BOLL correctly', () => {
      const data = Array.from({ length: 30 }, (_, i) => 100 + (i % 5) - 2);
      const boll = calcBOLL(data, { period: 20, stdDev: 2 });
      expect(boll.length).toBe(30);
      expect(boll[19].mid).not.toBeNull();
      expect(boll[19].upper).not.toBeNull();
      expect(boll[19].lower).not.toBeNull();
      expect(boll[19].upper!).toBeGreaterThan(boll[19].mid!);
      expect(boll[19].lower!).toBeLessThan(boll[19].mid!);
    });
  });

  describe('calcKDJ', () => {
    it('should calculate KDJ correctly', () => {
      const data = Array.from({ length: 20 }, (_, i) => ({
        open: 100 + i,
        high: 105 + i,
        low: 95 + i,
        close: 102 + i,
        volume: 1000,
      }));
      const kdj = calcKDJ(data, { period: 9 });
      expect(kdj.length).toBe(20);
      expect(kdj[8].k).not.toBeNull();
      expect(kdj[8].d).not.toBeNull();
      expect(kdj[8].j).not.toBeNull();
    });

    it('should handle null values in data', () => {
      const data = [
        { open: 100, high: 110, low: 90, close: 100 },
        { open: 100, high: null, low: 95, close: 102 },
        { open: 100, high: 115, low: null, close: 105 },
        { open: 100, high: 120, low: 100, close: null },
        { open: 100, high: 125, low: 105, close: 115 },
        { open: 100, high: 130, low: 110, close: 120 },
        { open: 100, high: 135, low: 115, close: 125 },
        { open: 100, high: 140, low: 120, close: 130 },
        { open: 100, high: 145, low: 125, close: 135 },
        { open: 100, high: 150, low: 130, close: 140 },
      ];
      const kdj = calcKDJ(data, { period: 5 });
      expect(kdj.length).toBe(10);
      expect(kdj[4].k).toBeNull();
    });

    it('should handle high equals low (division by zero)', () => {
      const data = Array.from({ length: 10 }, () => ({
        open: 100,
        high: 100,
        low: 100,
        close: 100,
      }));
      const kdj = calcKDJ(data, { period: 5 });
      expect(kdj.length).toBe(10);
      expect(kdj[4].k).toBeNull();
    });
  });

  describe('calcRSI', () => {
    it('should calculate RSI correctly', () => {
      const upData = Array.from({ length: 20 }, (_, i) => 100 + i);
      const rsiUp = calcRSI(upData, { periods: [6] });
      expect(rsiUp[6].rsi6).toBe(100);

      const downData = Array.from({ length: 20 }, (_, i) => 100 - i);
      const rsiDown = calcRSI(downData, { periods: [6] });
      expect(rsiDown[6].rsi6).toBe(0);
    });

    it('seeds the first RSI over changes[1..period] (Wilder)', () => {
      // closes=[10,12,11,13], period=2 → changes=[+2,-1,+2]
      // 首个 RSI（index 2）应基于前两根涨跌：avgGain=1, avgLoss=0.5, RS=2 → 66.67
      // 修复前漏掉 changes[2]，avgLoss=0 被错误算成 100
      const rsi = calcRSI([10, 12, 11, 13], { periods: [2] });
      expect(rsi[0].rsi2).toBeNull();
      expect(rsi[1].rsi2).toBeNull();
      expect(rsi[2].rsi2!).toBeCloseTo(66.67, 2);
      // index 3：avgGain=(1+2)/2=1.5, avgLoss=(0.5+0)/2=0.25, RS=6 → 85.71
      expect(rsi[3].rsi2!).toBeCloseTo(85.71, 2);
    });

    it('returns 50 on flat prices instead of 100 and does not trigger false overbought signals', () => {
      const flat = Array.from({ length: 15 }, () => 10);
      const rsi = calcRSI(flat, { periods: [6] });
      for (let i = 0; i < 6; i++) {
        expect(rsi[i].rsi6).toBeNull();
      }
      for (let i = 6; i < 15; i++) {
        expect(rsi[i].rsi6).toBe(50);
      }
    });

    it('returns all null on all-null input and invalid periods', () => {
      const allNull = Array.from({ length: 12 }, () => null);
      const rsi = calcRSI(allNull, { periods: [6] });
      expect(rsi.every((r) => r.rsi6 === null)).toBe(true);

      const prices = Array.from({ length: 12 }, (_, i) => 100 + i);
      const invalid = calcRSI(prices, { periods: [0, -2, 1.5, Number.NaN] });
      expect(invalid.every((r) => Object.values(r).every((v) => v === null))).toBe(true);
    });

    it('skips leading nulls to match trimmed input and does not corrupt Wilder state on mid-series null/NaN', () => {
      const clean = [10, 12, 11, 13, 12, 14];
      const withLeading = [null, null, ...clean];
      const cleanRsi = calcRSI(clean, { periods: [2] });
      const leadingRsi = calcRSI(withLeading, { periods: [2] });
      expect(leadingRsi.slice(0, 2).every((r) => r.rsi2 === null)).toBe(true);
      expect(leadingRsi.slice(2)).toEqual(cleanRsi);

      const withMidGap: (number | null)[] = [10, 12, 11, 13, null, 14, 15, Number.NaN, 16, 17];
      const gapRsi = calcRSI(withMidGap, { periods: [2] });
      expect(gapRsi[4].rsi2).toBeNull();
      expect(gapRsi[5].rsi2).toBeNull();
      expect(gapRsi[6].rsi2).toBe(90.909);
      expect(gapRsi[7].rsi2).toBeNull();
      expect(gapRsi[8].rsi2).toBeNull();
      expect(gapRsi[9].rsi2).toBe(94.737);
    });
  });

  describe('calcDMI', () => {
    it('seeds ADX from real DX values, not the leading-zero region', () => {
      // 稳定上涨：每根 high/low 同步抬升 1 → +DM=1, -DM=0 → 每根真实 DX=100
      const data = Array.from({ length: 40 }, (_, i) => ({
        open: 99.5 + i,
        high: 100 + i,
        low: 99 + i,
        close: 99.5 + i,
        volume: 1000,
      }));
      const dmi = calcDMI(data, { period: 14 });
      expect(dmi.length).toBe(40);
      // 首个 +DI 出现在第 period 根；上涨趋势 +DI > -DI 且 -DI≈0
      expect(dmi[13].pdi).toBeNull();
      expect(dmi[14].pdi).not.toBeNull();
      expect(dmi[14].pdi!).toBeGreaterThan(dmi[14].mdi!);
      expect(dmi[14].mdi!).toBeCloseTo(0, 6);
      // 首个 ADX 出现在第 period*2-1=27 根；每根真实 DX=100 → ADX 应=100
      // 修复前把 period-2 个占位 0 平均进种子，会算成 ~14.3
      expect(dmi[26].adx).toBeNull();
      expect(dmi[27].adx!).toBeCloseTo(100, 6);
    });
  });

  describe('calcWR', () => {
    it('should calculate WR correctly', () => {
      const data = Array.from({ length: 15 }, (_, i) => ({
        open: 100,
        high: 110,
        low: 90,
        close: 100 + (i % 3) * 5 - 5,
      }));
      const wr = calcWR(data, { periods: [6] });
      expect(wr.length).toBe(15);
      expect(wr[5].wr6).not.toBeNull();
    });

    it('should handle null values in data', () => {
      const data = [
        { open: 100, high: 110, low: 90, close: 100 },
        { open: 100, high: null, low: 95, close: 102 },
        { open: 100, high: 115, low: null, close: 105 },
        { open: 100, high: 120, low: 100, close: null },
        { open: 100, high: 125, low: 105, close: 115 },
        { open: 100, high: 130, low: 110, close: 120 },
        { open: 100, high: 135, low: 115, close: 125 },
        { open: 100, high: 140, low: 120, close: 130 },
        { open: 100, high: 145, low: 125, close: 135 },
        { open: 100, high: 150, low: 130, close: 140 },
      ];
      const wr = calcWR(data, { periods: [5] });
      expect(wr.length).toBe(10);
      expect(wr[4].wr5).toBeNull();
    });

    it('should handle high equals low', () => {
      const data = Array.from({ length: 10 }, () => ({
        open: 100,
        high: 100,
        low: 100,
        close: 100,
      }));
      const wr = calcWR(data, { periods: [5] });
      expect(wr.length).toBe(10);
      expect(wr[4].wr5).toBeNull();
    });
  });

  describe('calcBIAS', () => {
    it('should calculate BIAS correctly', () => {
      const data = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
      const bias = calcBIAS(data, { periods: [6] });
      expect(bias.length).toBe(11);
      expect(bias[4].bias6).toBeNull();
      expect(bias[5].bias6).not.toBeNull();
      const ma6 = (10 + 11 + 12 + 13 + 14 + 15) / 6;
      const expectedBias = ((15 - ma6) / ma6) * 100;
      expect(bias[5].bias6).toBeCloseTo(expectedBias, 2);
    });

    it('does not divide by a rolling residue when the mean is zero', () => {
      for (const window of [
        [0, 0, 0, 0, 0, 0],
        [-0.3, -0.2, -0.1, 0.1, 0.2, 0.3],
      ]) {
        const rows = calcBIAS([0.3, 0.1, ...window], { periods: [6] });
        expect(rows[7].bias6).toBeNull();
      }
    });

    it('preserves tiny nonzero means, actual zero closes and null gaps', () => {
      const closes = [0.3, 0.1, 0, 0, 1e-18, 2e-18, null, 1e-18, 0];
      const bias = calcBIAS(closes, { periods: [2] }).map((row) => row.bias2);
      expect(bias.slice(3)).toEqual([null, 100, 33.333, null, null, -100]);
    });

    it('should calculate multiple BIAS periods', () => {
      const data = Array.from({ length: 30 }, (_, i) => 100 + i);
      const bias = calcBIAS(data, { periods: [6, 12, 24] });
      expect(bias.length).toBe(30);
      expect(bias[29].bias6).not.toBeNull();
      expect(bias[29].bias12).not.toBeNull();
      expect(bias[29].bias24).not.toBeNull();
    });
  });

  describe('calcCCI', () => {
    it('should calculate CCI correctly', () => {
      const data = Array.from({ length: 20 }, (_, i) => ({
        open: 100 + i,
        high: 110 + i,
        low: 90 + i,
        close: 100 + i,
        volume: 1000,
      }));
      const cci = calcCCI(data, { period: 14 });
      expect(cci.length).toBe(20);
      expect(cci[12].cci).toBeNull();
      expect(cci[13].cci).not.toBeNull();
    });

    it('should handle steady trend', () => {
      const data = Array.from({ length: 20 }, (_, i) => ({
        open: 100 + i * 2,
        high: 110 + i * 2,
        low: 90 + i * 2,
        close: 100 + i * 2,
        volume: 1000,
      }));
      const cci = calcCCI(data, { period: 14 });
      expect(cci[19].cci).toBeGreaterThan(0);
    });

    it('should handle null values in data', () => {
      const data = [
        { open: 100, high: 110, low: 90, close: 100 },
        { open: 100, high: null, low: 95, close: 102 },
        { open: 100, high: 115, low: null, close: 105 },
        { open: 100, high: 120, low: 100, close: null },
        { open: 100, high: 125, low: 105, close: 115 },
        { open: 100, high: 130, low: 110, close: 120 },
      ];
      const cci = calcCCI(data, { period: 3 });
      expect(cci.length).toBe(6);
    });

    it('should handle zero mean deviation (flat prices)', () => {
      const data = Array.from({ length: 20 }, () => ({
        open: 100,
        high: 100,
        low: 100,
        close: 100,
      }));
      const cci = calcCCI(data, { period: 5 });
      expect(cci.length).toBe(20);
      expect(cci[10].cci).toBe(0);
    });

    it('should return 0 on flat prices whose window mean is not exact', () => {
      // 14 个 10.1 求和再除以 14 得 10.099999999999998，md 只剩舍入残差；
      // 残差随周期增长，长周期一并覆盖
      for (const price of [0.035, 0.3, 7.77, 10.1, 12.34, 157.31]) {
        const data = Array.from({ length: 1100 }, () => ({
          open: price,
          high: price,
          low: price,
          close: price,
        }));
        for (const period of [5, 14, 20, 250, 500, 1000]) {
          const cci = calcCCI(data, { period }).slice(period - 1);
          expect(cci.length).toBeGreaterThan(0);
          expect(cci.every((r) => r.cci === 0), `price ${price}, period ${period}`).toBe(true);
        }
      }
    });

    it.each([14, 500, 1000])('ignores rounding noise in equal typical prices (period %i)', (period) => {
      // 两种 K 线的 TP 数学上都是 10.10，浮点计算却相差一个末位。
      const a = { open: 10.1, high: 10.1, low: 10.1, close: 10.1 };
      const b = { ...a, high: 10.13, low: 10.07 };
      const data = Array.from({ length: period + 1 }, (_, i) => (i % 2 ? b : a));
      const tick = { ...a, high: 10.11, close: 10.11 };
      const result = calcCCI([...data, tick], { period });
      expect(result[period - 2].cci).toBeNull();
      expect(result[period - 1].cci).toBe(0);
      expect(result[period].cci).toBe(0);
      expect(result[period + 1].cci).toBeGreaterThan(100);
    });

    it('keeps the relative tolerance for non-flat windows', () => {
      const bar = (p: number) => ({ open: p, high: p, low: p, close: p });
      // 极差大于容差，但末根 TP 恰在均值附近；高精度输出也应为 0。
      const balanced = [9, 11, 10 + 1e-13].map(bar);
      expect(calcCCI(balanced, { period: 3, decimals: 15 })[2].cci).toBe(0);
      // 末根偏离均值超过容差，但整个窗口的平均绝对偏差仍在容差内。
      const isolated = [...Array.from({ length: 13 }, () => bar(10)), bar(10 + 3e-13)];
      expect(calcCCI(isolated, { period: 14 })[13].cci).toBe(0);
    });

    it('should return 0 once a moving series turns flat', () => {
      const moving = Array.from({ length: 20 }, (_, i) => {
        const close = 12 + Math.sin(i) * 0.4;
        return { open: close, high: close + 0.1, low: close - 0.1, close };
      });
      const flat = Array.from({ length: 30 }, () => ({
        open: 12.34,
        high: 12.34,
        low: 12.34,
        close: 12.34,
      }));
      const cci = calcCCI([...moving, ...flat], { period: 14 });
      // 窗口内仍有波动 bar 时照常出值
      expect(cci[25].cci).not.toBe(0);
      // 第 33 根起窗口全等
      expect(cci.slice(33).every((r) => r.cci === 0)).toBe(true);
    });
  });

  describe('calcATR', () => {
    it('should calculate ATR correctly', () => {
      const data = Array.from({ length: 20 }, (_, i) => ({
        open: 100 + i,
        high: 110 + i,
        low: 90 + i,
        close: 100 + i,
        volume: 1000,
      }));
      const atr = calcATR(data, { period: 14 });
      expect(atr.length).toBe(20);
      expect(atr[12].atr).toBeNull();
      expect(atr[13].atr).not.toBeNull();
      expect(atr[1].tr).not.toBeNull();
    });

    it('should calculate TR correctly', () => {
      const data = [
        { open: 100, high: 110, low: 90, close: 100, volume: 1000 },
        { open: 105, high: 115, low: 95, close: 105, volume: 1000 },
      ];
      const atr = calcATR(data, { period: 14 });
      expect(atr[1].tr).toBe(20);
    });

    it('should handle null values in data', () => {
      const data = [
        { open: 100, high: 110, low: 90, close: 100 },
        { open: 100, high: null, low: 95, close: 102 },
        { open: 100, high: 115, low: null, close: 105 },
        { open: 100, high: 120, low: 100, close: null },
        { open: 100, high: 125, low: 105, close: 115 },
        { open: 100, high: 130, low: 110, close: 120 },
      ];
      const atr = calcATR(data, { period: 3 });
      expect(atr.length).toBe(6);
      expect(atr[1].tr).toBeNull();
      expect(atr[2].tr).toBeNull();
      expect(atr[3].tr).toBeNull();
    });
  });
});
