import { OHLCV, CCIOptions, CCIResult } from './types';
import { round } from './round';

const CCI_RELATIVE_TOLERANCE = 1e-14;

/**
 * 计算商品通道指数 CCI
 * 
 * 公式：
 * TP（典型价格）= (最高价 + 最低价 + 收盘价) / 3
 * MA = TP 的 N 日简单移动平均
 * MD = TP 与 MA 的平均绝对偏差
 * CCI = (TP - MA) / (0.015 × MD)
 * 
 * CCI 用于判断超买超卖：
 * - CCI > 100：超买区域
 * - CCI < -100：超卖区域
 * - CCI 在 -100 ~ 100 之间：正常区域
 */
export function calcCCI(
  data: OHLCV[],
  options: CCIOptions = {}
): CCIResult[] {
  const { period = 14, decimals } = options;

  const result: CCIResult[] = [];

  // 计算典型价格 TP
  const tp: (number | null)[] = data.map((d) => {
    if (d.high === null || d.low === null || d.close === null) {
      return null;
    }
    return (d.high + d.low + d.close) / 3;
  });

  // F36 评估后**两个窗口循环都保持逐窗**，理由：
  // 1) MD 围绕每个窗口各自的均值取绝对偏差，均值逐窗变化导致 |tp_j − ma|
  //    各项随窗口整体改变，无法像 Σx/Σx² 那样增量维护 —— MD 这层 O(n×period)
  //    无论如何省不掉，整体复杂度阶不因均值 rolling 而改变。
  // 2) 逐窗求和避免将先前窗口的舍入误差带入当前窗口的均值和偏差。
  for (let i = 0; i < data.length; i++) {
    if (i < period - 1) {
      result.push({ cci: null });
      continue;
    }

    // 计算 TP 的 N 日简单移动平均
    let sum = 0;
    let count = 0;
    let minTp = Infinity;
    let maxTp = -Infinity;
    for (let j = i - period + 1; j <= i; j++) {
      const price = tp[j];
      if (price !== null) {
        sum += price;
        minTp = Math.min(minTp, price);
        maxTp = Math.max(maxTp, price);
        count++;
      }
    }

    if (count !== period || tp[i] === null) {
      result.push({ cci: null });
      continue;
    }

    // 不同的高低收组合可产生仅差舍入误差的 TP。长周期累加可能让均值偏出
    // 容差，直接按 TP 极差判平，避免把残差放大为约 ±66.67 的 CCI。
    const scale = Math.max(Math.abs(minTp), Math.abs(maxTp));
    if (maxTp - minTp <= CCI_RELATIVE_TOLERANCE * scale) {
      result.push({ cci: 0 });
      continue;
    }

    const ma = sum / period;

    // 计算平均绝对偏差 MD
    let mdSum = 0;
    for (let j = i - period + 1; j <= i; j++) {
      mdSum += Math.abs(tp[j]! - ma);
    }
    const md = mdSum / period;

    // 非平段保留 TA-Lib 对分子和 MD 的相对容差，以及分母下溢保护。
    const dev = tp[i]! - ma;
    const flatBand = CCI_RELATIVE_TOLERANCE * Math.abs(ma);
    if (Math.abs(dev) <= flatBand || md <= flatBand || 0.015 * md === 0) {
      result.push({ cci: 0 });
    } else {
      const cci = dev / (0.015 * md);
      result.push({ cci: round(cci, decimals) });
    }
  }

  return result;
}

