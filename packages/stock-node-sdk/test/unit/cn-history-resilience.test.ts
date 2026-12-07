import { afterEach, describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '../../../core/test/mocks/server';
import { dispatchMessage, NODE_MCP_TOOLS } from '../../src/mcp';
import { StockNodeSDK } from '../../src/sdk';

const EASTMONEY_URL = 'https://push2his.eastmoney.com/api/qt/stock/kline/get';
const TENCENT_URL = 'https://web.ifzq.gtimg.cn/appstock/app/fqkline/get';
const DATE_WINDOW = { startDate: '20240513', endDate: '20240514' };
const EASTMONEY_CANDLE = '2024-05-14,10,11,12,9,100,1100,30,10,1,2';

describe('Node A-share historical K-line request governance', () => {
  afterEach(() => vi.useRealTimers());

  it('shares one Tencent network retry across the history and QFQ anchor requests', async () => {
    const requests: string[] = [];
    server.use(
      http.get(EASTMONEY_URL, () => HttpResponse.json({ data: null })),
      http.get(TENCENT_URL, ({ request }) => {
        const [, , , , , adjust] = new URL(request.url).searchParams.get('param')!.split(',');
        requests.push(adjust);
        if (requests.length === 1 || adjust === '') return HttpResponse.error();
        return HttpResponse.json({
          code: 0,
          data: { sh600519: { hfqday: [['2024-05-14', '10', '11', '12', '9', '100']] } },
        });
      })
    );
    const sdk = new StockNodeSDK({ retry: { baseDelay: 0, maxDelay: 0 } });

    await expect(sdk.kline.cn('600519', { startDate: DATE_WINDOW.startDate })).rejects.toMatchObject({
      code: 'UPSTREAM_EMPTY',
      details: {
        routeAttempts: expect.arrayContaining([
          expect.objectContaining({ provider: 'tencent', errorCode: 'NETWORK_ERROR' }),
        ]),
      },
    });
    expect(requests).toEqual(['hfq', 'hfq', '']);
  });

  it('stops queued requests after repeated disconnects and scopes the circuit to CN history', async () => {
    const eastmoney = vi.fn(() => HttpResponse.error());
    const tencent = vi.fn(() => HttpResponse.error());
    server.use(http.get(EASTMONEY_URL, eastmoney), http.get(TENCENT_URL, tencent));
    const sdk = new StockNodeSDK({ retry: { maxRetries: 0 } });

    const results = await Promise.allSettled(
      Array.from({ length: 8 }, (_, index) => sdk.kline.cn(String(600510 + index), DATE_WINDOW))
    );
    expect(results.every((result) => result.status === 'rejected')).toBe(true);
    expect(eastmoney).toHaveBeenCalledTimes(3);
    expect(tencent).toHaveBeenCalledTimes(3);

    await expect(sdk.kline.cn('600519', DATE_WINDOW)).rejects.toMatchObject({ code: 'CIRCUIT_OPEN' });
    expect(sdk.getSourceHealth('kline.cn.history')).toEqual(expect.arrayContaining([
      expect.objectContaining({ provider: 'eastmoney', failureCount: 3 }),
      expect.objectContaining({ provider: 'tencent', failureCount: 3 }),
    ]));
    server.use(http.get('https://*.push2his.eastmoney.com/api/qt/stock/kline/get', () =>
      HttpResponse.json({ data: { klines: [EASTMONEY_CANDLE] } })
    ));
    await expect(sdk.kline.hk('00700', DATE_WINDOW, { source: 'eastmoney' })).resolves.toHaveLength(1);
  });

  const now = Date.parse('2026-12-07T00:00:00Z');
  it.each([
    { retryAfter: '5', cooldown: 5_000 },
    { retryAfter: new Date(now + 5000).toUTCString(), cooldown: 5_000 },
    { retryAfter: 'invalid', cooldown: 30_000 },
  ])(
    'uses the cooldown for Retry-After $retryAfter and serializes recovery',
    async ({ retryAfter, cooldown }) => {
      vi.useFakeTimers();
      vi.setSystemTime(now);
      let notifyProbe!: () => void;
      let finishProbe!: () => void;
      const probeStarted = new Promise<void>((resolve) => { notifyProbe = resolve; });
      const pendingProbe = new Promise<void>((resolve) => { finishProbe = resolve; });
      const eastmoney = vi.fn().mockImplementationOnce(() =>
        new HttpResponse(null, { status: 429, headers: { 'Retry-After': retryAfter } })
      ).mockImplementationOnce(async () => {
        notifyProbe();
        await pendingProbe;
        return HttpResponse.json({ data: { klines: [EASTMONEY_CANDLE] } });
      }).mockImplementation(() => HttpResponse.json({ data: { klines: [EASTMONEY_CANDLE] } }));
      server.use(http.get(EASTMONEY_URL, eastmoney));
      const sdk = new StockNodeSDK();
      const source = { source: 'eastmoney' } as const;

      await expect(sdk.kline.cn('600519', DATE_WINDOW, source)).rejects.toMatchObject({
        code: 'RATE_LIMITED', status: 429,
        ...(retryAfter !== 'invalid' ? { details: { retryAfterMs: cooldown } } : {}),
      });
      vi.setSystemTime(now + cooldown - 1);
      await expect(sdk.kline.cn('600519', DATE_WINDOW, source)).rejects.toMatchObject({ code: 'CIRCUIT_OPEN' });
      expect(eastmoney).toHaveBeenCalledTimes(1);

      vi.setSystemTime(now + cooldown);
      const probe = sdk.kline.cn('600519', DATE_WINDOW, source);
      await probeStarted;
      const controller = new AbortController();
      const cancelled = sdk.kline.cn('600520', DATE_WINDOW, { ...source, signal: controller.signal });
      const next = sdk.kline.cn('600521', DATE_WINDOW, source);
      const cancelledCheck = expect(cancelled).rejects.toMatchObject({ code: 'ABORTED' });
      controller.abort();
      await cancelledCheck;
      expect(eastmoney).toHaveBeenCalledTimes(2);
      finishProbe();
      await expect(probe).resolves.toHaveLength(1);
      await vi.advanceTimersByTimeAsync(199);
      expect(eastmoney).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1);
      await expect(next).resolves.toHaveLength(1);
      expect(eastmoney).toHaveBeenCalledTimes(3);
    }
  );

  it('reports the socket cause and an actual fallback HTTP 501 in the MCP error', async () => {
    const tencent = vi.fn(() => new HttpResponse(null, { status: 501, statusText: 'Not Implemented' }));
    server.use(http.get(TENCENT_URL, tencent));
    const fetchImpl: typeof fetch = async (input, init) => {
      if (typeof input === 'string' && input.startsWith(EASTMONEY_URL)) {
        throw new TypeError('fetch failed', {
          cause: Object.assign(new Error('socket reset'), { code: 'ECONNRESET' }),
        });
      }
      return fetch(input, init);
    };
    const sdk = new StockNodeSDK({ fetchImpl });
    const tool = NODE_MCP_TOOLS.find((entry) => entry.name === 'get_history_kline')!;

    const response = await dispatchMessage({
      jsonrpc: '2.0', id: 1, method: 'tools/call',
      params: { name: tool.name, arguments: { symbol: '600519', ...DATE_WINDOW } },
    }, {
      sdk: sdk as unknown as Parameters<typeof dispatchMessage>[1]['sdk'],
      tools: [tool],
      toolMap: new Map([[tool.name, tool]]),
      prompts: [],
      promptMap: new Map(),
    });
    expect(response?.result).toMatchObject({
      isError: true,
      content: [{ type: 'text', text: 'Error[NETWORK_ERROR]: fetch failed' }],
      _meta: {
        code: 'NETWORK_ERROR',
        details: {
          routeAttempts: expect.arrayContaining([
            expect.objectContaining({ provider: 'sina', skipReason: 'unsupported_input' }),
            expect.objectContaining({ provider: 'eastmoney', errorCode: 'NETWORK_ERROR', networkCode: 'ECONNRESET' }),
            expect.objectContaining({ provider: 'tencent', errorCode: 'HTTP_ERROR', httpStatus: 501 }),
          ]),
        },
      },
    });
    expect(tencent).toHaveBeenCalledOnce();
  });
});
