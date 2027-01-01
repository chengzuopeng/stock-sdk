# Stock SDK

[![npm version](https://img.shields.io/npm/v/stock-sdk.svg?label=stock-sdk)](https://www.npmjs.com/package/stock-sdk)
[![npm downloads](https://img.shields.io/npm/dm/stock-sdk.svg)](https://www.npmjs.com/package/stock-sdk)
[![license](https://img.shields.io/npm/l/stock-sdk)](https://github.com/chengzuopeng/stock-sdk/blob/master/LICENSE)
[![MCP](https://img.shields.io/badge/protocol-MCP-blue)](https://stock-sdk.linkdiary.cn/mcp/)

**[English](https://github.com/chengzuopeng/stock-sdk/blob/master/README_EN.md)** | 中文

**在浏览器中直接获取股票行情。** 无需搭建后端服务，无需 Python，零运行时依赖。用 TypeScript 获取 A 股、港股和美股行情，绘制 K 线、计算技术指标、筛选股票和回测策略。

[在线 Playground](https://stock-sdk.linkdiary.cn/playground/) · [快速开始](https://stock-sdk.linkdiary.cn/guide/getting-started) · [API 文档](https://stock-sdk.linkdiary.cn/api/) · [浏览器使用](https://stock-sdk.linkdiary.cn/guide/browser)

> **在做服务端行情系统或 AI 投研助手？** 浏览器对跨域请求和请求头有限制，私有 API 密钥也不宜放在前端，许多金融数据接口因此无法直接调用。
>
> [stock-node-sdk](https://github.com/chengzuopeng/stock-node-sdk) 专为 Node.js 和 AI Agent 设计，能接入更多数据源，提供跨市场行情、财务指标、历史估值和机构持仓等专业投研数据。部分股票缺少报价时，SDK 可自动向备选数据源补查，并标明数据来源、时效和仍缺失的标的，让行情服务更稳定。

## 安装与快速开始

```bash
npm install stock-sdk
```

```ts
import { StockSDK } from 'stock-sdk';

const sdk = new StockSDK();

// 命名空间 API（v2）— 符号写法容错，'600519' / 'sh600519' / '600519.SH' 都可
const quotes = await sdk.quotes.cnSimple(['sh000001', 'sz000858', 'sh600519']);
quotes.forEach((q) => {
  console.log(`${q.name}: ${q.price} (${q.changePercent}%)`);
});

// 历史 K 线 + 技术指标
const kline = await sdk.kline.withIndicators('600519', {
  period: 'daily',
  indicators: { ma: { periods: [5, 10, 20] }, macd: {} },
});

// 全市场 A 股行情（5000+ 股票，内置并发控制）
const all = await sdk.batch.cn({ concurrency: 5 });
console.log(`共 ${all.length} 只`);
```

浏览器请求受上游跨域策略和页面 CSP 限制。可在演练场直接测试当前网络下的访问情况。需要可视化行情时，用 `quotes` 和 `kline` 获取数据。已经有价格序列时，可以从 `stock-sdk/indicators` 按需导入纯计算函数，无需联网。

支持 ESM、CommonJS 和 TypeScript，兼容 Node.js 18+。

## A 股研究与市场情绪

> 以下七个方法需要 `stock-sdk` 2.6.0 或更高版本。

从个股反查板块与入选理由，查询股本变动和上市日期，或对比东财人气榜与同花顺小时热榜。不同平台的概念代码不能混用。

```ts
import { StockSDK } from 'stock-sdk'

const sdk = new StockSDK()
const codes = ['600519', 'sz000001', '300750.SZ']
const [boards, concepts] = await Promise.all([
  sdk.board.byStock(codes),
  sdk.board.concept.byStock(codes),
])
const ths = await sdk.board.concept.byStock(['300750'], { conceptSource: 'ths' })
const changes = await sdk.reference.shareCapital('000333', { pageSize: 5 })
const dates = await sdk.reference.listingDates({ symbol: '600519' })
const popularity = await sdk.sentiment.popularity({ pageSize: 20 })
const stocks = await sdk.sentiment.hotStocks({ pageSize: 20 })
const industries = await sdk.sentiment.hotBoards({ type: 'industry' })
```

[board](https://stock-sdk.linkdiary.cn/api/board) / [reference](https://stock-sdk.linkdiary.cn/api/reference) / [sentiment](https://stock-sdk.linkdiary.cn/api/sentiment)

## 信号 / 选股 / 回测

MACD 和 BIAS 仅在输出时舍入。计算 MACD 交叉时，请直接将带指标的 K 线传给 `calcSignals`，避免 JSON 序列化丢失舍入前的方向信息。

```ts
import { StockSDK } from 'stock-sdk';
import { calcSignals } from 'stock-sdk/signals';
import { screen, backtest } from 'stock-sdk/screener';

const sdk = new StockSDK();
const kline = await sdk.kline.withIndicators('600519', {
  indicators: { ma: [5, 20], rsi: true },
});
const all = await sdk.batch.cn();

// 金叉/死叉/超买超卖等事件识别（基于带指标的 K 线）
const signals = calcSignals(kline, {
  ma: { fast: 5, slow: 20 },
  rsi: {},
});

// 链式选股（输入任意行情数组，纯本地、无网络）
const picks = screen(all)
  .where((q) => q.pe != null && q.pe < 20)
  .where((q) => q.changePercent != null && q.changePercent > 3)
  .sortBy((q) => q.amount ?? 0)
  .top(20);

// 本地回测
const report = backtest({
  klines: kline,
  strategy: (bar, i, all) => 'hold', // 返回 'buy' | 'sell' | 'hold'
});
console.log(report.totalReturn, report.winRate, report.maxDrawdown);
```

---

## 请求治理与错误

```ts
import { StockSDK } from 'stock-sdk';
import { HttpError, getSdkErrorCode } from 'stock-sdk/errors';

const sdk = new StockSDK({
  retry: { maxRetries: 2, baseDelay: 500 },
  providerPolicies: {
    eastmoney: { timeout: 12000, rateLimit: { requestsPerSecond: 3, maxBurst: 3 } },
  },
});

try {
  await sdk.quotes.cnSimple(['sh600519']);
} catch (error) {
  // v2 对外只抛 SdkError，带统一 code
  if (error instanceof HttpError) console.log(error.status, error.statusText);
  console.log(getSdkErrorCode(error)); // HTTP_ERROR / NETWORK_ERROR / TIMEOUT / ABORTED / PARSE_ERROR ...
}
```

---

## 子路径导出（subpath）

只用纯计算（指标 / 符号 / 信号 / 选股）时，从 subpath 导入，bundle 不会拖入 `RequestClient` 与所有 provider：

```ts
// 14 个指标、共 17 个纯函数(MA 族含 calcSMA/calcEMA/calcWMA 三个变体):
// calcSMA / calcEMA / calcWMA / calcMA / calcMACD / calcBOLL / calcKDJ /
// calcRSI / calcWR / calcBIAS / calcCCI / calcATR / calcOBV / calcROC /
// calcDMI / calcSAR / calcKC
import { calcMACD, calcKDJ } from 'stock-sdk/indicators';
import { normalizeSymbol, toTencentSymbol } from 'stock-sdk/symbols';
import { calcSignals } from 'stock-sdk/signals';
import { screen, backtest } from 'stock-sdk/screener';
import { MemoryCacheStore, cacheThrough } from 'stock-sdk/cache';
import { SdkError, isSdkError, getSdkErrorCode } from 'stock-sdk/errors';
```

[`calcRSI`](https://stock-sdk.linkdiary.cn/api/indicators#calcrsi) 在初始价格全平时返回中性值 `50`。缺失价格及紧随其后的第一根 K 线返回 `null`。

[`calcCCI`](https://stock-sdk.linkdiary.cn/api/indicators#calccci) 在完整窗口内的典型价格仅有浮点舍入差异时返回 `0`，数据不足或窗口内缺少高、低、收任一价格时返回 `null`。

---

## 市场支持矩阵

不同市场的能力覆盖度差异较大，下表帮你快速判断 SDK 是否覆盖你的场景。

- ✅ 已支持 ｜ ⚠️ 部分支持（见备注）｜ ❌ 暂未实现 ｜ — 概念不适用

| 能力 | A 股 | 港股 | 美股 | 公募基金 | 期货 | 期权 |
|------|:----:|:----:|:----:|:--------:|:----:|:----:|
| 实时行情 | ✅ | ✅ | ✅ | ✅ | ✅ 全球期货 | ✅ ETF / 中金所 / 商品 |
| 历史 K 线（日/周/月） | ✅ | ✅ | ✅ | ⚠️ 场内 ETF/LOF | ✅ 国内 + 全球 | ✅ |
| 分钟 K 线（5/15/30/60） | ✅ | ✅ `kline.hkMinute` | ✅ `kline.usMinute` | ⚠️ 场内 ETF/LOF | ❌ | ❌ |
| 筹码分布（CYQ） | ✅ `chips.cn` | ✅ `chips.hk` | ✅ `chips.us` | — | — | — |
| 当日分时（1 分钟） | ✅ `quotes.timeline` | ✅ `kline.hkMinute`(period='1') | ✅ `kline.usMinute`(period='1') | ⚠️ 场内 ETF/LOF | ❌ | ✅ ETF 期权 |
| 分红派送 | ✅ | ❌ | ❌ | ✅ 基金 + ETF | — | — |
| 资金流向 | ✅ 个股/大盘/排名/板块 | ❌ | ❌ | — | — | — |
| 板块（行业 / 概念） | ✅ | ❌ | ❌ | ❌ | — | — |
| 龙虎榜 | ✅ | — | — | — | — | ✅ 期权龙虎榜 |
| 沪深港通 / 北向资金 | ✅ 北向 | ✅ 南向 | — | — | — | — |
| 大宗交易 / 融资融券 | ✅ | ❌ | ❌ | — | — | — |
| 涨停板 / 盘口异动 | ✅ | — | — | — | — | — |
| 全市场代码列表 / 批量行情 | ✅ 5000+ | ✅ | ✅ | ✅ 代码 | ❌ | ❌ |
| 库存数据 | — | — | — | — | ✅ 国内 + COMEX | — |
| 交易日历 | ✅ `calendar.*` | ⚠️ 仅市场状态 | ⚠️ 仅市场状态 | — | — | — |

> **数据延迟**：实时行情来自腾讯财经 / 东方财富等公开接口，**非实时撮合**，通常有数十秒到数分钟延迟，不适合高频交易决策。
>
> 普通 A 股 K 线优先请求东方财富。历史线默认前复权（`qfq`），也可选后复权（`hfq`）。两者都只接受腾讯同口径的备用数据。复权的 5/15/30/60 分钟线只请求东方财富。显式传入 `adjust: ''` 时，历史线和上述分钟线才会按腾讯、新浪的顺序尝试不复权数据。 可用 `new StockSDK({ klineFallback: false })` 关闭备用源。
>
> `calendar.marketStatus` 内置 A 股、港股 2024–2027 年及美股 2024–2028 年的交易所休市安排，也能识别港股和美股的半日市。 腾讯美股行情按请求代码返回（`AAPL.OQ` → `AAPL`、`BRK.B.N` → `BRK.B`），保留股类信息。响应行的代码与请求键不匹配时会跳过该行。

---

## API 概览（命名空间）

💡 完整 API 见 [官方文档](https://stock-sdk.linkdiary.cn/api/)。v2 全部方法挂在命名空间下：

| 命名空间 | 代表方法 |
|---|---|
| `sdk.quotes` | `.cn` / `.cnSimple` / `.hk` / `.us` / `.fund` / `.fundFlow` / `.largeOrder` / `.timeline` |
| `sdk.codes` | `.cn` / `.us` / `.hk` / `.fund` |
| `sdk.batch` | `.cn` / `.hk` / `.us` / `.byCodes` / `.raw` |
| `sdk.kline` | `.cn` / `.cnMinute` / `.hk` / `.hkMinute` / `.us` / `.usMinute` / `.withIndicators` / `.signals` |
| `sdk.chips` | `.cn` / `.hk` / `.us`（筹码分布：获利比例 / 平均成本 / 成本区间 / 筹码峰） |
| `sdk.sentiment` | `.popularity` / `.hotStocks` / `.hotBoards` |
| `sdk.board` | `.byStock` / `.concept.byStock` / `.industry.*` / `.concept.*`（`list` / `spot` / `constituents` / `kline` / `minuteKline`） |
| `sdk.options` | `.index.*` / `.etf.*` / `.commodity.*` / `.cffex.*` / `.lhb` |
| `sdk.futures` | `.kline` / `.globalSpot` / `.globalKline` / `.inventory` / `.comexInventory` … |
| `sdk.fundFlow` | `.individual` / `.market` / `.rank` / `.sectorRank`（排名均支持 `page` / `pageSize` 分页） / `.sectorHistory` |
| `sdk.northbound` | `.minute` / `.summary` / `.holdingRank` / `.history` / `.individual` |
| `sdk.marketEvent` | `.ztPool` / `.stockChanges`(支持多类型 / `'all'` / `page` 分页) / `.boardChanges` / `.individualChanges` / `.individualChangesHistory`(个股异动) / `.unusualFluctuation`(监管异动) |
| `sdk.dragonTiger` | `.detail` / `.stockStats` / `.institution` / `.branchRank` / `.seatDetail` |
| `sdk.blockTrade` / `sdk.margin` | 大宗交易 / 融资融券 |
| `sdk.fund` | `.dividendList` / `.navHistory` / `.rankHistory` / `.profile` / `.theme.*`（`getThemeList` / `getThemeFunds`） |
| `sdk.calendar` | `.isTradingDay` / `.nextTradingDay` / `.prevTradingDay` / `.marketStatus` |
| `sdk.reference` | `.shareCapital` / `.listingDates` / `.dividendDetail` / `.tradingCalendar` |
| 顶层 | `sdk.search(keyword)` |

`sdk.quotes.fundFlow(codes)` 提供 A 股实时资金流快照。历史、排名和板块资金流使用 `sdk.fundFlow.*`。

> 从 v1 扁平 API 迁移？见 [v1 → v2 迁移指南](https://stock-sdk.linkdiary.cn/guide/migration-v1-to-v2)（含完整 `sdk.getXxx()` → `sdk.<ns>.<method>()` 映射表）。

## 命令行和 MCP

在 Node.js 18+ 环境中，命令行可调用 101 个方法。MCP 默认启用 31 个工具，可通过 `STOCK_SDK_MCP_TOOLS=full` 启用全部 100 个工具。

```bash
npx stock-sdk quote 600519 --pretty
npx stock-sdk kline 600519 --period daily --limit 30
npx stock-sdk mcp
```

[CLI](https://stock-sdk.linkdiary.cn/cli/) · [MCP](https://stock-sdk.linkdiary.cn/mcp/installation)

## 开发校验

```bash
pnpm typecheck
pnpm build
pnpm test
pnpm docs:check
pnpm test:integration:smoke   # 数据源冒烟测试（真实网络）
pnpm test:pack
pnpm test:integration:full
```

---

## 许可证

[ISC](./LICENSE)

---

🌐 [官网](https://stock-sdk.linkdiary.cn) | 📦 [NPM (`stock-sdk`)](https://www.npmjs.com/package/stock-sdk) | 📖 [GitHub](https://github.com/chengzuopeng/stock-sdk) | 🎮 [在线演示](https://stock-sdk.linkdiary.cn/playground/) | 🧭 [Stock Dashboard](https://chengzuopeng.github.io/stock-dashboard/) | 🐛 [Issues](https://github.com/chengzuopeng/stock-sdk/issues)

---

如果这个项目对你有帮助，欢迎 Star ⭐ 或提出 Issue 反馈。
