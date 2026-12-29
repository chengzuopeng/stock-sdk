# API 参考 · 命名空间地图

v2 把 v1 扁平的 `sdk.getXxx()` 重构为**按领域组织的命名空间**。所有取数能力挂在 `sdk.<命名空间>.<方法>()` 下；纯计算能力（指标、信号、符号解析）通过 subpath 独立导出，按需引入、对 tree-shaking 友好。

```ts
import { StockSDK } from 'stock-sdk'

const sdk = new StockSDK()

const quotes = await sdk.quotes.cn(['600519', '000001']) // 命名空间调用
const kline = await sdk.kline.cn('600519', { period: 'daily' })
const k = await sdk.options.etf.dailyKline('10004336') // 二级命名空间
```

> 符号入参 `string` 是一等公民：`'sh600519'` / `'600519'` / `'00700'` / `'AAPL'` 均可，由 `normalizeSymbol` 容错解析。需要对象 hint 时，请先使用 `stock-sdk/symbols` 的 `normalizeSymbol`。详见 [符号与代码规则](/guide/symbols)。

## 行情与批量

| 命名空间 | 用途 | 文档 |
|---|---|---|
| `sdk.quotes` | 实时行情：A股全量/简要、港股、美股、基金、资金流(简版)、盘口大单、当日分时 | [quotes](/api/quotes) |
| `sdk.codes` | 各市场代码列表：A股 / 美股 / 港股 / 基金 | [codes](/api/codes) |
| `sdk.batch` | 全市场批量行情：A股 / 港股 / 美股 / 按代码批量 / 原始批量 | [batch](/api/batch) |

## K 线与板块

| 命名空间 | 用途 | 文档 |
|---|---|---|
| `sdk.kline` | A/HK/US 历史 K 线、分钟 K 线、带指标 K 线、指标信号 | [kline](/api/kline) |
| `sdk.chips` | A/HK/US 筹码分布：获利比例 / 平均成本 / 90-70 成本区间与集中度 / 筹码峰 | [chips](/api/chips) |
| `sdk.board.byStock` / `sdk.board.concept.byStock` | 个股板块归属和概念入选理由 | [board](/api/board) |
| `sdk.sentiment` | 东财人气榜、同花顺热股和热门板块 | [sentiment](/api/sentiment) |
| `sdk.board.industry` · `sdk.board.concept` | 行业 / 概念板块：列表、行情、成分股、K线、分时 | [board](/api/board) |

## 衍生品

| 命名空间 | 用途 | 文档 |
|---|---|---|
| `sdk.options` | 期权：股指(`index`) / ETF(`etf`) / 商品(`commodity`) / 中金所(`cffex`) + 期权龙虎榜(`lhb`) | [options](/api/options) |
| `sdk.futures` | 期货：国内/全球 K 线、库存品种与库存数据 | [futures](/api/futures) |

## 资金面

| 命名空间 | 用途 | 文档 |
|---|---|---|
| `sdk.fundFlow` | 资金流向(深度)：个股 / 大盘 / 排名 / 板块排名 / 板块历史 | [fundFlow](/api/fund-flow) |
| `sdk.northbound` | 沪深港通 / 北向资金：分时 / 概览 / 持股排名 / 历史 / 个股 | [northbound](/api/northbound) |
| `sdk.marketEvent` | 市场异动：涨停池 / 盘口异动 / 个股异动（当日 / 近 N 天） / 板块异动 / 监管异动 | [marketEvent](/api/market-event) |
| `sdk.dragonTiger` | 龙虎榜：明细 / 个股统计 / 机构 / 营业部排名 / 席位明细 | [dragonTiger](/api/dragon-tiger) |
| `sdk.blockTrade` | 大宗交易：市场统计 / 明细 / 每日统计 | [blockTrade](/api/block-trade) |
| `sdk.margin` | 融资融券：账户信息 / 标的列表 | [margin](/api/margin) |

## 基金与工具

