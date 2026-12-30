import {
  buildTimeMeta, InvalidArgumentError, MARKET_TZ, type RequestClient, SdkError, UpstreamEmptyError, UpstreamError,
} from '../../core';
import type { StockListingDate } from '../../types/reference';
import { fetchEastmoneyReport, parseReportDate } from './f10';

const MARKETS = new Map<string, StockListingDate['exchange']>([
  ['上海证券交易所', 'SSE'],
  ['深圳证券交易所', 'SZSE'],
  ['北京证券交易所', 'BSE'],
]);

/** 从东财 IPO 报表读取上市信息，保留历史上市日期。只传验证后的六位代码。 */
export async function fetchListingDates(
  client: RequestClient,
  code?: string
): Promise<StockListingDate[]> {
  if (code !== undefined && !/^\d{6}$/.test(code)) {
    throw new InvalidArgumentError('上市日期查询需要六位股票代码');
  }
  const rows = await fetchEastmoneyReport(client, {
    reportName: 'RPTA_APP_IPOAPPLY',
    columns: 'SECURITY_CODE,SECURITY_NAME,TRADE_MARKET,LISTING_DATE',
    sortColumns: 'APPLY_DATE,SECURITY_CODE',
    sortTypes: '-1,-1',
    // 不按申购日期截断，避免丢失老股。大页按实测值，若有多页仍按上游页数收全。
    filter: code ? `(SECURITY_CODE="${code}")` : '',
    pageSize: code ? '50' : '10000',
    quoteType: '0',
    source: 'WEB',
    client: 'WEB',
  });
  if (!code && !rows.length) throw new UpstreamEmptyError('东财上市日期名录为空', 'eastmoney');
  const seen = new Set<string>();
  return rows.map((row): StockListingDate => {
    const securityCode = row.SECURITY_CODE;
    const exchange = typeof row.TRADE_MARKET === 'string' ? MARKETS.get(row.TRADE_MARKET) : undefined;
    const listDate = parseReportDate(row.LISTING_DATE);
    if (typeof securityCode !== 'string' || !/^\d{6}$/.test(securityCode) || !exchange ||
        !('LISTING_DATE' in row) || (row.LISTING_DATE != null && !listDate)) {
      throw new SdkError({ code: 'PARSE_ERROR', provider: 'eastmoney', message: '东财上市日期记录格式异常' });
    }
    const key = `${exchange}:${securityCode}`;
    if ((code && securityCode !== code) || seen.has(key)) {
      throw new UpstreamError('东财上市日期返回错误的股票代码或重复记录', 'eastmoney');
    }
    seen.add(key);
    return {
      code: securityCode, exchange,
      name: typeof row.SECURITY_NAME === 'string' ? row.SECURITY_NAME.trim() || null : null,
      listDate,
      ...buildTimeMeta(listDate ?? '', MARKET_TZ.CN),
      source: 'eastmoney',
    };
  });
}
