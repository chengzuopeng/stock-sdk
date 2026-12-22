import { describe, it, expect, afterEach, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '../../mocks/server';
import { dispatchMessage, startMcpServer, type DispatchContext } from '../../../src/mcp/server';
import { resolveTierFilter } from '../../../src/mcp/types';
import { MAX_ARRAY_ITEMS } from '../../../src/mcp/result';
import { listTools } from '../../../src/mcp/tools';
import { listPrompts } from '../../../src/mcp/prompts';
import { StockSDK } from '../../../src/sdk';
import {
  LATEST_PROTOCOL_VERSION,
  RPC_METHOD_NOT_FOUND,
  RPC_INVALID_PARAMS,
  RPC_INVALID_REQUEST,
  type JsonRpcRequest,
} from '../../../src/mcp/protocol';

function makeCtx(tools = listTools('full')): DispatchContext {
  const prompts = listPrompts('full');
  return {
    sdk: new StockSDK(),
    tools,
    toolMap: new Map(tools.map((t) => [t.name, t])),
    prompts,
    promptMap: new Map(prompts.map((p) => [p.name, p])),
  };
}

interface InitResult {
  protocolVersion: string;
  capabilities: { tools: Record<string, unknown>; prompts: Record<string, unknown> };
  serverInfo: { name: string; version: string };
}
interface ListResult {
  tools: { name: string; description: string; inputSchema: unknown }[];
}
interface PromptsListResult {
  prompts: {
    name: string;
    title: string;
    description: string;
    arguments: { name: string; description: string; required: boolean }[];
  }[];
}
interface PromptsGetResult {
  description: string;
  messages: { role: string; content: { type: string; text: string } }[];
}
interface CallResult {
  content: { type: string; text: string }[];
  isError?: boolean;
}

describe('mcp/server · dispatchMessage', () => {
  it('initialize 协商命中版本并回显 serverInfo', async () => {
    const r = await dispatchMessage(
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25' } },
      makeCtx()
    );
    const result = r?.result as InitResult;
    expect(result.protocolVersion).toBe('2025-11-25');
    expect(result.capabilities.tools).toEqual({});
    expect(result.capabilities.prompts).toEqual({});
    expect(result.serverInfo.name).toBe('stock-sdk');
  });

  it('initialize 未知版本回退到最新', async () => {
    const r = await dispatchMessage(
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '1999-01-01' } },
      makeCtx()
    );
    expect((r?.result as InitResult).protocolVersion).toBe(LATEST_PROTOCOL_VERSION);
  });

  it('ping 返回空对象', async () => {
    const r = await dispatchMessage({ jsonrpc: '2.0', id: 2, method: 'ping' }, makeCtx());
    expect(r?.result).toEqual({});
  });

  it('notifications/initialized 无响应(null)', async () => {
    const r = await dispatchMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }, makeCtx());
    expect(r).toBeNull();
  });

  it('tools/list 返回全部工具且含 inputSchema', async () => {
    const ctx = makeCtx();
    const r = await dispatchMessage({ jsonrpc: '2.0', id: 3, method: 'tools/list' }, ctx);
    const result = r?.result as ListResult;
    expect(result.tools.length).toBe(ctx.tools.length);
    expect(result.tools[0]).toHaveProperty('inputSchema');
  });

  it('tools/call 同步工具 get_market_status 成功', async () => {
    const r = await dispatchMessage(
      { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'get_market_status', arguments: { market: 'A' } } },
      makeCtx()
    );
    const result = r?.result as CallResult;
    expect(result.isError).toBeFalsy();
    expect(result.content[0].type).toBe('text');
  });

  it('tools/call 未知工具 → INVALID_PARAMS 协议错误', async () => {
    const r = await dispatchMessage(
      { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'no_such_tool' } },
      makeCtx()
    );
    expect(r?.error?.code).toBe(RPC_INVALID_PARAMS);
  });

  it('未知 method → METHOD_NOT_FOUND', async () => {
    const r = await dispatchMessage({ jsonrpc: '2.0', id: 6, method: 'foo/bar' }, makeCtx());
    expect(r?.error?.code).toBe(RPC_METHOD_NOT_FOUND);
  });

  it('jsonrpc 非 2.0 → INVALID_REQUEST', async () => {
    const r = await dispatchMessage(
      { jsonrpc: '1.0', id: 7, method: 'ping' } as unknown as JsonRpcRequest,
      makeCtx()
    );
    expect(r?.error?.code).toBe(RPC_INVALID_REQUEST);
  });

  it.each([
    { message: null },
    { message: [] },
    { message: {} },
    { message: { jsonrpc: '2.0', id: false, method: 'ping' } },
    { message: { jsonrpc: '2.0', id: null, method: 'ping' } },
  ])('非法消息外壳 $message 返回 id:null 的 INVALID_REQUEST', async ({ message }) => {
    const response = await dispatchMessage(message, makeCtx());
    expect(response).toMatchObject({ id: null, error: { code: RPC_INVALID_REQUEST } });
  });

  it('无 id 的请求式通知既不回复，也不调用工具', async () => {
    const ctx = makeCtx();
    const tool = ctx.toolMap.get('get_market_status')!;
    const invoke = vi.fn(() => 'open');
    ctx.toolMap.set(tool.name, { ...tool, invoke });
    const result = await dispatchMessage({
      jsonrpc: '2.0', method: 'tools/call', params: { name: tool.name },
    }, ctx);
    expect(result).toBeNull();
    expect(invoke).not.toHaveBeenCalled();
  });

  it('tools/call params 非对象(数组) → INVALID_PARAMS', async () => {
    const r = await dispatchMessage(
      { jsonrpc: '2.0', id: 8, method: 'tools/call', params: ['x'] } as unknown as JsonRpcRequest,
      makeCtx()
    );
    expect(r?.error?.code).toBe(RPC_INVALID_PARAMS);
  });

  it('tools/call name 非 string → INVALID_PARAMS', async () => {
    const r = await dispatchMessage(
      { jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 123 } } as unknown as JsonRpcRequest,
      makeCtx()
    );
    expect(r?.error?.code).toBe(RPC_INVALID_PARAMS);
  });

  it('tools/call arguments 非对象 → INVALID_PARAMS', async () => {
    const r = await dispatchMessage(
      {
        jsonrpc: '2.0',
        id: 10,
        method: 'tools/call',
        params: { name: 'get_market_status', arguments: 'A' },
      } as unknown as JsonRpcRequest,
      makeCtx()
    );
    expect(r?.error?.code).toBe(RPC_INVALID_PARAMS);
  });

  it('#10 codes 传字符串(类型不符)→ INVALID_ARGUMENT(不泄漏 Error[UNKNOWN])', async () => {
    const r = await dispatchMessage(
      {
        jsonrpc: '2.0',
        id: 11,
        method: 'tools/call',
        params: { name: 'get_a_share_quotes', arguments: { codes: '600519' } },
      },
      makeCtx()
    );
    const result = r?.result as CallResult;
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('INVALID_ARGUMENT');
  });

  it('#10 缺必填参数 codes → INVALID_ARGUMENT', async () => {
    const r = await dispatchMessage(
      { jsonrpc: '2.0', id: 12, method: 'tools/call', params: { name: 'get_a_share_quotes', arguments: {} } },
      makeCtx()
    );
    const result = r?.result as CallResult;
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('INVALID_ARGUMENT');
  });

  it('tools/call 未声明参数 → INVALID_ARGUMENT', async () => {
    const r = await dispatchMessage(
      {
        jsonrpc: '2.0',
        id: 13,
        method: 'tools/call',
        params: { name: 'get_market_status', arguments: { market: 'A', typo: 'x' } },
      },
      makeCtx()
    );
    const result = r?.result as CallResult;
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('INVALID_ARGUMENT');
    expect(result.content[0].text).toContain('未知参数 "typo"');
  });

  it('tools/call optional object 传 null → INVALID_ARGUMENT', async () => {
    const r = await dispatchMessage(
      {
        jsonrpc: '2.0',
        id: 14,
        method: 'tools/call',
        params: { name: 'get_kline_with_indicators', arguments: { symbol: '600519', indicators: null } },
      },
      makeCtx()
    );
    const result = r?.result as CallResult;
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('INVALID_ARGUMENT');
    expect(result.content[0].text).toContain('参数 "indicators" 类型应为 object');
    expect(result.content[0].text).not.toContain('UNKNOWN');
  });

  it.each([
    { name: 'get_a_share_quotes', args: { codes: [600519] }, path: 'codes[0]' },
    { name: 'get_kline_with_indicators', args: { indicators: { ma: { periods: ['5'] } } }, path: 'indicators.ma.periods[0]' },
    { name: 'get_kline_with_indicators', args: { indicators: { boll: { typo: 1 } } }, path: 'indicators.boll.typo' },
    { name: 'get_kline_with_indicators', args: { indicators: { typo: true } }, path: 'indicators.typo' },
  ])('$path 类型或字段不合法时在调用 SDK 前报错', async ({ name, args, path }) => {
    const ctx = makeCtx();
    const invoke = vi.fn(() => []);
    ctx.toolMap.set(name, { ...ctx.toolMap.get(name)!, invoke });
    const result = await dispatchMessage({
      jsonrpc: '2.0', id: 16, method: 'tools/call',
      params: {
        name,
        arguments: name === 'get_kline_with_indicators' ? { symbol: '600519', ...args } : args,
      },
    }, ctx);
    const toolResult = result?.result as CallResult;
    expect(toolResult.isError).toBe(true);
    expect(toolResult.content[0].text).toContain('INVALID_ARGUMENT');
    expect(toolResult.content[0].text).toContain(path);
    expect(invoke).not.toHaveBeenCalled();
  });

  it('指标 schema 接受布尔值、选项对象和周期简写', async () => {
    const ctx = makeCtx();
    const tool = ctx.toolMap.get('get_kline_with_indicators')!;
    const invoke = vi.fn(() => []);
    ctx.toolMap.set(tool.name, { ...tool, invoke });
    const args = {
      symbol: '600519',
      indicators: { ma: [5, 20], rsi: { period: 14 }, boll: { period: 20, stdDev: 2.5 }, sar: false },
    };
    const response = await dispatchMessage({
      jsonrpc: '2.0', id: 17, method: 'tools/call', params: { name: tool.name, arguments: args },
    }, ctx);
    expect((response?.result as CallResult).isError).toBeUndefined();
    expect(invoke).toHaveBeenCalledWith(ctx.sdk, args);
  });

  it('#11 serverInfo.version 走构建注入，不硬编码 2.0.0', async () => {
    const r = await dispatchMessage({ jsonrpc: '2.0', id: 15, method: 'initialize', params: {} }, makeCtx());
    const result = r?.result as InitResult;
    expect(result.serverInfo.version).not.toBe('2.0.0');
    expect(result.serverInfo.version).toBe('0.0.0-dev');
  });

  // ============================ prompts（技能） ============================
  it('prompts/list 返回全部技能，每个含 name/title/description/arguments', async () => {
    const ctx = makeCtx();
    const r = await dispatchMessage({ jsonrpc: '2.0', id: 20, method: 'prompts/list' }, ctx);
    const result = r?.result as PromptsListResult;
    expect(result.prompts.length).toBe(ctx.prompts.length);
    const analyze = result.prompts.find((p) => p.name === 'analyze_stock');
    expect(analyze).toBeDefined();
    expect(analyze!.title).toBeTruthy();
    expect(analyze!.description).toBeTruthy();
    // arguments 形状：{name, description, required}，且不泄漏 usesTools 等内部字段
    expect(analyze!.arguments).toEqual([
      { name: 'symbol', description: expect.any(String), required: true },
      { name: 'period', description: expect.any(String), required: false },
    ]);
    expect(result.prompts[0]).not.toHaveProperty('usesTools');
    expect(result.prompts[0]).not.toHaveProperty('render');
  });

  it('core 工具只暴露可执行的 4 个技能，直接取不可用技能会指出缺少的工具', async () => {
    const ctx = makeCtx(listTools('core'));
    const list = await dispatchMessage({ jsonrpc: '2.0', id: 30, method: 'prompts/list' }, ctx);
    const result = list?.result as PromptsListResult;
    expect(result.prompts.map((p) => p.name)).toEqual(listPrompts('core').map((p) => p.name));

    const get = await dispatchMessage({
      jsonrpc: '2.0',
      id: 31,
      method: 'prompts/get',
      params: { name: 'analyze_fund', arguments: { fundCode: '110022' } },
    }, ctx);
    expect(get?.error?.code).toBe(RPC_INVALID_PARAMS);
    expect(get?.error?.message).toContain('get_fund_nav_history');
  });

  it('按名启用依赖齐全的工具时，技能不要求整个 full 工具集', async () => {
    const fund = listPrompts(['analyze_fund'])[0];
    const ctx = makeCtx(listTools(fund.usesTools));
    const list = await dispatchMessage({ jsonrpc: '2.0', id: 32, method: 'prompts/list' }, ctx);
    const result = list?.result as PromptsListResult;
    expect(result.prompts.map((p) => p.name)).toEqual(['analyze_fund']);
  });

  it('prompts/get 插值出单条 user/text message + description', async () => {
    const r = await dispatchMessage(
      {
        jsonrpc: '2.0',
        id: 21,
        method: 'prompts/get',
        params: { name: 'analyze_stock', arguments: { symbol: 'sh600519', period: 'weekly' } },
      },
      makeCtx()
    );
    const result = r?.result as PromptsGetResult;
    expect(result.description).toBe('Analyze stock (technical) · sh600519');
    expect(result.messages).toHaveLength(1);
    expect(result.messages[0].role).toBe('user');
    expect(result.messages[0].content.type).toBe('text');
    // 参数已插值 + 点名了真实工具 + 带上「用用户语言作答」纪律
    expect(result.messages[0].content.text).toContain('sh600519');
    expect(result.messages[0].content.text).toContain('weekly');
    expect(result.messages[0].content.text).toContain('period: "weekly", startDate, endDate and adjust in both calls');
    expect(result.messages[0].content.text).toContain('get_kline_signals');
    expect(result.messages[0].content.text).toContain('Respond in the same language');
  });

  it('prompts/get 可选参数缺省走 default（period=daily）', async () => {
    const r = await dispatchMessage(
      {
        jsonrpc: '2.0',
        id: 22,
        method: 'prompts/get',
        params: { name: 'analyze_stock', arguments: { symbol: '600519' } },
      },
      makeCtx()
    );
    const result = r?.result as PromptsGetResult;
    expect(result.messages[0].content.text).toContain('daily');
  });

  it('prompts/get 未知 name → INVALID_PARAMS', async () => {
    const r = await dispatchMessage(
      { jsonrpc: '2.0', id: 23, method: 'prompts/get', params: { name: 'no_such_skill' } },
      makeCtx()
    );
    expect(r?.error?.code).toBe(RPC_INVALID_PARAMS);
    expect(r?.error?.message).toContain('Unknown prompt');
  });

  it('prompts/get 缺必填参数 → INVALID_PARAMS(JSON-RPC error，非 isError result)', async () => {
    const r = await dispatchMessage(
      { jsonrpc: '2.0', id: 24, method: 'prompts/get', params: { name: 'analyze_stock', arguments: {} } },
      makeCtx()
    );
    expect(r?.error?.code).toBe(RPC_INVALID_PARAMS);
    expect(r?.error?.message).toContain('symbol');
    expect(r?.result).toBeUndefined();
  });
});

