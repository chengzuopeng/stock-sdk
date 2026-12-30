# Installation

Fetch quotes and historical prices directly in the browser. Analyze mainland Chinese, Hong Kong and US stocks, funds, futures and options in TypeScript without a backend, Python or runtime dependencies.

## Install the package

```bash
npm install stock-sdk
# or pnpm add stock-sdk / yarn add stock-sdk
```

Use ESM in the browser. The CLI and MCP server require Node.js 18 or later.

> If your Node.js service needs additional providers or APIs for financial metrics and historical valuations, see the standalone [stock-node-sdk](https://github.com/chengzuopeng/stock-node-sdk) project.

## Main entry import

Import the `StockSDK` class from the main entry to access every namespaced API:

```ts
import { StockSDK } from 'stock-sdk'

const sdk = new StockSDK()
const quotes = await sdk.quotes.cn(['sh600519'])
```

CommonJS works too:

```js
const { StockSDK } = require('stock-sdk')
```

## Import on demand (subpath)

Pure-computation capabilities are exported via subpaths. When you only need indicators, signals or symbol parsing, **the request layer and all providers stay out of your bundle** — friendly to tree-shaking:

```ts
// Technical-indicator functions
import { calcMA, calcMACD, calcBOLL, addIndicators } from 'stock-sdk/indicators'

// Signal detection (golden / death cross, overbought / oversold, etc.)
import { calcSignals } from 'stock-sdk/signals'

// Symbol parsing
import { normalizeSymbol } from 'stock-sdk/symbols'
import type { SymbolRef } from 'stock-sdk/symbols'
```

Available subpath entries:

| Entry | Contents |
|---|---|
| `stock-sdk` | Main library: `StockSDK` and every namespaced API |
| `stock-sdk/indicators` | 14 technical-indicator functions + `addIndicators` |
| `stock-sdk/signals` | Signal detection `calcSignals` |
| `stock-sdk/symbols` | `normalizeSymbol`, `SymbolRef` and symbol types |
| `stock-sdk/screener` | Screener and backtest engine |
| `stock-sdk/cache` | Low-level API of the injectable cache layer |
| `stock-sdk/errors` | Unified error type `SdkError` and error codes |

The subpaths include ESM, CommonJS and TypeScript declarations.

## CLI

The CLI is included in `stock-sdk`.

```bash
# Run once
npx stock-sdk quote sh600519
npx stock-sdk kline 600519 --period daily
```

The CLI outputs JSON by default (pipe-friendly). See the [CLI overview](/en/cli/).

## MCP

Start the MCP server from a terminal.

```bash
npx stock-sdk mcp
```

The MCP protocol is a hand-written minimal implementation (`stdio + tools`) that works out of the box. See [MCP installation](/en/mcp/installation) for per-client configuration.

> CLI and MCP live behind separate entries. When you `import { StockSDK } from 'stock-sdk'`, **not a single byte of their code enters your bundle**, and the main package stays zero-dependency.

## Next steps

- [Quick Start](/en/guide/getting-started): a 10-line namespaced demo.
- [Symbols & Codes](/en/guide/symbols): how to write `string` and `SymbolRef`.
