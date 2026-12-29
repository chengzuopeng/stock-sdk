import type { MACDResult } from './types';

// 同一进程的 ESM、CJS 和不同子路径共享标识。只在舍入丢失方向时记录，
// 不改变公开字段、枚举或 JSON。外部输入仍可用柱值区分舍入后相等的两线。
const side = Symbol.for('stock-sdk.macd.side');

/** 读取 DIF 相对 DEA 的方向；未完成预热时不判断交叉。 */
export function macdSide(row?: MACDResult): number | null {
  if (row?.dif == null || row.dea == null) return null;
  if (row.dif !== row.dea) return Math.sign(row.dif - row.dea);
  if (row.macd) return Math.sign(row.macd);
  return (row as MACDResult & { [side]?: number })[side] ?? 0;
}

/** 两线及柱均无法区分方向时，保留未舍入的比较结果，忽略 EMA 的浮点噪声。 */
export function retainMacdSide(row: MACDResult, delta: number, scale: number): void {
  if (row.dif === row.dea && row.macd === 0 && Math.abs(delta) > 1e-14 * scale) {
    Object.defineProperty(row, side, { value: Math.sign(delta) });
  }
}