describe('resolveTierFilter 环境变量解析（大小写/空列表/名单）', () => {
  const ENV = 'STOCK_SDK_MCP_TEST_FILTER';
  afterEach(() => {
    delete process.env[ENV];
  });

  it("tier 关键字大小写容错：'FULL'/' Core ' 不再被当名单过滤成 0 集合", () => {
    process.env[ENV] = 'FULL';
    expect(resolveTierFilter(undefined, ENV)).toBe('full');
    process.env[ENV] = ' Core ';
    expect(resolveTierFilter(undefined, ENV)).toBe('core');
  });

  it('名单形态原样返回（未知名由 startMcpServer 对照注册表告警）', () => {
    process.env[ENV] = 'get_a_share_quotes, analyze_stok';
    expect(resolveTierFilter(undefined, ENV)).toEqual([
      'get_a_share_quotes',
      'analyze_stok',
    ]);
  });

  it('空串 env 与显式空数组同语义：回退 core（不再产出零集合 server）', () => {
    process.env[ENV] = '  ,  ';
    expect(resolveTierFilter(undefined, ENV)).toBe('core');
    expect(resolveTierFilter([], ENV)).toBe('core');
  });

  it('显式参数优先于环境变量', () => {
    process.env[ENV] = 'full';
    expect(resolveTierFilter('core', ENV)).toBe('core');
    expect(resolveTierFilter(['analyze_stock'], ENV)).toEqual(['analyze_stock']);
  });
});

