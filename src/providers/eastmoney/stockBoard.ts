import { InvalidArgumentError, SdkError, toFiniteNumberOrNull, type RequestClient } from '../../core';
import type { StockBoard } from '../../types/board';
import { fetchEastmoneyF10 } from './f10';

/** 同一行东财 F10 数据供板块归属和精准概念共用。 */
export interface StockBoardDetail {
  symbol: string;
  board: StockBoard;
  reason: string | null;
}

const COLUMNS = [
  'SECUCODE', 'SECURITY_CODE', 'SECURITY_NAME_ABBR', 'BOARD_CODE', 'NEW_BOARD_CODE',
  'BOARD_NAME', 'BOARD_TYPE', 'SELECTED_BOARD_REASON', 'IS_PRECISE', 'BOARD_RANK',
].join(',');

function text(value: unknown): string | null {
  return typeof value === 'string' ? value.trim() || null : null;
}

function parseBoard(row: Record<string, unknown>, symbol: string): StockBoardDetail {
  const name = text(row.SECURITY_NAME_ABBR);
  const boardName = text(row.BOARD_NAME);
  const rawCode = String(row.BOARD_CODE ?? '');
  const boardCode = text(row.NEW_BOARD_CODE) ??
    (/^\d+$/.test(rawCode) ? 'BK' + rawCode.padStart(4, '0') : null);
  if (!name || !boardName || !boardCode || !/^BK\d+$/.test(boardCode) || row.SECURITY_CODE !== symbol.slice(0, 6)) {
    throw new SdkError({
      code: 'PARSE_ERROR', provider: 'eastmoney', message: '个股板块记录缺少有效的股票或板块信息',
    });
  }
  const rawType = text(row.BOARD_TYPE);
  const precise = String(row.IS_PRECISE);
  const isPrecise = precise === '1' ? true : precise === '0' ? false : null;
  let type: StockBoard['type'] = 'other';
  if (rawType === '行业') type = 'industry';
  else if (rawType === '地域' || (rawType === '板块' && boardName.endsWith('板块'))) type = 'region';
  else if (rawType === '概念' || isPrecise) type = 'concept';

  const rank = row.BOARD_RANK;
  return {
    symbol,
    board: {
      code: row.SECURITY_CODE, name, boardCode, boardName, type, rawType, isPrecise,
      rank: typeof rank === 'string' || typeof rank === 'number' ? toFiniteNumberOrNull(rank) : null,
      source: 'eastmoney',
    },
    reason: text(row.SELECTED_BOARD_REASON),
  };
}

/** 查询一组已规范化的 A 股代码（000001.SZ 等）对应的全部板块及入选理由。 */
export async function fetchStockBoardDetails(
  client: RequestClient,
  symbols: string[]
): Promise<StockBoardDetail[]> {
  if (!symbols.length) return [];
  if (symbols.some((symbol) => !/^\d{6}\.(SH|SZ|BJ)$/.test(symbol))) {
    throw new InvalidArgumentError('F10 板块查询需要带交易所后缀的 A 股代码');
  }
  const filter = symbols.length === 1
    ? `(SECUCODE="${symbols[0]}")`
    : `(SECUCODE in (${symbols.map((symbol) => `"${symbol}"`).join(',')}))`;
  const rows = await fetchEastmoneyF10(client, {
    reportName: 'RPT_F10_CORETHEME_BOARDTYPE',
    columns: COLUMNS,
    filter,
    sortTypes: '1',
    sortColumns: 'BOARD_RANK',
    source: 'HSF10',
  });
  const requested = new Set(symbols);
  const seen = new Set<string>();
  return rows.map((row) => {
    const symbol = text(row.SECUCODE);
    if (!symbol || !requested.has(symbol)) {
      throw new SdkError({ code: 'PARSE_ERROR', provider: 'eastmoney', message: 'F10 板块响应与请求股票不匹配' });
    }
    const detail = parseBoard(row, symbol);
    const key = symbol + ':' + detail.board.boardCode;
    if (seen.has(key)) {
      throw new SdkError({
        code: 'UPSTREAM_ERROR', provider: 'eastmoney', message: '个股板块响应存在重复记录',
      });
    }
    seen.add(key);
    return detail;
  });
}
