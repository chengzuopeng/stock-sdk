import { describe, expect, it, vi, afterEach } from 'vitest';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CookieJar } from '../../src/transport/cookieJar';
import { SessionManager } from '../../src/transport/sessionManager';
import { ProxyPool } from '../../src/transport/proxyPool';
import { NodeHttpClient } from '../../src/transport/nodeHttpClient';
import { FileCacheStore } from '../../src/storage/fileCacheStore';

describe('CookieJar', () => {
  it('拒绝多级公共后缀和私有托管后缀，允许同一租户的子域共享', () => {
    const jar = new CookieJar();
    jar.setCookie('https://a.co.nz/', 'a', '1', { domain: 'co.nz' });
    jar.setCookie('https://a.github.io/', 'b', '2', { domain: 'github.io' });
    jar.setCookie('https://api.a.github.io/', 'c', '3', { domain: 'a.github.io' });
    expect(jar.size).toBe(1);
    expect(jar.getCookieHeader('https://web.a.github.io/')).toBe('c=3');
    expect(jar.getCookieHeader('https://b.github.io/')).toBeUndefined();
  });

  it('HTTP 不得覆盖、删除或遮蔽有效 Secure Cookie，独立路径仍可写入', () => {
    const jar = new CookieJar();
    const url = 'https://api.example.test/app/detail';
    const plain = 'http://api.example.test/app/detail';
    jar.setCookie(url, 'sid', 'original', { domain: 'example.test', path: '/app', secure: true });
    jar.setFromResponse(plain, [
      'sid=changed; Domain=example.test; Path=/app',
      'sid=; Domain=example.test; Path=/app; Max-Age=0',
      'sid=child; Path=/app/detail',
      'sid=parent; Path=/',
      'sid=other; Path=/apple',
    ]);
    expect(jar.getCookieHeader(url)).toBe('sid=original');
    expect(jar.getCookieHeader(plain)).toBeUndefined();
    expect(jar.getCookieHeader('http://api.example.test/apple')).toBe('sid=other');
    jar.setFromResponse(url, ['sid=; Domain=example.test; Path=/app; Max-Age=0']);
    expect(jar.getCookieHeader(url)).toBeUndefined();
  });

  it('Secure Cookie 过期后可重新写入普通 Cookie', () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1000);
    try {
      const jar = new CookieJar();
      jar.setCookie('https://example.test/', 'a', '1', { secure: true, maxAgeSeconds: 0.5 });
      clock.mockReturnValue(1500);
      jar.setCookie('http://example.test/', 'a', '2');
      expect(jar.getCookieHeader('http://example.test/')).toBe('a=2');
    } finally {
      clock.mockRestore();
    }
  });

  it('手动设置支持正负小数秒，响应头 Max-Age 仍严格按整数处理', () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1000);
    try {
      const jar = new CookieJar();
      const url = 'https://example.test/';
      jar.setCookie(url, 'a', '1', 0.5);
      jar.setCookie(url, 'b', '2', { maxAgeSeconds: 0.5 });
      jar.setCookie(url, 'c', '3', { maxAgeSeconds: -0.5 });
      jar.setFromResponse(url, ['d=4; Max-Age=0.5']);
      expect(jar.getCookieHeader(url, 1499)).toBe('a=1; b=2; d=4');
      expect(jar.getCookieHeader(url, 1500)).toBe('d=4');
    } finally {
      clock.mockRestore();
    }
  });

  it('解析 Set-Cookie，按域名/路径匹配并自动淘汰过期条目', () => {
    const jar = new CookieJar();
    jar.setFromResponse('https://stock.xueqiu.com/v5/stock/quote.json', [
      'xq_a_token=abc123; Domain=.xueqiu.com; Path=/; Max-Age=3600',
      'expired=old; Domain=.xueqiu.com; Path=/; Max-Age=0',
      'scoped=yes; Path=/v5',
    ]);

    expect(jar.getCookieHeader('https://xueqiu.com/hq')).toBe('xq_a_token=abc123');
    expect(jar.getCookieHeader('https://stock.xueqiu.com/v5/stock/quote.json')).toBe(
      'xq_a_token=abc123; scoped=yes'
    );
    expect(jar.getCookieHeader('https://other.com/')).toBeUndefined();

    jar.clear('xueqiu.com');
    expect(jar.size).toBe(0);
  });

  it('拒绝跨站 Domain 投毒、公共后缀通配与非法 IP Domain', () => {
    const jar = new CookieJar();
    // 跨站与后缀欺骗一律拒绝
    jar.setFromResponse('https://evil.com/', [
      'sid=poison; Domain=xueqiu.com; Path=/',
      'sec=poison; Domain=.sec.gov; Path=/',
    ]);
    jar.setFromResponse('https://notxueqiu.com/', [
      'sid=spoof; Domain=xueqiu.com; Path=/',
    ]);
    // 单标签顶级域与二级公共后缀一律拒绝
    jar.setFromResponse('https://www.cninfo.com.cn/new/', [
      'a=1; Domain=com.cn; Path=/',
      'b=2; Domain=.cn; Path=/',
    ]);
    jar.setFromResponse('https://api.eastmoney.com/', [
      'c=3; Domain=com; Path=/',
    ]);
    // IP 地址主机不得通配后缀
    jar.setFromResponse('https://127.0.0.1/', [
      'ip=bad; Domain=0.1; Path=/',
      'ip_ok=1; Path=/',
    ]);

    expect(jar.getCookieHeader('https://xueqiu.com/')).toBeUndefined();
    expect(jar.getCookieHeader('https://data.sec.gov/')).toBeUndefined();
    expect(jar.getCookieHeader('https://www.cninfo.com.cn/')).toBeUndefined();
    expect(jar.getCookieHeader('https://api.eastmoney.com/')).toBeUndefined();
    expect(jar.getCookieHeader('https://127.0.0.1/')).toBe('ip_ok=1');
    expect(jar.size).toBe(1);
  });

  it('强制执行 Secure 属性（仅 HTTPS 写入与发送）并忽略空 Max-Age', () => {
    const jar = new CookieJar();
    // 非 HTTPS 响应不得写入 Secure Cookie
    jar.setFromResponse('http://www.cninfo.com.cn/', [
      'insecure_set=1; Secure; Path=/',
    ]);
    expect(jar.getCookieHeader('https://www.cninfo.com.cn/')).toBeUndefined();

    // HTTPS 下写入的 Secure Cookie 不会向 HTTP 明文发送
    jar.setFromResponse('https://www.cninfo.com.cn/', [
      'secret=top; Domain=.cninfo.com.cn; Path=/; Secure',
      'plain=ok; Domain=.cninfo.com.cn; Path=/; Max-Age=',
    ]);
    jar.setCookie('https://www.cninfo.com.cn/', 'manual_sec', 'v2', {
      domain: '.cninfo.com.cn',
      secure: true,
    });

    expect(jar.getCookieHeader('https://www.cninfo.com.cn/api')).toBe(
      'secret=top; plain=ok; manual_sec=v2'
    );
    expect(jar.getCookieHeader('http://www.cninfo.com.cn/api')).toBe('plain=ok');
  });
});

