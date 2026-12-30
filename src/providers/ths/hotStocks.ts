import type { RequestClient } from '../../core';
import type { HotStockItem } from '../../types/sentiment';
import { HOT_LIST_URL, parseHotList, textOrNull } from './parsers';

/** 获取同花顺 A 股小时热股榜，保留上游的分析原文供调用方按需选择。 */
export async function fetchHotStocks(client: RequestClient): Promise<HotStockItem[]> {
  const url = `${HOT_LIST_URL}/stock?stock_type=a&type=hour&list_type=normal`;
  const response = await client.get<unknown>(url, { provider: 'ths', responseType: 'json' });
  return parseHotList<HotStockItem>(response, 'stock_list', url, (item, raw) => {
    const tag = raw.tag as { concept_tag?: unknown; popularity_tag?: unknown } | null;
    return {
      ...item,
      popularityTag: textOrNull(tag?.popularity_tag),
      conceptTags: Array.isArray(tag?.concept_tag)
        ? tag.concept_tag.map(textOrNull).filter((name): name is string => name !== null)
        : [],
      analysis: textOrNull(raw.analyse),
    };
  });
}