| 命名空间 | 用途 | 文档 |
|---|---|---|
| `sdk.fund` | 公募基金扩展：分红列表 / 净值历史 / 排名历史 / 深度资料 / 主题基金 | [fund](/api/fund) |
| `sdk.calendar` | 交易日历：是否交易日 / 下一交易日 / 上一交易日 / 市场状态 | [calendar](/api/calendar) |
| `sdk.reference` | 股本变动、上市日期、分红和交易日历 | [reference](/api/reference) |
| `sdk.search(keyword)` | 股票搜索（顶层快捷方法） | [search](/api/search) |

## Node 专属扩展（`stock-node-sdk`）

在 Node.js 服务端使用 `StockNodeSDK` 时，除严格继承以上全部命名空间（并默认启用多源自动容错）外，还额外提供以下 4 个命名空间与路由可观测 API：

| 命名空间 / 能力 | 用途 | 文档 |
|---|---|---|
| `sdk.financial` | 财务指标、利润表、资产负债表、现金流量表、业绩预告、业绩快报 | [Node 专属扩展](/api/node-extensions) |
| `sdk.news` | 7×24 实时财经快讯（东财/新浪双源）、上市公司公告与 PDF（东财/巨潮双源） | [Node 专属扩展](/api/node-extensions) |
| `sdk.corporate` | 十大流通股东、股东户数与筹码集中度变化 | [Node 专属扩展](/api/node-extensions) |
| `sdk.bond` | 可转债发行与基础条款列表 | [Node 专属扩展](/api/node-extensions) |
| `withMeta()` / `registerAdapter()` / `getSourceHealth()` | 并发安全路由溯源、热插拔自定义源与源级健康监控 | [Node 增强版指南](/guide/node-sdk) |

## 纯计算 · subpath 导出

指标、信号、符号解析是**纯函数、零网络**，不依赖 `StockSDK` 实例，从各自 subpath 独立引入：

```ts
import { calcMACD, addIndicators } from 'stock-sdk/indicators'
import { calcSignals } from 'stock-sdk/signals'
import { normalizeSymbol } from 'stock-sdk/symbols'
```

| 模块 | 导入路径 | 用途 | 文档 |
|---|---|---|---|
| 指标 | `stock-sdk/indicators` | 14 个技术指标：`calcMA` / `calcMACD` / `calcBOLL` / `calcKDJ` / `calcRSI` / `calcWR` / `calcBIAS` / `calcCCI` / `calcATR` / `calcOBV` / `calcROC` / `calcDMI` / `calcSAR` / `calcKC` + `addIndicators` | [indicators](/api/indicators) |
| 信号 | `stock-sdk/signals` | `calcSignals`：金叉 / 死叉 / 超买 / 超卖等事件识别 | [signals](/api/signals) |
| 选股 / 回测 | `stock-sdk/screener` | `screen`：链式筛选排序；`backtest`：单标的多头回测 | [screener](/api/screener) |
| 符号 | `stock-sdk/symbols` | `normalizeSymbol`、`SymbolRef` 类型：符号容错解析 | [符号与代码规则](/guide/symbols) |
| 多源路由 *(Node)* | `stock-node-sdk/router` | `SourceRouter`、`SourceHealthTracker`、`SourceAdapter` | [Node 增强版指南](/guide/node-sdk) |

## 约定

- **方法表 → 调用示例 → 返回说明** 是每个 API 页的统一结构。
- 返回值遵循 v2 统一数据契约：基础字段 `symbol` / `market` / `assetType` / `exchange` / `currency` / `timestamp` / `tz` / `source`；`raw` 字段已移除；`timestamp` 为 `number | null`（无法解析为 `null`）；百分比为百分数（如 `5.2`）。金额 / 价格 / 成交量有统一目标口径，但当前 beta 的运行值仍以各 provider 原始口径为准。详见 [统一数据契约](/guide/migration-v1-to-v2)。
- v2 SDK 仍在实现中，命名空间与方法名稳定，**精确参数 / 返回字段以最终实现为准**。
