import { HttpResponse, http } from 'msw';
import { expect, it } from 'vitest';
import { server } from '../../../core/test/mocks/server';
import { StockNodeSDK } from '../../src/sdk';

const ECB = 'https://data-api.ecb.europa.eu/service/data/EXR/:series';
const FRED = 'https://api.stlouisfed.org/fred/series/observations';
const BARS = 'https://data.alpaca.markets/v2/stocks/bars';
const ACTIONS = 'https://data.alpaca.markets/v1/corporate-actions';

it('calculates ECB cross rates only on shared observation dates', async () => {
  const requests: string[] = [];
  server.use(http.get(ECB, ({ params, request }) => {
    requests.push(String(params.series));
    expect(new URL(request.url).searchParams.get('startPeriod')).toBe('2026-12-01');
    const data = params.series === 'D.USD.EUR.SP00.A' ? '2026-12-02,1.08\r\n2026-12-03,1.0827' : '2026-12-03,173.61\r\n2026-12-04,173';
    return HttpResponse.text(`\uFEFF"TIME_PERIOD",OBS_VALUE\r\n${data}`);
  }));
  const sdk = new StockNodeSDK({ retry: { maxRetries: 0 } });
  const range = { startDate: '20261201', endDate: '2026-12-03' };
  expect(await sdk.macro.fx({ ...range, base: 'usd', quote: 'JPY' })).toEqual([
    { date: '2026-12-03', rate: 173.61 / 1.0827, base: 'USD', quote: 'JPY', source: 'ecb' },
  ]);
  await expect(sdk.macro.fx({ ...range, base: 'EUR', quote: 'USD' })).resolves.toMatchObject([{ rate: 1.08 }, { rate: 1.0827 }]);
  expect(requests).toEqual(['D.USD.EUR.SP00.A', 'D.JPY.EUR.SP00.A', 'D.USD.EUR.SP00.A']);
});

it('sends the requested FRED vintage and keeps the API key out of hooks and errors', async () => {
  const urls: string[] = [];
  const sdk = new StockNodeSDK({ fredApiKey: 'test-fred-key', retry: { maxRetries: 0 }, hooks: { trace: (_event, { url }) => urls.push(url) } });
  server.use(http.get(FRED, ({ request }) => {
    const params = new URL(request.url).searchParams;
    expect(params.get('api_key')).toBe('test-fred-key');
    expect(params.get('realtime_start')).toBe('2013-08-14');
    expect(params.get('realtime_end')).toBe('2013-08-14');
    expect(request.redirect).toBe('error');
    if (params.get('series_id') === 'BAD') return new HttpResponse(null, { status: 400 });
    return HttpResponse.json({ count: 2, observations: [
      { realtime_start: '2013-08-14', realtime_end: '2013-08-14', date: '1929-01-01', value: '1065.9' },
      { realtime_start: '2013-08-14', realtime_end: '2013-08-14', date: '1930-01-01', value: '.' },
    ] });
  }));
  expect(await sdk.macro.series('gnpca', { asOf: '20130814', endDate: '1930-01-01' }))
    .toMatchObject([{ series: 'GNPCA', value: 1065.9, vintageStart: '2013-08-14' }, { value: null }]);
  const failure = await sdk.macro.series('BAD', { asOf: '2013-08-14' }).catch((error: Error) => error.message);
  expect(failure).toContain('400');
  expect(failure).not.toContain('test-fred-key');
  expect(urls.length).toBeGreaterThan(0);
  expect(urls.every((url) => !url.includes('api_key'))).toBe(true);
});

it('paginates an explicit Alpaca bar feed and normalizes split ratios', async () => {
  server.use(
    http.get(BARS, ({ request }) => {
      expect(request.headers.get('APCA-API-KEY-ID')).toBe('test-id');
      expect(request.headers.get('APCA-API-SECRET-KEY')).toBe('test-secret');
      const q = new URL(request.url).searchParams;
      expect(q.get('feed')).toBe('iex');
      expect(q.get('adjustment')).toBe('split');
      expect(q.get('start')).toBe('2020-08-28T04:00:00.000Z');
      expect(q.get('end')).toBe('2020-08-31T03:59:59.999Z');
      const bar = q.get('page_token')
        ? { t: '2020-08-28T04:00:00Z', o: 126.01, l: 124.58, h: 126.44, c: 124.81, v: 19000000 }
        : { t: '2020-08-27T04:00:00Z', o: 127.14, l: 123.83, h: 127.49, c: 125.01, v: 18000000 };
      return HttpResponse.json({ bars: { AAPL: [bar] }, next_page_token: q.get('page_token') ? null : 'next' });
    }),
    http.get(ACTIONS, ({ request }) => {
      expect(new URL(request.url).searchParams.get('types')).toBe('forward_split,reverse_split');
      return HttpResponse.json({ corporate_actions: { forward_splits: [
        { id: 'apple-split-2020', symbol: 'AAPL', ex_date: '2020-08-31', old_rate: 1, new_rate: 4 },
      ] } });
    }),
  );
  const sdk = new StockNodeSDK({ retry: { maxRetries: 0 }, alpaca: { keyId: 'test-id', secretKey: 'test-secret' } });
  const bars = await sdk.kline.usBars('105.AAPL', { startDate: '2020-08-28', endDate: '2020-08-30', feed: 'iex', adjustment: 'split' });
  expect(bars).toMatchObject([{ code: 'AAPL', date: '2020-08-28', close: 124.81, feed: 'iex', adjustment: 'split', source: 'alpaca' }]);
  await expect(sdk.corporate.actions('AAPL', { type: 'split', startDate: '2020-08-31', endDate: '2020-08-31' }))
    .resolves.toMatchObject([{ type: 'split', ratio: 4, effectiveDate: '2020-08-31', source: 'alpaca' }]);
});
