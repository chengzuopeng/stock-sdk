import { UpstreamError } from '@stock-sdk/core/core';
import type { NodeHttpClient } from '../transport/nodeHttpClient';

const API_URL = 'https://api.tushare.pro';
const MAX_PAGES = 30;

interface TushareResponse {
  code?: number;
  data?: { fields?: string[]; items?: unknown[][]; has_more?: boolean } | null;
}

/** Opt-in credentials for Tushare Pro. */
export interface TushareOptions {
  token: string;
}

/** Authenticated Tushare table queries with column-oriented responses. */
export class TushareClient {
  constructor(private readonly client: NodeHttpClient, private readonly token: string) {}

  async query(apiName: string, params: Record<string, string>, fields: readonly string[]): Promise<Record<string, unknown>[]> {
    const rows: Record<string, unknown>[] = [];
    const firstRows = new Set<string>();
    for (let page = 0; page < MAX_PAGES; page++) {
      const response = await this.client.post<TushareResponse>(API_URL, {
        api_name: apiName, token: this.token,
        params: page === 0 ? params : { ...params, offset: rows.length }, fields: fields.join(','),
      }, { responseType: 'json', provider: 'tushare', redirect: 'error' });
      if (response?.code !== 0) {
        const code = typeof response?.code === 'number' ? response.code : 'unknown';
        throw new UpstreamError(`Tushare ${apiName} rejected the request (code ${code})`, 'tushare', API_URL);
      }
      const columns = response.data?.fields;
      const entries = response.data?.items;
      if (!Array.isArray(columns) || !Array.isArray(entries) || (entries.length > 0 && fields.some((field) => !columns.includes(field))) ||
          entries.some((row) => !Array.isArray(row) || row.length !== columns.length)) {
        throw new UpstreamError(`Tushare ${apiName} returned an invalid table`, 'tushare', API_URL);
      }
      if (entries.length === 0 && (page !== 0 || response.data?.has_more)) break;
      const firstRow = JSON.stringify(entries[0] ?? null);
      if (firstRows.has(firstRow)) throw new UpstreamError(`Tushare ${apiName} pagination did not advance`, 'tushare', API_URL);
      firstRows.add(firstRow);
      for (const entry of entries) {
        rows.push(Object.fromEntries(columns.map((column, index) => [column, entry[index]])));
      }
      if (!response.data?.has_more) return rows;
    }
    throw new UpstreamError(`Tushare ${apiName} returned an incomplete table`, 'tushare', API_URL);
  }
}
