import { OHLCV, CCIOptions, CCIResult } from './types';
import { round } from './round';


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
  // 2) 均值若改 rolling，累计的舍入残差不再受当前窗口约束，会越出下面平段
  //    判定的相对容差：近乎全等的窗口被判成非平段，cci 翻成 ±66.67 的纯噪声。
  //    收益（省一半内循环常数）配不上这个正确性代价，不改。
  for (let i = 0; i < data.length; i++) {
    if (i < period - 1) {
      result.push({ cci: null });
      continue;
    }

    // 计算 TP 的 N 日简单移动平均
    let sum = 0;
    let count = 0;
    for (let j = i - period + 1; j <= i; j++) {
      if (tp[j] !== null) {
        sum += tp[j]!;
        count++;
      }
    }

    if (count !== period || tp[i] === null) {
      result.push({ cci: null });
      continue;
    }

    const ma = sum / period;

    // 计算平均绝对偏差 MD
    let mdSum = 0;
    let flat = true;
    for (let j = i - period + 1; j <= i; j++) {
      mdSum += Math.abs(tp[j]! - ma);
      if (tp[j] !== tp[i]) flat = false;
    }
    const md = mdSum / period;

    // 计算 CCI
    // 平段不能靠 `md === 0` 判定：全等窗口的均值未必恰好等于该价格（14 个 10.1
    // 求和再除以 14 得 10.099999999999998），md 只剩舍入残差，照常相除会得到
    // ±66.667 的噪声。窗口内 TP 逐根相同直接判平（残差随周期增长，长周期下
    // 容差兜不住）；相对于均值的容差（与 TA-Lib 的 CCI 相同）再兜住只差舍入
    // 误差的窗口，末项防 0.015·md 下溢为 0。
    const dev = tp[i]! - ma;
    const flatBand = 1e-14 * Math.abs(ma);
    if (flat || Math.abs(dev) <= flatBand || md <= flatBand || 0.015 * md === 0) {
      result.push({ cci: 0 });
    } else {
      const cci = dev / (0.015 * md);
      result.push({ cci: round(cci, decimals) });
    }
  }

  return result;
}

