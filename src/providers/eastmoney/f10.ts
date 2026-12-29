import { EM_DATACENTER_URL, type RequestClient, UpstreamError } from '../../core';
import { fetchPagesInWaves } from './utils';

const F10_URL = 'https://datacenter.eastmoney.com/securities/api/data/v1/get';
const MAX_PAGES = 50;

interface ReportPage {
  code?: number;
  success?: boolean;
  result?: { data?: Record<string, unknown>[]; pages?: number; count?: number } | null;
}

/** 只接受东财返回的实际日历日期或零点时间戳，不把无效日期滚动到下月。 */
export function parseReportDate(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?: 00:00:00)?$/.test(value)) return null;
  const day = value.slice(0, 10);
  const date = new Date(day);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day ? day : null;
}

// 与允许截断的排行不同，证券资料必须读完上游声明的每一页才可缓存。
async function readReport(
  url: string,
  client: RequestClient,
  params: Record<string, string>,
  signal?: AbortSignal
): Promise<Record<string, unknown>[]> {
  const query = new URLSearchParams({ client: 'PC', pageSize: '500', ...params });
  const invalid = (page: number, upstreamCode?: number) => new UpstreamError(
    `Eastmoney report ${params.reportName} returned an invalid or incomplete page`,
    'eastmoney', url, { page, upstreamCode }
  );
  async function readPage(page: number) {
    const search = new URLSearchParams(query);
    search.set('pageNumber', String(page));
    const response = await client.get<ReportPage>(`${url}?${search}`, {
      responseType: 'json', provider: 'eastmoney', hostFallback: false, signal,
    });
    const result = response?.result;
    if (page === 1 && result === null && (response.code === 9201 || response.code === 0)) {
      return { data: [], pages: 1, count: 0 };
    }
    if (response?.success === false || (response?.code != null && response.code !== 0) ||
        !Array.isArray(result?.data) || result.data.some(row => !row || typeof row !== 'object' || Array.isArray(row))) {
      throw invalid(page, response?.code);
    }
    const pages = result.pages ?? 1;
    const count = result.count;
    if (!Number.isSafeInteger(pages) || pages < 1 || pages > MAX_PAGES ||
        (count !== undefined && (!Number.isSafeInteger(count) || count < 0)) ||
        (!result.data.length && (pages > 1 || page > 1))) throw invalid(page);
    return { data: result.data, pages, count };
  }

  const first = await readPage(1);
  const rest = await fetchPagesInWaves(2, first.pages, 2, async page => {
    const next = await readPage(page);
    if (next.pages !== first.pages || next.count !== first.count) throw invalid(page);
    return { value: next.data };
  });
  const rows = first.data.concat(...rest);
  if (first.count !== undefined && first.count !== rows.length) throw invalid(first.pages);
  return rows;
}

/** 完整读取东财证券 F10 分页报表。 */
export function fetchEastmoneyF10(client: RequestClient, params: Record<string, string>, signal?: AbortSignal) {
  return readReport(F10_URL, client, params, signal);
}

/** 完整读取东财数据中心证券资料，包含业务错误与完整性校验。 */
export function fetchEastmoneyReport(client: RequestClient, params: Record<string, string>, signal?: AbortSignal) {
  return readReport(EM_DATACENTER_URL, client, params, signal);
}