describe('SessionManager & NodeHttpClient', () => {
  it('按预热、首次响应和重试各自的最终 URL 存储 Cookie', async () => {
    const original = 'https://api.example.test/';
    function response(url: string, cookie: string, status = 200): Response {
      return Object.defineProperty(new Response('{}', {
        status, headers: { 'Set-Cookie': cookie },
      }), 'url', { value: url });
    }
    let calls = 0;
    let warmups = 0;
    const client = new NodeHttpClient({
      fetchImpl: async (input) => {
        if (String(input).endsWith('/warmup')) return response('https://login.test/', 'warm=ok; Secure');
        if (++calls === 1) return response('https://first.test/', 'first=ok', 401);
        if (calls === 2) return response('https://retry.test/', 'retry=ok; Secure');
        if (calls === 3) return response('http://plain.test/', 'rejected=1; Secure');
        return new Response('{}', { headers: { 'Set-Cookie': 'fallback=ok' } });
      },
      sessions: [{
        domain: 'api.example.test',
        init: async (jar, fetchImpl) => {
          await fetchImpl(original + 'warmup');
          jar.setCookie(original, 'session', String(++warmups));
        },
      }],
    });
    try {
      for (const path of ['retry', 'downgrade', 'fallback']) {
        await client.get(original + path, { responseType: 'json', hostFallback: false });
      }
      const jar = client.cookieJar;
      expect(jar.getCookieHeader(original)).toBe('session=2; fallback=ok');
      expect(jar.getCookieHeader('https://login.test/')).toBe('warm=ok');
      expect(jar.getCookieHeader('https://first.test/')).toBe('first=ok');
      expect(jar.getCookieHeader('https://retry.test/')).toBe('retry=ok');
      expect(jar.getCookieHeader('https://plain.test/')).toBeUndefined();
    } finally {
      await client.close();
    }
  });

  it('并发预热会话去重，自动附带 Referer / Cookie，并在 401 时刷新重放', async () => {
    let initCalls = 0;
    let apiCalls = 0;

    const customFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const headers = new Headers(init?.headers);
      if (url === 'https://hq.sinajs.cn/list=sh600519') {
        expect(headers.get('referer')).toBe('https://finance.sina.com.cn/');
        const bytes = new Uint8Array([0xb9, 0xf3, 0xd6, 0xdd]); // GBK "贵州"
        return new Response(bytes, { status: 200 });
      }
      if (url === 'https://stock.xueqiu.com/api/test') {
        apiCalls++;
        if (headers.get('cookie') === 'token=v1') {
          return new Response('unauthorized', { status: 401 });
        }
        return new Response(JSON.stringify({ ok: true, cookie: headers.get('cookie') }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response('not found', { status: 404 });
    });

    const client = new NodeHttpClient({
      fetchImpl: customFetch as typeof fetch,
      retry: { maxRetries: 0 },
      sessions: [
        {
          domain: 'xueqiu.com',
          init: async (jar) => {
            initCalls++;
            jar.setCookie('https://xueqiu.com/', 'token', initCalls === 1 ? 'v1' : 'v2', {
              domain: '.xueqiu.com',
              maxAgeSeconds: 60,
            });
          },
        },
      ],
    });

    // 验证自动附加新浪 Referer + GBK 解码
    const gbkText = await client.getGBK('https://hq.sinajs.cn/list=sh600519', {
      provider: 'sina',
    });
    expect(gbkText).toBe('贵州');

    // 验证会话自动预热 + 401 强刷重放
    const res = await client.get<{ ok: boolean; cookie: string }>(
      'https://stock.xueqiu.com/api/test',
      { responseType: 'json', hostFallback: false }
    );
    expect(res).toEqual({ ok: true, cookie: 'token=v2' });
    expect(initCalls).toBe(2);
    expect(apiCalls).toBe(2);

    // 验证 POST JSON 支持
    await client.close();
  });

  it('SessionManager 并发 ensureSession 只触发一次预热', async () => {
    const jar = new CookieJar();
    const mgr = new SessionManager(jar);
    let runs = 0;
    mgr.register({
      domain: 'example.com',
      init: async () => {
        runs++;
        await new Promise((r) => setTimeout(r, 15));
        jar.setCookie('https://example.com/', 'sid', '1', 60);
      },
    });

    await Promise.all([
      mgr.ensureSession('https://api.example.com/1'),
      mgr.ensureSession('https://api.example.com/2'),
      mgr.ensureSession('https://api.example.com/3'),
    ]);
    expect(runs).toBe(1);
  });
});

describe('ProxyPool', () => {
  it('支持代理池轮换与失败节点冷却跳过', async () => {
    const pool = new ProxyPool({
      proxy: ['http://127.0.0.1:8001', 'http://127.0.0.1:8002'],
      cooldownMs: 60_000,
    });
    const p1 = pool.acquire({ provider: 'eastmoney', url: 'https://a.com' });
    const p2 = pool.acquire({ provider: 'eastmoney', url: 'https://a.com' });
    expect(p1?.url).toBe('http://127.0.0.1:8001');
    expect(p2?.url).toBe('http://127.0.0.1:8002');

    pool.markFailure('http://127.0.0.1:8001');
    const p3 = pool.acquire({ provider: 'eastmoney', url: 'https://a.com' });
    const p4 = pool.acquire({ provider: 'eastmoney', url: 'https://a.com' });
    expect(p3?.url).toBe('http://127.0.0.1:8002');
    expect(p4?.url).toBe('http://127.0.0.1:8002');

    await pool.close();
  });

  it('NodeHttpClient 每次请求严格只调用一次 proxyPool.acquire，避免双节点代理轮换失效', async () => {
    const acquiredUrls: Array<string | undefined> = [];
    const seenDispatchers: unknown[] = [];

    const customFetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      seenDispatchers.push((init as Record<string, unknown> | undefined)?.dispatcher);
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const client = new NodeHttpClient({
      fetchImpl: customFetch as typeof fetch,
      retry: { maxRetries: 0 },
      proxy: ['http://127.0.0.1:8001', 'http://127.0.0.1:8002'],
    });
    const origAcquire = client.proxyPool!.acquire.bind(client.proxyPool!);
    const acquireSpy = vi
      .spyOn(client.proxyPool!, 'acquire')
      .mockImplementation((ctx) => {
        const res = origAcquire(ctx);
        acquiredUrls.push(res?.url);
        return res;
      });

    await client.get('https://example.com/1', { responseType: 'json', hostFallback: false });
    await client.get('https://example.com/2', { responseType: 'json', hostFallback: false });

    expect(acquireSpy).toHaveBeenCalledTimes(2);
    expect(acquiredUrls).toEqual(['http://127.0.0.1:8001', 'http://127.0.0.1:8002']);
    expect(seenDispatchers[0]).toBeDefined();
    expect(seenDispatchers[1]).toBeDefined();
    expect(seenDispatchers[0]).not.toBe(seenDispatchers[1]);

    await client.close();
  });

  it('动态代理函数接收真实 provider 名称（而非硬编码 node），且 Provider 熔断器彼此隔离、SEC 合规 UA 不被轮换覆盖', async () => {
    const seenContexts: Array<{ provider: string; url: string }> = [];
    const seenUserAgents = new Map<string, string>();

    const customFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const headers = new Headers(init?.headers);
      seenUserAgents.set(url, headers.get('user-agent') ?? '');
      if (url.includes('quote.cnbc.com')) {
        throw new TypeError('cnbc network down');
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const client = new NodeHttpClient({
      fetchImpl: customFetch as typeof fetch,
      retry: { maxRetries: 0 },
      rotateUserAgent: true,
      secUserAgent: 'my-quant-bot ops@example.com',
      circuitBreaker: { failureThreshold: 1, resetTimeout: 30_000 },
      proxyCooldownMs: 30_000,
      proxy: (ctx) => {
        seenContexts.push(ctx);
        return ctx.provider === 'cnbc' || ctx.provider === 'sec'
          ? 'http://127.0.0.1:8899'
          : undefined;
      },
    });

    await expect(
      client.get('https://quote.cnbc.com/test', { responseType: 'json', hostFallback: false })
    ).rejects.toMatchObject({ provider: 'cnbc' });

    // 动态代理失败已被记录冷却
    expect(client.proxyPool.isCooling('http://127.0.0.1:8899')).toBe(true);

    // cnbc 熔断已打开，但 sec 与 cninfo 拥有独立熔断器，不受 cnbc 故障连坐影响
    await expect(
      client.get('https://data.sec.gov/submissions/CIK0000320193.json', {
        responseType: 'json',
        hostFallback: false,
      })
    ).resolves.toEqual({ ok: true });

    expect(seenContexts.map((c) => c.provider)).toEqual(['cnbc', 'sec']);
    // 即使开启了 rotateUserAgent: true，SEC 请求仍保留合规 secUserAgent
    expect(seenUserAgents.get('https://data.sec.gov/submissions/CIK0000320193.json')).toBe(
      'my-quant-bot ops@example.com'
    );

    await client.close();
  });
});

describe('FileCacheStore', () => {
  let tmpDir = '';

  afterEach(async () => {
    if (tmpDir) {
      await rm(tmpDir, { recursive: true, force: true });
      tmpDir = '';
    }
  });

  it('原子持久化读写、TTL 过期清理与 delete/clear', async () => {
    tmpDir = await mkdtemp(join(tmpdir(), 'stock-node-cache-'));
    const store = new FileCacheStore({ dir: tmpDir, defaultTTL: 60_000 });

    expect(await store.get('missing')).toBeUndefined();
    await store.set('k1', { price: 1460, tags: ['白酒'] });
    expect(await store.get('k1')).toEqual({ price: 1460, tags: ['白酒'] });

    // 短 TTL 过期
    await store.set('short', 'bye', 10);
    await new Promise((r) => setTimeout(r, 25));
    expect(await store.get('short')).toBeUndefined();

    await store.delete('k1');
    expect(await store.get('k1')).toBeUndefined();

    await store.set('k2', 42);
    await store.clear();
    expect(await store.get('k2')).toBeUndefined();

    // cleanup 主动清理磁盘已过期文件并保留未过期文件
    await store.set('expired-disk', { a: 1 }, 5);
    await store.set('fresh-disk', { a: 2 }, 60_000);
    await new Promise((r) => setTimeout(r, 20));
    const removed = await store.cleanup();
    expect(removed).toBe(1);
    expect(await store.get('fresh-disk')).toEqual({ a: 2 });
  });

  it('clear 和 cleanup 保留缓存目录中不属于 SDK 的文件', async () => {
    tmpDir = await mkdtemp(join(tmpdir(), 'stock-node-cache-'));
    const store = new FileCacheStore({ dir: tmpDir });
    const unrelatedFiles = [
      join(tmpDir, 'project.json'),
      join(tmpDir, 'config', 'app.json'),
      join(tmpDir, 'ab', `ab${'0'.repeat(62)}.json`),
    ];
    await mkdir(join(tmpDir, 'ab'));
    await mkdir(join(tmpDir, 'config'));
    for (const file of unrelatedFiles) await writeFile(file, '{"name":"existing"}');
    await store.set('expired', 1, 10);
    await store.set('current', 2, 0);

    expect(await store.cleanup(Date.now() + 60_000)).toBe(1);
    expect(await store.get('current')).toBe(2);
    await store.clear();
    expect(await store.get('current')).toBeUndefined();
    for (const file of unrelatedFiles) {
      expect(await readFile(file, 'utf8')).toBe('{"name":"existing"}');
    }
  });
});

describe('SEC 合规限流与 SEC_USER_AGENT', () => {
  afterEach(() => {
    vi.useRealTimers();
    delete process.env.SEC_USER_AGENT;
  });

  it('高全局 rateLimit 不会覆盖 SEC 5 req/s, maxBurst: 1 保护，更严格限流与显式覆盖仍生效', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );

    // 1. 高全局 rateLimit 不可放宽 SEC 保护
    const highGlobalClient = new NodeHttpClient({
      fetchImpl: fetchMock as typeof fetch,
      retry: { maxRetries: 0 },
      rateLimit: { requestsPerSecond: 30, maxBurst: 20 },
    });

    const p1 = highGlobalClient.get('https://data.sec.gov/1', { hostFallback: false });
    const p2 = highGlobalClient.get('https://data.sec.gov/2', { hostFallback: false });
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(100);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(150);
    await Promise.all([p1, p2]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await highGlobalClient.close();

    // 2. 更严格全局 rateLimit 对 SEC 仍然生效（2 req/s -> 间隔 500ms）
    fetchMock.mockClear();
    const strictGlobalClient = new NodeHttpClient({
      fetchImpl: fetchMock as typeof fetch,
      retry: { maxRetries: 0 },
      rateLimit: { requestsPerSecond: 2, maxBurst: 1 },
    });

    const s1 = strictGlobalClient.get('https://data.sec.gov/1', { hostFallback: false });
    const s2 = strictGlobalClient.get('https://data.sec.gov/2', { hostFallback: false });
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(300);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(250);
    await Promise.all([s1, s2]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await strictGlobalClient.close();

    // 3. 显式 providerPolicies.sec.rateLimit 可正常覆盖
    fetchMock.mockClear();
    const explicitSecClient = new NodeHttpClient({
      fetchImpl: fetchMock as typeof fetch,
      retry: { maxRetries: 0 },
      rateLimit: { requestsPerSecond: 30, maxBurst: 20 },
      providerPolicies: {
        sec: { rateLimit: { requestsPerSecond: 10, maxBurst: 2 } },
      },
    });

    const e1 = explicitSecClient.get('https://data.sec.gov/1', { hostFallback: false });
    const e2 = explicitSecClient.get('https://data.sec.gov/2', { hostFallback: false });
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await Promise.all([e1, e2]);
    await explicitSecClient.close();
  });

  it('局部覆盖 providerPolicies.sec.rateLimit 不继承高全局字段，且非正数配置受保护', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );

    // 1. 仅覆盖 requestsPerSecond 时，maxBurst 必须维持 1（不得继承全局的 20）
    const rpsOnlyClient = new NodeHttpClient({
      fetchImpl: fetchMock as typeof fetch,
      retry: { maxRetries: 0 },
      rateLimit: { requestsPerSecond: 30, maxBurst: 20 },
      providerPolicies: {
        sec: { rateLimit: { requestsPerSecond: 8 } },
      },
    });

    const r1 = rpsOnlyClient.get('https://data.sec.gov/1', { hostFallback: false });
    const r2 = rpsOnlyClient.get('https://data.sec.gov/2', { hostFallback: false });
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(50);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(100);
    await Promise.all([r1, r2]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await rpsOnlyClient.close();

    // 2. 仅覆盖 maxBurst 时，requestsPerSecond 必须维持 5（不得继承全局的 30）
    fetchMock.mockClear();
    const burstOnlyClient = new NodeHttpClient({
      fetchImpl: fetchMock as typeof fetch,
      retry: { maxRetries: 0 },
      rateLimit: { requestsPerSecond: 30, maxBurst: 20 },
      providerPolicies: {
        sec: { rateLimit: { maxBurst: 2 } },
      },
    });

    const b1 = burstOnlyClient.get('https://data.sec.gov/1', { hostFallback: false });
    const b2 = burstOnlyClient.get('https://data.sec.gov/2', { hostFallback: false });
    const b3 = burstOnlyClient.get('https://data.sec.gov/3', { hostFallback: false });
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(100);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(150);
    await Promise.all([b1, b2, b3]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    await burstOnlyClient.close();

    // 3. 传入 0 / 非正数限流配置时回退默认 SEC 保护，不卡死
    fetchMock.mockClear();
    const zeroLimitClient = new NodeHttpClient({
      fetchImpl: fetchMock as typeof fetch,
      retry: { maxRetries: 0 },
      rateLimit: { requestsPerSecond: 0, maxBurst: 0 },
    });

    const z1 = zeroLimitClient.get('https://data.sec.gov/1', { hostFallback: false });
    const z2 = zeroLimitClient.get('https://data.sec.gov/2', { hostFallback: false });
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(100);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(150);
    await Promise.all([z1, z2]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await zeroLimitClient.close();
  });

  it('未传 options.secUserAgent 时回退读取 process.env.SEC_USER_AGENT', async () => {
    const prevEnv = process.env.SEC_USER_AGENT;
    try {
      process.env.SEC_USER_AGENT = 'env-quant-app ops@env.example';
      const seenUas: string[] = [];
      const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        seenUas.push(new Headers(init?.headers).get('user-agent') ?? '');
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      });

      const client = new NodeHttpClient({
        fetchImpl: fetchMock as typeof fetch,
        retry: { maxRetries: 0 },
      });
      expect(client.secUserAgent).toBe('env-quant-app ops@env.example');
      await client.get('https://data.sec.gov/submissions/CIK0000320193.json', {
        responseType: 'json',
        hostFallback: false,
      });
      expect(seenUas).toEqual(['env-quant-app ops@env.example']);
      await client.close();
    } finally {
      if (prevEnv === undefined) {
        delete process.env.SEC_USER_AGENT;
      } else {
        process.env.SEC_USER_AGENT = prevEnv;
      }
    }
  });
});
