import { toNumberSafe } from '@stock-sdk/core/core';
import { eastmoney } from '@stock-sdk/core/providers';
import type { SourceAdapter } from '@stock-sdk/core/router';
import { normalizeSymbol } from '@stock-sdk/core/symbols';
import type { DividendDetail } from '@stock-sdk/core/types';
import type { CorporateActionsOptions, DividendAction, RepurchaseAction, ShareChangeAction } from '../dataTypes';
import { isoDate } from '../dateRange';
import type { NodeHttpClient } from '../transport/nodeHttpClient';
import { fetchEastmoneyF10 } from './eastmoneyF10';

export interface ActionInput {
  symbol: string;
  options: CorporateActionsOptions;
}

const BUYBACK_STATUS: Readonly<Record<string, string>> = {
  '001': '董事会预案', '002': '股东大会通过', '003': '股东大会否决',
  '004': '实施中', '005': '停止实施', '006': '完成实施',
};

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function isCnEquity(symbol: string): boolean {
  return /^\d{6}\.(SH|SZ|BJ)$/.test(symbol);
}

/** Reuse the dividend sources with the standard corporate action schema. */
export function createDividendActionAdapter(adapter: SourceAdapter<{ symbol: string }, DividendDetail[]>): SourceAdapter<ActionInput, DividendAction[]> {
  return {
    ...adapter,
    id: `${adapter.provider}:corporate.actions.dividend`, capability: 'corporate.actions.dividend',
    providedFields: new Set(['cashPerShare', 'stockPerShare', 'effectiveDate', 'announcementDate', 'recordDate', 'paymentDate']),
    async fetch(input, context) {
      const { symbol } = input;
      const rows = await adapter.fetch(input, context);
      return rows.map((row) => ({
        type: 'dividend', symbol, code: row.code, name: row.name, source: adapter.provider,
        announcementDate: row.disclosureDate ?? row.noticeDate ?? row.planNoticeDate,
        effectiveDate: row.exDividendDate, recordDate: row.equityRecordDate,
        paymentDate: adapter.provider === 'sina' ? null : row.payDate,
        cashPerShare: row.dividendPerShare ?? null,
        stockPerShare: row.assignTransferRatio !== null && row.shareUnit ? row.assignTransferRatio / row.shareUnit : null,
        currency: row.currency ?? null, status: row.assignProgress,
      }));
    },
  };
}

async function fetchBuybacks(client: NodeHttpClient, symbol: string): Promise<RepurchaseAction[]> {
  const { code } = normalizeSymbol(symbol, { market: 'CN' });
  const { data } = await eastmoney.fetchDatacenter(client, {
    reportName: 'RPTA_WEB_GETHGLIST_NEW', filter: `(DIM_SCODE="${code}")`,
    sortColumns: 'UPD,DIM_DATE,DIM_SCODE', sortTypes: '-1,-1,-1',
  }, (row) => row);
  return data.filter((row) => row.DIM_SCODE === code).map((row) => {
    const status = text(row.REPURPROGRESS);
    const implemented = status === '004' || status === '005' || status === '006';
    return {
      type: 'repurchase', symbol, code, name: text(row.SECURITYSHORTNAME) ?? '', source: 'eastmoney',
      announcementDate: isoDate(text(row.UPDATEDATE)?.slice(0, 10)),
      effectiveDate: isoDate(text(row.DIM_TRADEDATE)?.slice(0, 10)),
      status: status && (BUYBACK_STATUS[status] ?? status),
      shares: implemented ? toNumberSafe(row.REPURNUM) : null,
      amount: implemented ? toNumberSafe(row.REPURAMOUNT) : null, currency: 'CNY',
    };
  });
}

async function fetchShareChanges(client: NodeHttpClient, symbol: string): Promise<ShareChangeAction[]> {
  const { code } = normalizeSymbol(symbol, { market: 'CN' });
  const rows = await fetchEastmoneyF10(client, {
    reportName: 'RPT_F10_EH_EQUITY', columns: 'SECUCODE,SECURITY_CODE,END_DATE,TOTAL_SHARES,CHANGE_REASON',
    filter: `(SECUCODE="${symbol}")`, sortTypes: '-1', sortColumns: 'END_DATE', source: 'HSF10',
  });
  const byDate = new Map<string, ShareChangeAction>();
  for (const row of rows) {
    const effectiveDate = isoDate(text(row.END_DATE)?.slice(0, 10));
    const totalShares = toNumberSafe(row.TOTAL_SHARES);
    if (row.SECUCODE !== symbol || !effectiveDate || totalShares === null || byDate.has(effectiveDate)) continue;
    byDate.set(effectiveDate, {
      type: 'shareChange', code, symbol, name: '', source: 'eastmoney',
      announcementDate: null, effectiveDate, totalShares, previousShares: null, reason: text(row.CHANGE_REASON),
    });
  }
  const result = [...byDate.values()].sort((a, b) => (b.effectiveDate ?? '').localeCompare(a.effectiveDate ?? ''));
  return result.map((row, index) => ({ ...row, previousShares: result[index + 1]?.totalShares ?? null }));
}

/** Buyback stages and share-capital records from Eastmoney disclosure reports. */
export function createAdditionalActionAdapters(client: NodeHttpClient): SourceAdapter<unknown, unknown>[] {
  const buybacks: SourceAdapter<ActionInput, RepurchaseAction[]> = {
    id: 'eastmoney:corporate.actions.repurchase', capability: 'corporate.actions.repurchase', provider: 'eastmoney', priority: 10,
    providedFields: new Set(['announcementDate', 'effectiveDate', 'shares', 'amount', 'status']),
    supports: ({ symbol }) => isCnEquity(symbol), fetch: ({ symbol }) => fetchBuybacks(client, symbol),
  };
  const capital: SourceAdapter<ActionInput, ShareChangeAction[]> = {
    id: 'eastmoney:corporate.actions.shareChange', capability: 'corporate.actions.shareChange', provider: 'eastmoney', priority: 10,
    providedFields: new Set(['effectiveDate', 'totalShares', 'previousShares', 'reason']),
    supports: ({ symbol }) => isCnEquity(symbol), fetch: ({ symbol }) => fetchShareChanges(client, symbol),
  };
  return [buybacks, capital] as SourceAdapter<unknown, unknown>[];
}
