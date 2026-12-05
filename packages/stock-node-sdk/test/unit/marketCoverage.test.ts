import { HttpResponse, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { server } from '../../../core/test/mocks/server';
import { StockNodeSDK } from '../../src/sdk';

const createSdk = () => new StockNodeSDK({ retry: { maxRetries: 0 } });
const NASDAQ_INFO = 'https://api.nasdaq.com/api/quote/:code/info';
const CNBC_QUOTE = 'https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol';

describe('Quote coverage', () => {
  it('fills only missing symbols from the next source and traces each symbol', async () => {
    const seen: string[] = [];
    server.use(
      http.get(NASDAQ_INFO, ({ params }) => HttpResponse.json({ data: params.code === 'AAPL' ? {
        symbol: 'AAPL', companyName: 'Apple Inc. Common Stock', primaryData: {
          lastSalePrice: '$354.00', netChange: '+4.92', percentageChange: '+1.41%',
          lastTradeTimestamp: 'Nov 24, 2026 4:00 PM ET', volume: '39,768,376',
        },
      } : null })),
      http.get(CNBC_QUOTE, ({ request }) => {
        seen.push(new URL(request.url).searchParams.get('symbols') ?? '');
        return HttpResponse.json({ FormattedQuoteResult: { FormattedQuote: [{
          symbol: 'MSFT', name: 'Microsoft Corporation', last: '420.40', previous_day_closing: '419.00',
          change: '1.40', change_pct: '0.33%', volume: '10,000', last_time: '2026-11-24T16:00:00-0500',
        }] } });
      }),
    );
    const sdk = createSdk();
    const { data, trace } = await sdk.withMeta(() => sdk.quotes.us(['MSFT', '105.AAPL', 'AAPL', 'MISSING'], { source: ['nasdaq', 'cnbc'] }));
    expect(data.map(({ code, source }) => [code, source])).toEqual([['MSFT', 'cnbc'], ['AAPL', 'nasdaq']]);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toContain('MSFT');
    expect(seen[0]).toContain('MISSING');
    expect(seen[0]).not.toContain('AAPL');
    const timestamp = Date.parse('2026-11-24T21:00:00Z');
    expect(trace).toMatchObject({ selectedProvider: 'nasdaq', degraded: true, coverage: {
      quotes: [{ provider: 'cnbc', symbol: 'MSFT', timestamp }, { provider: 'nasdaq', symbol: '105.AAPL', timestamp }],
      missingSymbols: ['MISSING'],
    } });
  });

  it('validates requiredFields for each row and honors a forced source', async () => {
    const sdk = createSdk();
    let asked: string[] = [];
    sdk.registerAdapter({
      id: 'testFirst:quotes.us', capability: 'quotes.us', provider: 'testFirst', priority: 1,
      providedFields: new Set(['volume']), supports: () => true,
      fetch: async () => [{ code: 'AAPL', price: 349, volume: 0 }, { code: 'MSFT', price: 420, volume: null }],
    });
    sdk.registerAdapter({
      id: 'testSecond:quotes.us', capability: 'quotes.us', provider: 'testSecond', priority: 2,
      providedFields: new Set(['volume']), supports: () => true,
      fetch: async ({ codes }: { codes: string[] }) => {
        asked = codes;
        return [{ code: 'AAPL', price: 350, volume: 100 }, { code: 'MSFT', price: 421, volume: 10 }];
      },
    });
    const fields = { requiredFields: ['volume'] };
    const forced = await sdk.withMeta(() => sdk.quotes.us(['AAPL', 'MSFT'], { ...fields, source: 'testFirst' }));
    expect(forced.data.map((row) => row.code)).toEqual(['AAPL']);
    expect(forced.trace?.coverage?.missingSymbols).toEqual(['MSFT']);
    const result = await sdk.quotes.us(['AAPL', 'MSFT'], { ...fields, source: ['testFirst', 'testSecond'] });
    expect(asked).toEqual(['MSFT']);
    expect(result.map((row) => row.price)).toEqual([349, 421]);
  });

  it('retains Tencent realtime HK quotes if the delayed backup fails', async () => {
    const fields = Array<string>(50).fill('0');
    [fields[1], fields[2], fields[3], fields[30]] = ['Tencent', '00700', '352.10', '20261124160000'];
    server.use(
      http.get('https://qt.gtimg.cn/*', ({ request }) => {
        const codes = new URL(request.url).searchParams.get('q');
        return codes?.includes('r_hk00700') ? HttpResponse.text(`v_r_hk00700="${fields.join('~')}";`) : new HttpResponse(null, { status: 503 });
      }),
      http.get(/https:\/\/(?:\d+\.)?push2(?:delay)?\.eastmoney\.com\/api\/qt\/ulist\.np\/get/, ({ request }) => {
        expect(new URL(request.url).searchParams.get('secids')).toBe('116.09988');
        return HttpResponse.json({ data: { diff: [{ f12: '09988', f13: 116, f14: 'Alibaba', f2: 155.10 }] } });
      }),
    );
    const sdk = createSdk();
    const { data, trace } = await sdk.withMeta(() => sdk.quotes.hk(['00700', '09988']));
    expect(data.map(({ code, source }) => [code, source])).toEqual([['00700', 'tencent'], ['09988', 'eastmoney']]);
    expect(trace?.coverage?.missingSymbols).toEqual([]);
  });

  it('distinguishes overlapping A-share codes by exchange and reports chunk progress', async () => {
    const sdk = createSdk();
    const onProgress = vi.fn();
    sdk.registerAdapter({
      id: 'test:quotes.cn', capability: 'quotes.cn', provider: 'test', priority: 1,
      providedFields: new Set(), supports: () => true,
      fetch: async ({ codes }: { codes: string[] }) => codes.map((code) => ({
        marketId: code.startsWith('sh') ? '1' : '51', code: '000001', price: code.startsWith('sh') ? 3300 : 13,
      })),
    });
    const data = await sdk.batch.byCodes(['sh000001', 'sz000001', '000001.SZ'], { batchSize: 1, concurrency: 1, onProgress }, { source: 'test' });
    expect(data.map((row) => row.price)).toEqual([3300, 13]);
    expect(onProgress.mock.calls).toEqual([[1, 2], [2, 2]]);
  });
});

describe('Exchange sessions', () => {
  it('uses NYSE holidays and Eastern offsets, including early closes and DST', async () => {
    const sdk = createSdk();
    const [holiday, early, weekend] = await sdk.calendar.sessions({ market: 'US', startDate: '2026-11-26', endDate: '2026-11-28' });
    expect(holiday).toMatchObject({ kind: 'closed', periods: [], source: 'nyse' });
    expect(early).toMatchObject({ kind: 'half_day', periods: [{ open: '09:30', close: '13:00',
      openTimestamp: Date.parse('2026-11-27T14:30:00Z'), closeTimestamp: Date.parse('2026-11-27T18:00:00Z') }] });
    expect(weekend.kind).toBe('closed');
    expect(sdk.calendar.marketStatus('US', new Date('2026-11-26T17:00:00Z'))).toBe('closed');
    expect(sdk.calendar.marketStatus('US', new Date('2026-11-27T17:59:00Z'))).toBe('open');
    expect(sdk.calendar.marketStatus('US', new Date('2026-11-27T18:00:00Z'))).toBe('after_hours');
    expect(sdk.calendar.marketStatus('US', new Date('2026-07-06T13:30:00Z'))).toBe('open');
    expect(sdk.calendar.marketStatus('US', new Date('2025-01-09T17:00:00Z'))).toBe('closed');
  });

  it('handles HK half-days, A-share make-up weekends and unpublished ranges', async () => {
    const sdk = createSdk();
    const hk = await sdk.calendar.sessions({ market: 'HK', startDate: '20270205' });
    expect(hk).toMatchObject([{ kind: 'half_day', source: 'hkex', periods: [{ close: '12:00' }] }]);
    expect(sdk.calendar.marketStatus('HK', new Date('2026-11-23T04:30:00Z'))).toBe('lunch_break');
    const a = await sdk.calendar.sessions({ startDate: '2026-02-21', endDate: '2026-02-24' });
    expect(a.map((row) => row.kind)).toEqual(['closed', 'closed', 'closed', 'regular']);
    await expect(sdk.calendar.sessions({ market: 'HK', startDate: '2099-01-03' })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await expect(sdk.calendar.sessions({ startDate: '2026-02-30' })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
  });

  it('uses the existing A-share archive within its dated coverage', async () => {
    server.use(http.get('https://assets.linkdiary.cn/shares/trade-data-list.txt', () => HttpResponse.text('2023-06-09,2023-06-12')));
    const sdk = createSdk();
    const sessions = await sdk.calendar.sessions({ startDate: '2023-06-09', endDate: '2023-06-12' });
    expect(sessions.map((row) => row.kind)).toEqual(['regular', 'closed', 'closed', 'regular']);
    expect(sessions[0].source).toBe('linkdiary');
    await expect(sdk.calendar.sessions({ startDate: '2023-06-13' })).rejects.toMatchObject({ code: 'UPSTREAM_ERROR' });
  });
});
