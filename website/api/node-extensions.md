# Node 专属扩展 API <Badge type="tip" text="Node Only · stock-node-sdk" />

以下命名空间仅在 `stock-node-sdk` 中提供，全部接入 `SourceRouter` 多源路由与统一归一化输出，且最后一个可选参数均支持 `RouteOptions`（如 `{ source: 'cninfo' }`）。

## `financial` · 财务与基本面（支持 A 股 / 港股 / 美股）

A 股和港股财务接口走东方财富。美股三大表默认尝试东方财富、Nasdaq、SEC EDGAR。港股的 `reportingCurrency` 表示报表币种，`tradingCurrency` 表示交易柜台币种。缺失的报表币种为 `null`，兼容字段 `currency` 保留 CNY、HKD、USD 三种已知报表币种。

| 方法 | 说明 |
|---|---|
| `sdk.financial.indicators(symbol, options?, route?)` | A/HK/US 个股多报告期核心财务指标（EPS / BPS / ROE / 营收与净利同比 / 毛利率） |
| `sdk.financial.income(symbol, options?, route?)` | A/HK/US 个股利润表（营业总收入 / 成本费用 / 营业利润 / 归母净利润） |
| `sdk.financial.balance(symbol, options?, route?)` | A/HK/US 个股资产负债表（总资产 / 货币资金 / 应收 / 存货 / 总负债 / 股东权益 / 资产负债率） |
| `sdk.financial.cashflow(symbol, options?, route?)` | A/HK/US 个股现金流量表（经营 / 投资 / 筹资现金流净额） |
| `sdk.financial.forecast(options?, route?)` | A 股业绩预告列表（支持按 `symbol` 或 `reportDate` 过滤） |
| `sdk.financial.express(options?, route?)` | A 股业绩快报列表（支持按 `symbol` 或 `reportDate` 过滤） |

```ts
// A 股 / 港股 / 美股统一调用方式与 Schema
const [cnInd, hkInd, usIncome] = await Promise.all([
  sdk.financial.indicators('600519', { pageSize: 4 }),
  sdk.financial.indicators('00700', { pageSize: 4 }),
  sdk.financial.income('AAPL', { pageSize: 4 }),
]);

const forecasts = await sdk.financial.forecast({ reportDate: '2026-12-31', pageSize: 20 });
```

### 美股按申报日期取财报

```ts
const sdk = new StockNodeSDK({ secUserAgent: 'My Research research@example.com' });
const income = await sdk.financial.income('AAPL', { asOf: '2024-11-01', period: 'annual', pageSize: 4 });
```

