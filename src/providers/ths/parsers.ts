import { SdkError, UpstreamEmptyError, UpstreamError, toFiniteNumberOrNull } from '../../core';

/** 同花顺热股、板块排行的公共服务地址。 */
export const HOT_LIST_URL = 'https://dq.10jqka.com.cn/fuyao/hot_list_data/out/hot_list/v1';

interface HotListRow {
  rank: number;
  code: string;
  name: string;
  changePercent: number | null;
  hotValue: number | null;
  source: 'ths';
}

/** 清洗同花顺榜单中的可选文本。 */
export function textOrNull(value: unknown): string | null {
  const text = typeof value === 'string' ? value.trim() : '';
  return text && text !== '-' && text !== '--' ? text : null;
}

/** 同花顺热度值和涨跌幅可能以数字或字符串返回。 */
export function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' || typeof value === 'string' ? toFiniteNumberOrNull(value) : null;
}

/** 验证同花顺榜单响应、名次和代码，并保留上游名次供分页使用。 */
export function parseHotList<T extends { rank: number }>(
  response: unknown,
  key: 'stock_list' | 'plate_list',
  url: string,
  map: (item: HotListRow, raw: Record<string, unknown>) => T
): T[] {
  const invalid = () => new SdkError({
    code: 'PARSE_ERROR', message: '同花顺热榜结构或排名异常', provider: 'ths', url,
  });
  if (!response || typeof response !== 'object' || !('status_code' in response)) throw invalid();
  if (response.status_code !== 0 && response.status_code !== '0') {
    const message = 'status_msg' in response && textOrNull(response.status_msg);
    throw new UpstreamError(message || '同花顺热榜查询失败', 'ths', url);
  }
  if (!('data' in response) || !response.data || typeof response.data !== 'object') throw invalid();
  const data = (response.data as Record<string, unknown>)[key];
  if (!Array.isArray(data)) throw invalid();
  if (!data.length) throw new UpstreamEmptyError('同花顺热榜为空', 'ths', url);
  const codes = new Set<string>();
  const ranks = new Set<number>();
  const rows = data.map((raw: Record<string, unknown>) => {
    const code = textOrNull(raw?.code);
    const name = textOrNull(raw?.name);
    const rank = numberOrNull(raw?.order);
    if (
      !code || !/^\d{6}$/.test(code) || !name || codes.has(code) ||
      rank === null || !Number.isInteger(rank) || rank < 1 || ranks.has(rank)
    ) throw invalid();
    codes.add(code);
    ranks.add(rank);
    return map({
      rank, code, name, changePercent: numberOrNull(raw.rise_and_fall),
      hotValue: numberOrNull(raw.rate), source: 'ths',
    }, raw);
  });
  return rows.sort((a, b) => a.rank - b.rank);
}
