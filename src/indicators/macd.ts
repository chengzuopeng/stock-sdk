import { MACDOptions, MACDResult } from './types';
import { rawEMA } from './ma';
import { retainMacdSide } from './macdSide';
import { round } from './round';


/**
 * 计算 MACD 指标
 */
export function calcMACD(
  closes: (number | null)[],
  options: MACDOptions = {}
): MACDResult[] {
  const { short = 12, long = 26, signal = 9, decimals } = options;

  // 计算短期和长期 EMA（中间值不舍入，否则低价标的的 DIF 会被舍入误差淹没）
  const emaShort = rawEMA(closes, short);
  const emaLong = rawEMA(closes, long);

  // 计算 DIF
  const dif: (number | null)[] = closes.map((_, i) => {
    if (emaShort[i] === null || emaLong[i] === null) return null;
    return emaShort[i]! - emaLong[i]!;
  });

  // 计算 DEA (DIF 的 EMA)
  const dea = rawEMA(dif, signal);

  // 计算 MACD 柱状图
  return dif.map((fast, i) => {
    const slow = dea[i];
    const row: MACDResult = {
      dif: fast === null ? null : round(fast, decimals),
      dea: slow === null ? null : round(slow, decimals),
      macd: null,
    };
    if (fast !== null && slow !== null) {
      const delta = fast - slow;
      row.macd = round(2 * delta, decimals);
      retainMacdSide(row, delta, Math.max(Math.abs(emaShort[i]!), Math.abs(emaLong[i]!)));
    }
    return row;
  });
}