美股三大表可传 `asOf`，按 SEC 的申报日期包含当天。每行 `filing` 保留原始申报编号、日期、表格类型、起始日期和币种。同一申报与币种缺少某项科目时返回 `null`。利润表和现金流量表支持 `period: 'annual' | 'quarterly' | 'ytd'`，其中 `ytd` 表示跨季度累计。仅有累计数据的报告期，单季现金流查询可能为空。 [SEC EDGAR Company Facts](https://www.sec.gov/search-filings/edgar-application-programming-interfaces)

### 核心类型定义

```ts
export interface FinancialIndicator extends FinancialReportingMetadata {
  code: string;
  name: string;
  reportDate: string;
  reportName: string;
  noticeDate: string | null;
  eps: number | null;
  bps: number | null;
  operatingCashFlowPerShare: number | null;
  totalRevenue: number | null;
  revenueYoy: number | null;
  netProfit: number | null;
  netProfitYoy: number | null;
  roe: number | null;
  grossMargin: number | null;
  source: ProviderId;
}

export interface FinancialQueryOptions {
  page?: number;
  pageSize?: number;
}

export interface PerformanceListOptions extends FinancialQueryOptions {
  symbol?: string;
  reportDate?: string;
}
```

## `news` · 7×24 快讯与上市公司公告（支持 A 股 / 港股 / 美股）

| 方法 | 说明 | 多源策略 |
|---|---|---|
| `sdk.news.flash(options?, route?)` | 7×24 实时财经快讯 | 东财快讯 → 新浪 7×24（`page > 1` 自动切新浪） |
| `sdk.news.announcements(options?, route?)` | 上市公司公告列表与官方原文链接 | **A 股**：东财 → 巨潮 POST（带 `keyword` 直走巨潮）<br>**港股**：港交所披露易 (`HKEXnews`，大陆可直连)<br>**美股**：SEC EDGAR（`overseas: false` 时禁用） |

```ts
const flashes = await sdk.news.flash({ pageSize: 10 });
const cnNotices = await sdk.news.announcements({ symbol: '600519', keyword: '分红', pageSize: 10 });
const hkNotices = await sdk.news.announcements({ symbol: '00700', pageSize: 10 });
const usNotices = await sdk.news.announcements({ symbol: 'AAPL', keyword: '10-K', pageSize: 10 });
```

### 核心类型定义

```ts
export interface MarketNewsFlash {
  id: string;
  title: string;
  content: string;
  publishedAt: string;
  timestamp: number | null;
  tz: MarketTz;
  url: string | null;
  tags: string[];
  relatedCodes: string[];
  source: ProviderId;
}

export interface StockAnnouncement {
  id: string;
  code: string;
  name: string;
  title: string;
  category: string | null;
  publishedAt: string;
  timestamp: number | null;
  url: string | null;
  fileType: string | null;
  source: ProviderId;
}
```

## `corporate` · 公司治理与股东

| 方法 | 说明 |
|---|---|
| `sdk.corporate.topHolders(symbol, options?, route?)` | 个股历期十大流通股东持股与变动 |
| `sdk.corporate.holderCount(symbol, options?, route?)` | 个股历期股东户数、较上期增减比例与户均持股 |

```ts
const topHolders = await sdk.corporate.topHolders('600519', { pageSize: 10 });
const holderCount = await sdk.corporate.holderCount('600519', { pageSize: 10 });
```

## `bond` · 可转债

| 方法 | 说明 |
|---|---|
| `sdk.bond.convertibleList(options?, route?)` | 可转债列表（转债代码/正股代码/信用评级/发行规模/转股价/到期日） |

```ts
const bonds = await sdk.bond.convertibleList({ pageSize: 20 });
```

## 交易时段与逐标的行情

```ts
const sessions = await sdk.calendar.sessions({ market: 'US', startDate: '2026-11-26', endDate: '2026-11-28' });
const { data, trace } = await sdk.withMeta(() => sdk.quotes.us(['AAPL', 'MSFT']));
console.log(sessions, data, trace?.coverage);
```

`calendar.sessions` 返回每个自然日的类型、IANA 时区、常规交易时段和 UTC 毫秒时间戳。单次最多查询 366 天。内置日历覆盖 A 股 2024–2026、港股 2024–2027、美股 2024–2028。A 股其他日期可查 LinkDiary 历史档案，日期须落在档案覆盖范围内。同步的 `calendar.marketStatus` 在内置年份读取相同的安排，其他年份按常规时段估算。 [上交所](https://www.sse.com.cn/disclosure/dealinstruc/closed/) · [港交所](https://www.hkex.com.hk/News/HKEX-Calendar?sc_lang=en) · [纽交所](https://www.nyse.com/trade/hours-calendars)

`quotes.cn`、`quotes.cnSimple`、`quotes.hk`、`quotes.us` 和 `batch.byCodes` 按标的补齐，优先保留第一个合格报价。结果按去重后的请求顺序排列。`withMeta()` 的 `trace.coverage.quotes` 记录 `symbol`、`provider` 和 `timestamp`，`missingSymbols` 列出剩余未覆盖的标的。分片调用可查看 `traces` 中各片的覆盖情况。

## 历史行情、公司行动与参考数据

| 方法 | 口径与来源 |
|---|---|
| `batch.cnDaily({ tradeDate, exchange?, includeValuation? }, route?)` | Tushare Pro A 股日终截面。不复权 OHLC，成交量以股计，成交额和市值以元计，换手率为百分比。估值取自同日的 `daily_basic`。`includeValuation: false` 只取行情。 |
| `reference.securities(options?, route?)` | Tushare Pro A 股证券档案。`activeOn` 按上市日至退市前一日过滤，名称和状态取供应商当前档案。 |
| `reference.indexWeights(index, { startDate, endDate }, route?)` | Tushare Pro 历史指数成分和权重。返回范围内各期快照的实际日期，权重为百分比。 |
| `corporate.actions(symbol, { type, startDate?, endDate? }, route?)` | `dividend` 支持三地分红，每股计。`repurchase` 和 `shareChange` 走东财 A 股披露，`rights` 走新浪 A 股配股表，`split` 走 Alpaca 美股拆合股。拆合股比例表示每一旧股兑换的新股数。回购按公告日过滤，其他类型优先按生效日。 |
| `corporate.adjustmentFactors(symbol, options?, route?)` | Tushare Pro 累计复权因子。按日期排序，可与同源原始价格配合，前复权锚点由调用方选定。 |
| `kline.usBars(symbol, { startDate, endDate, feed?, adjustment? }, route?)` | Alpaca 美股日线，`feed` 支持 `sip` 和 `iex`，默认 `sip`。`adjustment` 支持 `raw`、`split`、`dividend`、`all`，默认 `raw`。结果会带上所用口径。 |

```ts
const snapshot = await sdk.batch.cnDaily({ tradeDate: '2024-11-29' });
const weights = await sdk.reference.indexWeights('000300.SH', { startDate: '2024-11-01', endDate: '2024-11-30' });
const rights = await sdk.corporate.actions('000001.SZ', { type: 'rights' });
```

## 汇率与宏观数据

`macro.fx({ base, quote, startDate, endDate }, route?)` 返回每单位 `base` 对应的 `quote` 数量。交叉汇率用 ECB 同日欧元基准数据计算，两侧数据齐备时才返回该日。`macro.series(series, { startDate?, endDate?, asOf? }, route?)` 返回 FRED 观测值，`asOf` 选取当天可见的数据版本，缺测值为 `null`。 [ECB 参考汇率](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html) · [FRED Observations API](https://fred.stlouisfed.org/docs/api/fred/series_observations.html)

```ts
const fx = await sdk.macro.fx({ base: 'USD', quote: 'CNY', startDate: '2024-11-25', endDate: '2024-11-29' });
const gdp = await sdk.macro.series('GDP', { startDate: '2023-10-01', endDate: '2023-10-01', asOf: '2024-01-26' });
```

## `StockNodeSDKOptions` 构造配置摘要

除完整兼容 `StockSDKOptions` 外，`new StockNodeSDK(options)` 支持以下 Node 专属选项：

| 选项 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `overseas` | `boolean` | `true` | 是否启用海外源（`cnbc` / `nasdaq` / `sec` / `alpaca` / `ecb` / `fred`）；中国大陆无代理直连环境可设为 `false` 一键关闭 |
| `secUserAgent` | `string` | 内置合规 UA | 访问 SEC EDGAR 官方接口的自定义合规 `User-Agent` |
| `tushare` | `{ token: string }` | `TUSHARE_TOKEN` | Tushare Pro |
| `fredApiKey` | `string` | `FRED_API_KEY` | FRED |
| `alpaca` | `{ keyId: string; secretKey: string }` | `APCA_API_KEY_ID` / `APCA_API_SECRET_KEY` | Alpaca |
| `proxy` | `ProxyConfig` | — | 单代理 URL、代理池数组或按 URL 动态解析函数 |
| `useEnvProxy` | `boolean` | `false` | 是否读取环境变量 `HTTP_PROXY` / `HTTPS_PROXY` |
| `cache` | `NodeCacheConfig` | — | 可注入 `FileCacheStore` 或自定义 `CacheStore` |
| `routing` | `Omit<SourceRouterOptions, 'onRoute'>` | — | 全局 `forcedSource` / `preferredSources` / `disabledProviders` / 冷却策略 |
| `customAdapters` | `readonly SourceAdapter[]` | — | 启动时注入自定义或第三方数据源适配器 |
| `onRoute` | `(trace: RouteTrace) => void` | — | 路由完成后的全局观测回调 |
