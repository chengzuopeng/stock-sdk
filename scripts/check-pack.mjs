// Exercise the actual published file set without access to the repository's modules.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const temp = mkdtempSync(join(tmpdir(), 'stock-sdk-consumer-'));
const run = (command, args, input) =>
  execFileSync(command, args, { cwd: temp, encoding: 'utf8', timeout: 90000, input });

try {
  // Publish passes the exact pnpm tarball. Local checks can still pack the working tree.
  const target = process.argv[2] ?? '.';
  const report = JSON.parse(
    execFileSync('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', temp, target])
  );
  // npm <12 returns an array. npm 12 keys the same entries by package name.
  const packages = Object.values(report);
  assert.equal(packages.length, 1, 'Expected npm pack to produce exactly one package');
  const [packed] = packages;
  assert.equal(packed.name, 'stock-sdk');
  assert.equal(packed.version, JSON.parse(readFileSync('package.json', 'utf8')).version);
  assert.equal(packed.filename, `stock-sdk-${packed.version}.tgz`);
  for (const { path } of packed.files) {
    assert.match(path, /^(dist\/|README(?:_EN)?\.md$|LICENSE$|package\.json$)/);
  }
  writeFileSync(join(temp, 'package.json'), '{"private":true,"type":"module"}');
  run('npm', ['install', '--offline', '--no-audit', '--no-fund', '--ignore-scripts', './' + packed.filename]);
  const root = join(temp, 'node_modules/stock-sdk');
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  assert.deepEqual(Object.keys(pkg.dependencies ?? {}), []);
  const entries = ['', '/cache', '/errors', '/indicators', '/mcp', '/screener', '/signals', '/symbols'];
  const imports = entries.map((suffix) => 'stock-sdk' + suffix);
  writeFileSync(join(temp, 'consumer.mjs'), `
    import assert from 'node:assert/strict';
    import { createRequire } from 'node:module';
    const require = createRequire(import.meta.url);
    for (const name of ${JSON.stringify(imports)}) {
      const cjs = require(name);
      const esm = await import(name);
      assert.ok(Object.keys(esm).length, name);
      assert.deepEqual(Object.keys(cjs).sort(), Object.keys(esm).sort(), name);
    }
    assert.equal(require('stock-sdk/package.json').version, ${JSON.stringify(pkg.version)});
  `);
  run(process.execPath, ['consumer.mjs']);

  // Type-only exports consumed by existing 2.x applications must continue to resolve.
  writeFileSync(join(temp, 'consumer.ts'), `
    ${imports.map((name, i) => "import * as m" + i + " from '" + name + "';").join('\n')}
    import type {
      MarketNewsFlash, StockAnnouncement, NewsFlashOptions, AnnouncementQueryOptions,
      TopShareholder, ShareholderCount, ConvertibleBondItem, CorporateQueryOptions,
      FinancialFiling, FinancialReportingMetadata, FinancialIndicator, IncomeStatement,
      BalanceSheet, CashFlowStatement, PerformanceForecast, PerformanceExpress,
      FinancialQueryOptions, FinancialStatementQueryOptions, FinancialFlowQueryOptions,
      PerformanceListOptions, ProviderName,
    } from 'stock-sdk';
    const source: ProviderName = 'sec';
    const sdk = new m0.StockSDK();
    sdk.quotes.cn(['600519']);
    sdk.reference.listingDates({ symbol: '600519' });
  `);
  // Check the actual bilingual examples against the tarball. Short guide snippets
  // reuse the SDK instance and daily bars introduced in their preceding sections.
  const pages = [
    'guide/getting-started', 'guide/dividend-adjustment', 'guide/indicators',
    'guide/futures-options', 'api/batch', 'api/quotes', 'api/kline', 'api/search', 'api/screener',
  ];
  const examples = [];
  for (const locale of ['', 'en/']) {
    const docs = pages.map((page) => `website/${locale}${page}.md`);
    docs.push(locale ? 'README_EN.md' : 'README.md');
    for (const file of docs) {
      const markdown = readFileSync(file, 'utf8');
      const before = examples.length;
      for (const match of markdown.matchAll(/^```ts\n([\s\S]*?)^```$/gm)) {
        const code = match[1];
        if (!/^import |\bsdk\./m.test(code)) continue;
        const line = markdown.slice(0, match.index).split('\n').length + 1;
        const name = file.replaceAll('/', '-') + '-' + line + '.ts';
        const setup = ['export {}'];
        if (file.startsWith('website/') && !/\bconst sdk\b/.test(code)) {
          setup.push("declare const sdk: import('stock-sdk').StockSDK");
        }
        for (const bars of ['kline', 'klines']) {
          if (code.includes(`(${bars},`) && !code.includes(`const ${bars} =`) && file.startsWith('website/')) {
            setup.push(`declare const ${bars}: Awaited<ReturnType<typeof sdk.kline.cn>>`);
          }
        }
        writeFileSync(join(temp, name), [...setup, code].join('\n'));
        examples.push(name);
      }
      assert.ok(examples.length > before, 'No TypeScript examples found in ' + file);
    }
  }
  const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
  run(process.execPath, [tsc, '--noEmit', '--strict', '--module', 'ESNext',
    '--moduleResolution', 'bundler', '--target', 'ES2020', 'consumer.ts', ...examples]);
  console.log(`Checked ${examples.length} documentation examples against the tarball`);

  const cli = join(root, pkg.bin['stock-sdk']);
  assert.equal(run(process.execPath, [cli, '--version']).trim(), pkg.version);
  const ping = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' });
  const reply = JSON.parse(run(process.execPath, [cli, 'mcp'], ping + '\n'));
  assert.deepEqual(reply, { jsonrpc: '2.0', id: 1, result: {} });
  console.log('Packed stock-sdk passed ESM, CommonJS, TypeScript, CLI and MCP checks');
} catch (error) {
  if (error.stdout) console.error(String(error.stdout));
  throw error;
} finally {
  rmSync(temp, { recursive: true, force: true });
}
