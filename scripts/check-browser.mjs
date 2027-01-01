// Run the built Playground in real browser engines. Serve the exact CDN URLs
// from local artifacts, including split ESM chunks, without publishing first.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { chromium, firefox, webkit } from 'playwright';

const site = 'website/.vitepress/dist';
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const cdn = 'https://unpkg.com/stock-sdk@' + version + '/dist/';
const nodeProjectLink = 'a[href="https://github.com/chengzuopeng/stock-node-sdk"]';
const base = readFileSync(site + '/index.html', 'utf8').includes('"/stock-sdk/assets/')
  ? '/stock-sdk/' : '/';
// Canonical links use the custom domain even when the asset base is /stock-sdk/.
const sitemap = readFileSync(site + '/sitemap.xml', 'utf8');
for (const locale of ['', 'en/']) {
  assert.ok(sitemap.includes(`<loc>https://stock-sdk.linkdiary.cn/${locale}guide/getting-started</loc>`));
}
assert.doesNotMatch(sitemap, /guide\/node-sdk|api\/node-extensions/);

const engines = { chromium, firefox, webkit };
const selected = process.argv.slice(2);
const cors = { 'Access-Control-Allow-Origin': '*' };

async function serve(route) {
  const url = new URL(route.request().url());
  if (url.hostname === 'docs.test' && url.pathname.startsWith(base)) {
    const file = site + '/' + url.pathname.slice(base.length) + (url.pathname.endsWith('/') ? 'index.html' : '');
    if (existsSync(file)) return route.fulfill({ path: file });
    return route.fulfill({ status: 404 });
  }
  if (url.href.startsWith(cdn)) {
    const file = 'dist/' + url.pathname.split('/').pop();
    return route.fulfill({ path: file, contentType: 'text/javascript', headers: cors });
  }
  if (url.hostname === 'qt.gtimg.cn') {
    // GBK-encoded 贵州茅台 between the first and second field separators.
    const body = Buffer.concat([
      Buffer.from('v_s_sh600519="1~'),
      Buffer.from('b9f3d6ddc3a9cca8', 'hex'),
      Buffer.from('~600519~123.45~0~0~10~20";'),
    ]);
    return route.fulfill({ body, headers: cors });
  }
  if (url.hostname === 'smartbox.gtimg.cn') {
    const code = url.searchParams.get('q') === '600519' ? '600519' : '600036';
    return route.fulfill({ contentType: 'text/javascript', body: `v_hint="sh~${code}~demo~demo~GP";` });
  }
  // No analytics, remote fonts or other external services.
  return route.fulfill({ status: 204, headers: cors });
}

for (const name of selected.length ? selected : Object.keys(engines)) {
  const executablePath = name === 'chromium' ? process.env.CHROMIUM_PATH : undefined;
  const browser = await engines[name].launch({ executablePath });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/*', serve);
    for (const locale of ['', 'en/']) {
      const home = 'https://docs.test' + base + locale;
      await page.goto(home);
      for (const section of ['.hero-links', '.home-related']) {
        assert.ok(await page.locator(section + ' ' + nodeProjectLink).isVisible(), home + section);
      }
      assert.equal(await page.locator('.VPNavBarMenuGroup ' + nodeProjectLink).count(), 1);

      await page.goto(home + 'playground/');
      await page.waitForFunction(() => !!window.sdk);
      assert.ok(await page.locator('.runtime-notice ' + nodeProjectLink).isVisible(), home + 'playground/');
      await page.locator('.btn-toggle-code').click();
      // WebKit can report empty innerText while Vue is expanding the panel.
      const snippet = page.locator('.code-example-section:not(.expand-enter-active) pre.shiki code');
      await snippet.locator('span[style]').first().waitFor({ state: 'visible' });
      assert.match(await snippet.textContent(), /sdk\.quotes\.cn\(/);
      const result = await page.evaluate(async (cdn) => {
        const { sdk } = window;
        const { StockSDK } = await import(cdn + 'index.js');
        const { calcMA } = await import(cdn + 'indicators.js');
        const [quote] = await sdk.quotes.cnSimple(['600519']);
        const matches = await Promise.all(['600519', '600036'].map((q) => sdk.search(q)));
        return {
          loaded: sdk instanceof StockSDK,
          holiday: sdk.calendar.marketStatus('A', new Date('2027-01-01T02:00:00Z')),
          earlyClose: sdk.calendar.marketStatus('US', new Date('2027-11-26T18:00:00Z')),
          quote: [quote.name, quote.price],
          search: matches.map(([row]) => row.code),
          cleaned: window.v_hint === undefined,
          indicator: typeof calcMA,
        };
      }, cdn);
      assert.deepEqual(result, {
        loaded: true, holiday: 'closed', earlyClose: 'after_hours', quote: ['贵州茅台', 123.45], search: ['sh600519', 'sh600036'],
        cleaned: true, indicator: 'function',
      });
    }
    assert.deepEqual(errors, []);
    console.log(name, 'passed bilingual project links, Playgrounds, ESM, GBK quotes and concurrent script searches');
  } finally {
    await browser.close();
  }
}