describe('tools/call 分页参数直达 provider (#65)', () => {
  it('get_fund_flow_rank { page, pageSize } 只请求一页', async () => {
    const seen: Array<[string | null, string | null]> = [];
    server.use(
      http.get('https://*.push2.eastmoney.com/api/qt/clist/get', ({ request }) => {
        const url = new URL(request.url);
        seen.push([url.searchParams.get('pn'), url.searchParams.get('pz')]);
        return HttpResponse.json({
          data: { total: 5600, diff: [{ f12: '600519', f14: '贵州茅台', f62: 1 }] },
        });
      })
    );
    const r = await dispatchMessage(
      {
        jsonrpc: '2.0',
        id: 30,
        method: 'tools/call',
        params: { name: 'get_fund_flow_rank', arguments: { page: 2, pageSize: 20 } },
      },
      makeCtx()
    );
    const result = r?.result as CallResult;
    expect(result.isError).toBeFalsy();
    expect(seen).toEqual([['2', '20']]);
    expect(JSON.parse(result.content[0].text)[0].code).toBe('600519');
  });

  it('get_stock_changes { type, page, pageSize } → stockChanges(type, { page, pageSize })', async () => {
    const seen: Array<Record<string, string | null>> = [];
    server.use(
      http.get('https://push2ex.eastmoney.com/getAllStockChanges', ({ request }) => {
        const url = new URL(request.url);
        seen.push({
          type: url.searchParams.get('type'),
          pageindex: url.searchParams.get('pageindex'),
          pagesize: url.searchParams.get('pagesize'),
        });
        return HttpResponse.json({
          data: { tc: 1, allstock: [{ tm: 93000, c: '600519', n: '贵州茅台', t: 4, i: '' }] },
        });
      })
    );
    const r = await dispatchMessage(
      {
        jsonrpc: '2.0',
        id: 31,
        method: 'tools/call',
        params: {
          name: 'get_stock_changes',
          arguments: { type: 'limit_up_seal', page: 3, pageSize: 40 },
        },
      },
      makeCtx()
    );
    const result = r?.result as CallResult;
    expect(result.isError).toBeFalsy();
    // limit_up_seal → 类型码 4;对外 page 3 → 上游 pageindex 2
    expect(seen).toEqual([{ type: '4', pageindex: '2', pagesize: '40' }]);
  });

  it('pageSize 超上游单页上限 → 工具错误 INVALID_ARGUMENT', async () => {
    const r = await dispatchMessage(
      {
        jsonrpc: '2.0',
        id: 32,
        method: 'tools/call',
        params: { name: 'get_fund_flow_rank', arguments: { pageSize: 500 } },
      },
      makeCtx()
    );
    const result = r?.result as CallResult;
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('INVALID_ARGUMENT');
    expect(result.content[0].text).toContain('pageSize 需为 1-100 的整数');
  });
});

