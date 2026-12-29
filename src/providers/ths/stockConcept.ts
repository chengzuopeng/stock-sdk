import { decodeGBK, InvalidArgumentError, SdkError, type RequestClient } from '../../core';
import type { StockConcept } from '../../types/board';

const ENTITIES: Record<string, string> = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
};

function plainText(html: string): string {
  return html.replace(/<[^>]*>/g, '').replace(/&(nbsp|amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);/gi, (all, key: string) => {
    if (key[0] !== '#') return ENTITIES[key.toLowerCase()];
    const n = key[1].toLowerCase() === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1));
    return n <= 0x10ffff ? String.fromCodePoint(n) : all;
  }).replace(/\s+/g, ' ').trim();
}

/** 读取同花顺 F10 的全部概念表格。仅解析文本，不执行页面脚本。 */
export async function fetchThsStockConcepts(client: RequestClient, code: string): Promise<StockConcept[]> {
  if (!/^\d{6}$/.test(code)) throw new InvalidArgumentError('同花顺概念查询需要六位 A 股代码');
  const url = `https://basic.10jqka.com.cn/${code}/concept.html`;
  const buffer = await client.get<ArrayBuffer>(url, {
    provider: 'ths', responseType: 'arraybuffer',
  });
  const html = decodeGBK(buffer);
  const invalid = () => new SdkError({
    code: 'PARSE_ERROR', message: '无法识别同花顺概念表格', provider: 'ths', url,
  });
  const concepts: StockConcept[] = [];
  let found = false;
  for (const table of html.matchAll(/<table\b[^>]*\sclass=["'][^"']*\bgnContent\b[^"']*["'][^>]*>([\s\S]*?)<\/table>/gi)) {
    found = true;
    const body = /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i.exec(table[1])?.[1];
    if (body === undefined) throw invalid();
    const rows = [...body.matchAll(/<tr\b([^>]*)>([\s\S]*?)<\/tr>/gi)];
    if (rows.length % 2 !== 0) throw invalid();
    for (let i = 0; i < rows.length; i += 2) {
      const cells = [...rows[i][2].matchAll(/<td\b([^>]*)>([\s\S]*?)<\/td>/gi)];
      // 主表为四列，另有新兴及其他概念表（三列，cid 不能当作 clid）。
      const title = cells[1];
      if (cells.length < 3 || !/\b(?:gnName|gnStockList)\b/.test(title[1]) ||
          !/\bextend_content\b/.test(rows[i + 1][1])) throw invalid();
      const name = plainText(title[2]);
      if (!name || name.includes('\ufffd')) throw invalid();
      const conceptCode = /\bclid=["'](\d+)["']/i.exec(title[1])?.[1] ?? null;
      // 短理由没有“展开”内容，需回读摘要列。长理由始终优先完整文本。
      const full = plainText(rows[i + 1][2]);
      const summary = cells[cells.length - 1][2].replace(/<span\b[^>]*retractCon[^>]*>[\s\S]*?<\/span>/gi, '');
      concepts.push({
        code, conceptCode, name, reason: full || plainText(summary) || null,
        rank: null, isPrecise: null, source: 'ths',
      });
    }
  }
  if (!found) throw invalid();
  return concepts;
}
