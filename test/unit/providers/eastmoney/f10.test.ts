import { describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '../../../mocks/server';
import { inferProviderFromUrl, RequestClient } from '../../../../src/core';
import { fetchEastmoneyF10, parseReportDate } from '../../../../src/providers/eastmoney/f10';
import { normalizeResearchStock } from '../../../../src/sdk/researchUtils';

const url = 'https://datacenter.eastmoney.com/securities/api/data/v1/get';
const client = new RequestClient({ retry: { maxRetries: 0 } });
const query = { reportName: 'RPT_F10_EH_EQUITY', pageSize: '1' };
// 美的集团 000333.SZ 实测日期，缩小页大小以覆盖中间页故障。
const dates = ['2026-12-10', '2025-07-23', '2025-07-22'];
function reportPage(page: number) {
  return { pages: 3, count: 3, data: [{ SECUCODE: '000333.SZ', END_DATE: dates[page - 1] + ' 00:00:00' }] };
}

describe('F10 报表完整性', () => {
  it('按页码合并，不依赖并发完成顺序', async () => {
    server.use(http.get(url, ({ request }) => {
      const page = Number(new URL(request.url).searchParams.get('pageNumber'));
      return HttpResponse.json({ success: true, code: 0, result: reportPage(page) });
    }));
    const rows = await fetchEastmoneyF10(client, query);
    expect(rows.map(r => parseReportDate(r.END_DATE))).toEqual(dates);
  });

  it.each([
    { success: false, code: 9201, result: null },
    { success: true, code: 0, result: { ...reportPage(2), data: [] } },
    { success: true, code: 0, result: { ...reportPage(2), pages: 2 } },
    { success: true, code: 0, result: { ...reportPage(2), count: 4 } },
  ])('第 2 页损坏不能返回截断的历史 %#', async bad => {
    server.use(http.get(url, ({ request }) => {
      const page = Number(new URL(request.url).searchParams.get('pageNumber'));
      return HttpResponse.json(page === 2 ? bad : { success: true, code: 0, result: reportPage(page) });
    }));
    await expect(fetchEastmoneyF10(client, query)).rejects.toMatchObject({
      code: 'UPSTREAM_ERROR', details: { page: 2 },
    });
  });

  it('首屏 9201 是空记录，9501 是查询条件错误', async () => {
    server.use(http.get(url, () => HttpResponse.json({ success: false, code: 9201, result: null })));
    await expect(fetchEastmoneyF10(client, query)).resolves.toEqual([]);
    server.use(http.get(url, () => HttpResponse.json({ success: false, code: 9501, result: null })));
    await expect(fetchEastmoneyF10(client, query)).rejects.toMatchObject({
      code: 'UPSTREAM_ERROR', details: { upstreamCode: 9501 },
    });
  });

  it('拒绝总条数不符的末页', async () => {
    server.use(http.get(url, () => HttpResponse.json({ success: true, code: 0, result: { ...reportPage(1), pages: 1 } })));
    await expect(fetchEastmoneyF10(client, query)).rejects.toMatchObject({ code: 'UPSTREAM_ERROR' });
  });

  it('只识别实际使用的同花顺主机', () => {
    for (const label of ['basic', 'dq']) {
      expect(inferProviderFromUrl('https://' + label + '.10jqka.com.cn/')).toBe('ths');
    }
    expect(inferProviderFromUrl('https://dq.10jqka.com.cn.example.org/')).toBe('unknown');
  });

  it('校验闰日和非法日期', () => {
    expect(parseReportDate('2024-02-29 00:00:00')).toBe('2024-02-29');
    expect(parseReportDate('2025-02-29')).toBeNull();
    expect(parseReportDate('2024-02-29x')).toBeNull();
  });

  it.each(['sh000001', 'sz600519', 'sh512880', 'hk00700', 'AAPL', 'BK0830'])('不把 %s 当成 A 股', (value) => {
    expect(() => normalizeResearchStock(value)).toThrow();
  });
});
