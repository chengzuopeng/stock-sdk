import { RSIOptions, RSIResult } from './types';
import { round } from './round';

// TA-Lib 以最小正规双精度数为界。非正规数在 Wilder 递推中可能因舍入不再衰减。
const MIN_NORMAL = 2 ** -1022;

function isValidPrice(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * 计算 RSI 指标
 */
export function calcRSI(
  closes: (number | null)[],
  options: RSIOptions = {}
): RSIResult[] {
  const { periods = [6, 12, 24], decimals } = options;

  // 计算涨跌幅（过滤 null 与非有限值，避免 NaN 永久污染 Wilder 递推）
  const changes: (number | null)[] = [null];
  for (let i = 1; i < closes.length; i++) {
    const cur = closes[i];
    const prev = closes[i - 1];
    if (!isValidPrice(cur) || !isValidPrice(prev)) {
      changes.push(null);
    } else {
      changes.push(cur - prev);
    }
  }

  // 为每个周期计算 RSI
  const rsiArrays: { [key: string]: (number | null)[] } = {};

  for (const period of periods) {
    const validPeriod = Number.isInteger(period) && period >= 1;
    const rsi: (number | null)[] = [];
    let seeded = false;
    let seedGain = 0;
    let seedLoss = 0;
    let validCount = 0;
    let avgGain = 0;
    let avgLoss = 0;

    for (let i = 0; i < closes.length; i++) {
      if (!validPeriod) {
        rsi.push(null);
        continue;
      }

      const change = changes[i];
      if (!seeded) {
        if (change === null) {
          seedGain = 0;
          seedLoss = 0;
          validCount = 0;
          rsi.push(null);
          continue;
        }
        if (change > 0) seedGain += change;
        else seedLoss += Math.abs(change);
        validCount++;
        if (validCount < period) {
          rsi.push(null);
          continue;
        }
        // 把第 period 根有效涨跌并入种子窗口（changes[1..period]），与 Wilder / TA-Lib 一致
        seeded = true;
        avgGain = seedGain / period;
        avgLoss = seedLoss / period;
      } else {
        if (change === null) {
          // 缺失价/涨跌的 bar 输出 null，不把缺失当作 0 涨跌衰减 Wilder 状态
          rsi.push(null);
          continue;
        }
        const gain = change > 0 ? change : 0;
        const loss = change < 0 ? Math.abs(change) : 0;
        avgGain = (avgGain * (period - 1) + gain) / period;
        avgLoss = (avgLoss * (period - 1) + loss) / period;
      }

      if (avgGain + avgLoss < MIN_NORMAL) {
        rsi.push(50);
      } else if (avgLoss === 0) {
        rsi.push(100);
      } else if (avgGain === 0) {
        rsi.push(0);
      } else {
        const rs = avgGain / avgLoss;
        rsi.push(round(100 - 100 / (1 + rs), decimals));
      }
    }

    rsiArrays[`rsi${period}`] = rsi;
  }

  // 转换为按索引的结果数组
  return closes.map((_, i) => {
    const result: RSIResult = {};
    for (const period of periods) {
      result[`rsi${period}`] = rsiArrays[`rsi${period}`][i];
    }
    return result;
  });
}

