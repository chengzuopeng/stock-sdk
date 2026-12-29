import { BIASOptions, BIASResult } from './types';
import { rawSMA } from './ma';
import { round } from './round';

const ZERO_TOLERANCE = 1e-14;

// 只复核可能被滑窗进出项的浮点残差淹没的均值。用当前窗口的绝对值之和
// 判断正负抵消，不能用固定价格阈值，否则真实的低价也会被判零。
function recheckMean(closes: (number | null)[], end: number, period: number): number {
  let sum = 0;
  let magnitude = 0;
  for (let j = end - period + 1; j <= end; j++) {
    const price = closes[j]!;
    sum += price;
    magnitude += Math.abs(price);
  }
  return Math.abs(sum) <= ZERO_TOLERANCE * magnitude ? 0 : sum / period;
}

/**
 * 计算乖离率 BIAS
 * 
 * 公式：BIAS = (收盘价 - MA) / MA × 100
 * 
 * 乖离率表示股价与移动平均线之间的偏离程度
 * - 正乖离：股价在均线上方，可能超买
 * - 负乖离：股价在均线下方，可能超卖
 */
export function calcBIAS(
  closes: (number | null)[],
  options: BIASOptions = {}
): BIASResult[] {
  const { periods = [6, 12, 24], decimals } = options;

  const biasArrays: { [key: string]: (number | null)[] } = {};

  for (const period of periods) {
    const ma = rawSMA(closes, period);
    const bias: (number | null)[] = [];

    let scale = 0;
    let zeros = 0;
    for (let i = 0; i < closes.length; i++) {
      const close = closes[i];
      let mean = ma[i];
      zeros = close === 0 ? zeros + 1 : 0;
      if (close !== null) scale = Math.max(scale, Math.abs(close));
      if (close === null || mean === null || zeros >= period) {
        bias.push(null);
        continue;
      }
      if (Math.abs(mean) <= ZERO_TOLERANCE * scale) {
        mean = recheckMean(closes, i, period);
      }
      bias.push(mean === 0 ? null : round(((close - mean) / mean) * 100, decimals));
    }

    biasArrays[`bias${period}`] = bias;
  }

  return closes.map((_, i) => {
    const result: BIASResult = {};
    for (const period of periods) {
      result[`bias${period}`] = biasArrays[`bias${period}`][i];
    }
    return result;
  });
}

