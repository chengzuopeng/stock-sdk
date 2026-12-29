import type { RequestClient } from '../../core';
import type { HotBoardItem } from '../../types/sentiment';
import { HOT_LIST_URL, numberOrNull, parseHotList, textOrNull } from './parsers';

/** 获取同花顺热门概念或行业榜，保留同花顺板块代码和可选的关联 ETF。 */
export async function fetchHotBoards(
  client: RequestClient,
  type: HotBoardItem['type']
): Promise<HotBoardItem[]> {
  const url = `${HOT_LIST_URL}/plate?type=${type}`;
  const response = await client.get<unknown>(url, { provider: 'ths', responseType: 'json' });
  return parseHotList<HotBoardItem>(response, 'plate_list', url, ({ code, name, ...item }, raw) => ({
    ...item,
    boardCode: code,
    boardName: name,
    type,
    hotTag: textOrNull(raw.hot_tag),
    relatedEtfCode: textOrNull(raw.etf_product_id),
    relatedEtfName: textOrNull(raw.etf_name),
    relatedEtfChangePercent: numberOrNull(raw.etf_rise_and_fall),
  }));
}
