import { UpstreamError } from '@stock-sdk/core/core';
import type { NodeHttpClient } from '../transport/nodeHttpClient';

const F10_URL = 'https://datacenter.eastmoney.com/securities/api/data/v1/get';

/** Fetch F10 report rows, requiring each advertised page to be available. */
export async function fetchEastmoneyF10(client: NodeHttpClient, params: Record<string, string>): Promise<Record<string, unknown>[]> {
  const query = new URLSearchParams({ client: 'PC', pageSize: '500', ...params });
  const rows: Record<string, unknown>[] = [];
  for (let page = 1; page <= 50; page++) {
    query.set('pageNumber', String(page));
    const response = await client.get<{
      code?: number;
      result?: { data?: Record<string, unknown>[]; pages?: number } | null;
    }>(`${F10_URL}?${query}`, { responseType: 'json', provider: 'eastmoney', hostFallback: false });
    const result = response?.result;
    if (!Array.isArray(result?.data)) {
      if (page === 1 && response?.code === 0 && result === null) return [];
      throw new UpstreamError(`Eastmoney F10 report ${params.reportName} returned an invalid page`, 'eastmoney', F10_URL);
    }
    rows.push(...result.data);
    if (page >= (result.pages ?? 1)) return rows;
    if (result.data.length === 0) break;
  }
  throw new UpstreamError(`Eastmoney F10 report ${params.reportName} is incomplete`, 'eastmoney', F10_URL);
}
