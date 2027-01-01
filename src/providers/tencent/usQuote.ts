/**
 * 腾讯财经 - 美股行情
 */
import { RequestClient } from '../../core';
import type { USQuote } from '../../types';
import { tryToTencentSymbols } from '../../symbols';
import { parseUSQuote, filterTencentRows, US_QUOTE_MIN_FIELDS } from './parsers';

// 腾讯对同一股类可能使用 BRK.B 或 BRK-B。不要截掉股类本身。
function canonicalUsQuoteCode(code: string): string {
  return code.toUpperCase().replace(/^([A-Z]+)[.-]([A-Z])$/, '$1.$2');
}

/**
 * 获取美股行情
 * @param client 请求客户端
 * @param codes 美股代码数组，带不带 us 前缀均可（'BABA' / 'usAAPL'）。
 *   无法映射的代码跳过不报错。
 */
export async function getUSQuotes(
  client: RequestClient,
  codes: string[]
): Promise<USQuote[]> {
  if (!codes || codes.length === 0) {
    return [];
  }
  // R7-3: 归一替代无条件 `us${code}` 拼接（'usBABA' 不再被拼成 'ususBABA'）
  const { keys } = tryToTencentSymbols(codes, 'US');
  if (keys.length === 0) {
    return [];
  }
  const data = await client.getTencentQuote(keys.join(','));
  // 腾讯无匹配时会回 v_pv_none_match="1"，按 key 精确过滤
  const wanted = new Set(keys);
  const quotes: USQuote[] = [];
  for (const { key, fields } of filterTencentRows(data, wanted, US_QUOTE_MIN_FIELDS)) {
    const quote = parseUSQuote(fields);
    const symbol = key.slice(2);
    // 逐行核对请求键，防止串码。只在去掉交易所后缀后仍与请求匹配时才接受。
    const expected = canonicalUsQuoteCode(symbol);
    if (
      canonicalUsQuoteCode(quote.code) !== expected &&
      canonicalUsQuoteCode(quote.code.replace(/\.(OQ|N)$/i, '')) !== expected
    ) continue;
    quote.code = symbol;
    quotes.push(quote);
  }
  return quotes;
}