describe('MCP 基金历史输出窗口', () => {
  const url = 'https://fund.eastmoney.com/pingzhongdata/110022.js';
  const points = Array.from({ length: 900 }, (_, index) => ({
    x: Date.UTC(2024, 0, index + 1),
    y: 1.23,
    sc: '300',
  }));

  function mockFundData(): void {
    const body = [
      'var fS_code = "110022";',
      `var Data_netWorthTrend = ${JSON.stringify(points)};`,
      `var Data_rateInSimilarType = ${JSON.stringify(points)};`,
    ].join('\n');
    server.use(http.get(url, () => HttpResponse.text(body)));
  }

  async function callHistory(name: string, window = {}, ctx = makeCtx()): Promise<CallResult> {
    const response = await dispatchMessage({
      jsonrpc: '2.0',
      id: 41,
      method: 'tools/call',
      params: { name, arguments: { code: '110022', ...window } },
    }, ctx);
    return response?.result as CallResult;
  }

  it.each(['get_fund_nav_history', 'get_fund_rank_history'])('%s 支持含首尾日期的输出筛选', async (name) => {
    mockFundData();
    const res = await callHistory(name, { startDate: '20240228', endDate: '2024-03-01' });
    const data = JSON.parse(res.content[0].text);
    expect(data.code).toBe('110022');
    expect(data.items.map((row: { date: string }) => row.date)).toEqual([
      '2024-02-28', '2024-02-29', '2024-03-01',
    ]);
    expect(data.coverage).toEqual({
      total: 3, returned: 3, start: '2024-02-28', end: '2024-03-01', truncated: false,
    });
  });

  it('只传 code 时返回最近的有界记录，SDK 仍返回完整历史', async () => {
    mockFundData();
    const ctx = makeCtx();
    const res = await callHistory('get_fund_nav_history', {}, ctx);
    const data = JSON.parse(res.content[0].text);
    const full = await ctx.sdk.fund.navHistory('110022');
    expect(full.items).toHaveLength(points.length);
    expect(data.items).toEqual(full.items.slice(-MAX_ARRAY_ITEMS));
    expect(data.coverage).toMatchObject({
      total: points.length,
      returned: MAX_ARRAY_ITEMS,
      end: full.items[full.items.length - 1].date,
      truncated: true,
    });
  });

  it.each([
    { startDate: '2024-02-30' },
    { startDate: '2024-03-01', endDate: '2024-02-28' },
  ])('拒绝无效日期窗口 %o，不发送请求', async (window) => {
    const onRequest = vi.fn(() => HttpResponse.text(''));
    server.use(http.get(url, onRequest));
    const res = await callHistory('get_fund_nav_history', window);
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain('INVALID_ARGUMENT');
    expect(onRequest).not.toHaveBeenCalled();
  });
});

