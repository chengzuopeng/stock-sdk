// Exercise the actual published file set without access to the repository's modules.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = 'packages/stock-sdk';
const temp = mkdtempSync(join(tmpdir(), 'stock-sdk-consumer-'));
const run = (command, args, input) =>
  execFileSync(command, args, { cwd: temp, encoding: 'utf8', timeout: 90000, input });

try {
  const [packed] = JSON.parse(
    execFileSync('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', temp], { cwd: dir })
  );
  assert.equal(packed.name, 'stock-sdk');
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
  const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
  run(process.execPath, [tsc, '--noEmit', '--strict', '--module', 'ESNext',
    '--moduleResolution', 'bundler', '--target', 'ES2020', 'consumer.ts']);

  const cli = join(root, pkg.bin['stock-sdk']);
  assert.equal(run(process.execPath, [cli, '--version']).trim(), pkg.version);
  const ping = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' });
  const reply = JSON.parse(run(process.execPath, [cli, 'mcp'], ping + '\n'));
  assert.deepEqual(reply, { jsonrpc: '2.0', id: 1, result: {} });
  console.log('Packed stock-sdk passed ESM, CommonJS, TypeScript, CLI and MCP checks');
} finally {
  rmSync(temp, { recursive: true, force: true });
}
