# 安装

在浏览器中直接获取股票行情。无需后端服务或 Python，零运行时依赖。使用 TypeScript 查询 A 股、港股、美股、基金、期货与期权，计算技术指标和回测策略。

## 安装包

```bash
npm install stock-sdk
# 或 pnpm add stock-sdk / yarn add stock-sdk
```

可在浏览器使用 ESM。命令行和 MCP 需要 Node.js 18 或更高版本。

> 如果你的 Node.js 服务需要更多数据源，或要查询财务指标和历史估值，请查看独立项目 [stock-node-sdk](https://github.com/chengzuopeng/stock-node-sdk)。

## 主入口导入

从主入口导入 `StockSDK` 类即可使用全部命名空间 API：

```ts
import { StockSDK } from 'stock-sdk'

const sdk = new StockSDK()
const quotes = await sdk.quotes.cn(['sh600519'])
```

CommonJS 同样可用：

```js
const { StockSDK } = require('stock-sdk')
```

## 按需导入（subpath）

纯计算能力通过 subpath 单独导出。只用指标、信号或符号解析时，**不会拖入请求层与全部 provider**，对 tree-shaking 友好：

```ts
// 技术指标计算函数
import { calcMA, calcMACD, calcBOLL, addIndicators } from 'stock-sdk/indicators'

// 信号识别（金叉 / 死叉 / 超买 / 超卖等）
import { calcSignals } from 'stock-sdk/signals'

// 符号解析
import { normalizeSymbol } from 'stock-sdk/symbols'
import type { SymbolRef } from 'stock-sdk/symbols'
```

可用的 subpath 入口：

| 入口 | 内容 |
|---|---|
| `stock-sdk` | 主库：`StockSDK` 与全部命名空间 API |
| `stock-sdk/indicators` | 14 个技术指标计算函数 + `addIndicators` |
| `stock-sdk/signals` | 信号识别 `calcSignals` |
| `stock-sdk/symbols` | `normalizeSymbol`、`SymbolRef` 等符号类型 |
| `stock-sdk/screener` | 选股器与回测引擎 |
| `stock-sdk/cache` | 可注入的统一缓存层低层 API |
| `stock-sdk/errors` | 统一错误类型 `SdkError` 与错误码 |

子路径均提供 ESM、CommonJS 和 TypeScript 声明。

## CLI

`stock-sdk` 自带命令行工具，安装后即可在终端查询行情。

```bash
# 一次性运行
npx stock-sdk quote sh600519
npx stock-sdk kline 600519 --period daily
```

CLI 默认输出 JSON（管道友好），详见 [CLI 命令总览](/cli/)。

## MCP

可在终端启动内置的 MCP 服务。

```bash
npx stock-sdk mcp
```

MCP 协议为零依赖手写的最小实现（`stdio + tools`），开箱即用。各 AI 客户端的接入配置见 [MCP 安装配置](/mcp/installation)。

> CLI 与 MCP 走独立入口，`import { StockSDK } from 'stock-sdk'` 时它们的代码**一字节都不会进用户 bundle**，主包始终保持零依赖。

## 下一步

- [快速开始](/guide/getting-started)：10 行命名空间 demo。
- [符号与代码规则](/guide/symbols)：`string` 与 `SymbolRef` 的写法约定。
