import {
  buildTimeMeta, InvalidArgumentError, MARKET_TZ, type RequestClient, SdkError, toFiniteNumberOrNull, UpstreamError,
} from '../../core';
import type { ShareCapitalRecord } from '../../types/reference';
import { fetchEastmoneyF10, parseReportDate } from './f10';

function shares(value: unknown): number | null {
  return typeof value === 'number' || typeof value === 'string' ? toFiniteNumberOrNull(value) : null;
}

/** 查询已归一为 SECUCODE（如 000333.SZ）的完整股本历史，最新在前。 */
export async function fetchShareCapital(
  client: RequestClient,
  symbol: string,
  signal?: AbortSignal
): Promise<ShareCapitalRecord[]> {
  if (!/^\d{6}\.(SH|SZ|BJ)$/.test(symbol)) {
    throw new InvalidArgumentError('股本历史查询需要带交易所后缀的 A 股代码');
  }
  const rows = await fetchEastmoneyF10(client, {
    reportName: 'RPT_F10_EH_EQUITY',
    columns: 'SECUCODE,SECURITY_CODE,END_DATE,TOTAL_SHARES,LIMITED_SHARES,UNLIMITED_SHARES,LISTED_A_SHARES,FREE_SHARES,CHANGE_REASON',
    filter: `(SECUCODE="${symbol}")`,
    sortColumns: 'END_DATE',
    sortTypes: '-1',
    source: 'HSF10',
    pageSize: '200',
  }, signal);
  const code = symbol.slice(0, 6);
  const dates = new Set<string>();
  const records = rows.map((row): ShareCapitalRecord => {
    const date = parseReportDate(row.END_DATE);
    if (!date || !('TOTAL_SHARES' in row) || typeof row.SECUCODE !== 'string') {
      throw new SdkError({ code: 'PARSE_ERROR', provider: 'eastmoney', message: '东财股本历史记录格式异常' });
    }
    if (row.SECUCODE !== symbol || (row.SECURITY_CODE != null && row.SECURITY_CODE !== code) || dates.has(date)) {
      throw new UpstreamError('东财股本历史返回错误的标的或重复日期', 'eastmoney');
    }
    dates.add(date);
    return {
      code, date, ...buildTimeMeta(date, MARKET_TZ.CN),
      totalShares: shares(row.TOTAL_SHARES),
      limitedShares: shares(row.LIMITED_SHARES),
      unlimitedShares: shares(row.UNLIMITED_SHARES),
      listedAShares: shares(row.LISTED_A_SHARES),
      freeShares: shares(row.FREE_SHARES),
      changeReason: typeof row.CHANGE_REASON === 'string' ? row.CHANGE_REASON.trim() || null : null,
      source: 'eastmoney',
    };
  });
  return records.sort((a, b) => b.date.localeCompare(a.date));
}