describe('startMcpServer · stdin 关闭等待在途请求', () => {
  const originalStdinData = process.stdin.listeners('data');
  const originalStdinEnd = process.stdin.listeners('end');
  const originalStdinError = process.stdin.listeners('error');
  const originalStdoutError = process.stdout.listeners('error');

  afterEach(() => {
    for (const fn of process.stdin.listeners('data')) {
      if (!originalStdinData.includes(fn)) process.stdin.off('data', fn as (...args: unknown[]) => void);
    }
    for (const fn of process.stdin.listeners('end')) {
      if (!originalStdinEnd.includes(fn)) process.stdin.off('end', fn as (...args: unknown[]) => void);
    }
    for (const fn of process.stdin.listeners('error')) {
      if (!originalStdinError.includes(fn)) process.stdin.off('error', fn as (...args: unknown[]) => void);
    }
    for (const fn of process.stdout.listeners('error')) {
      if (!originalStdoutError.includes(fn)) process.stdout.off('error', fn as (...args: unknown[]) => void);
    }
    vi.restoreAllMocks();
  });

  it('超时只清理一次，迟到的结果不会再写入 stdout', async () => {
    const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    const log = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const onClose = vi.fn();
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => { finish = resolve; });
    startMcpServer({
      shutdownTimeoutMs: 20,
      onClose,
      allTools: [{
        name: 'pending',
        tier: 'core',
        description: 'pending',
        inputSchema: { type: 'object', properties: {} },
        invoke: () => pending,
      }],
    });
    process.stdin.emit('data', '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"pending"}}\n');
    process.stdin.emit('end');
    process.stdin.emit('end');
    expect(onClose).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(log).toHaveBeenCalledWith(expect.stringContaining('shutdown timeout: 1 pending'));
    finish();
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(write).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each(['sync', 'async'])('关闭钩子 %s 异常只写 stderr', async (mode) => {
    const log = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const onClose = vi.fn(() => {
      if (mode === 'sync') throw new Error('cleanup failed');
      return Promise.reject(new Error('cleanup failed'));
    });
    startMcpServer({ onClose });
    process.stdin.emit('end');
    await vi.waitFor(() => expect(log).toHaveBeenCalledWith(expect.stringContaining('cleanup failed')));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('stdin 提前触发 end 时等待在途 tools/call 完成并写出响应后再调用 onClose', async () => {
    const events: string[] = [];
    const writes: string[] = [];
    vi.spyOn(process.stdout, 'write').mockImplementation(((chunk: string) => {
      writes.push(String(chunk));
      events.push('stdout-written');
      return true;
    }) as never);
    vi.spyOn(process.stderr, 'write').mockImplementation((() => true) as never);

    let resolveTool!: (value: unknown) => void;
    const toolStarted = new Promise<void>((resolve) => {
      const slowTool = {
        name: 'slow_test_tool',
        description: 'slow tool for shutdown test',
        tier: 'core' as const,
        inputSchema: { type: 'object' as const, properties: {}, additionalProperties: false },
        invoke: () => {
          events.push('tool-started');
          resolve();
          return new Promise((done) => {
            resolveTool = done;
          });
        },
      };

      const onClose = vi.fn(() => {
        events.push('onClose');
      });

      startMcpServer({
        tools: 'full',
        prompts: [],
        allTools: [slowTool],
        onClose,
      });

      // 模拟管道半关闭：请求行与 stdin EOF 紧邻到达
      process.stdin.emit(
        'data',
        '{"jsonrpc":"2.0","id":99,"method":"tools/call","params":{"name":"slow_test_tool","arguments":{}}}\n'
      );
      process.stdin.emit('end');
    });

    await toolStarted;
    // 冲刷一轮微任务：在途工具未完成前，绝不能触发 onClose
    await Promise.resolve();
    await Promise.resolve();
    expect(events).toEqual(['tool-started']);

    // 完成异步工具，等待响应写出与 onClose 触发
    resolveTool({ ok: true });
    await vi.waitFor(() => {
      expect(events).toContain('onClose');
    });

    expect(events).toEqual(['tool-started', 'stdout-written', 'onClose']);
    const reply = JSON.parse(writes[0]) as { id: number; result: CallResult };
    expect(reply.id).toBe(99);
    expect(reply.result.isError).toBeFalsy();
    expect(JSON.parse(reply.result.content[0].text)).toEqual({ ok: true });
  });
});
