# MCP 工具表

`stock-sdk` 从与 CLI 共用的 `MethodSpec` 派生只读 MCP 工具。每个工具在 `tools/list` 提供名称、描述和 `inputSchema`。

> **具体工具以实现为准。** 下表是从只读命名空间方法派生的工具概览，工具名、入参字段以最终实现的 manifest 为准。写操作、调试用的 `*Raw` 方法不暴露为工具。

## 工具概览

| 工具（派生自） | 命名空间方法 | 说明 |
|---|---|---|
| 行情 | `sdk.quotes.cn` / `cnSimple` / `hk` / `us` / `fund` | A 股全量/简要、港股、美股、基金行情 |
| 分时与盘口 | `sdk.quotes.timeline` / `largeOrder` / `fundFlow` | 当日分时、盘口大单、资金流简版 |
| 批量行情 | `sdk.batch.cn` / `hk` / `us` / `byCodes` | 全市场或按代码批量取行情 |
| K 线 | `sdk.kline.cn` / `hk` / `us` / `cnMinute` / `hkMinute` / `usMinute` | 历史 K 线与分钟 K 线 |
| 带指标 K 线 | `sdk.kline.withIndicators` | K 线 + 内置技术指标 |
| 指标信号 | `sdk.kline.signals` | 金叉死叉 / 超买超卖 / 突破 / 反转，共 14 类信号识别 |
| 筹码分布 | `sdk.chips.cn` / `hk` / `us` | 获利比例 / 平均成本 / 成本区间与集中度 / 筹码峰 |
| 代码列表 | `sdk.codes.cn` / `us` / `hk` / `fund` | 各市场代码清单 |
| 板块 | `sdk.board.industry.*` / `sdk.board.concept.*` | 行业 / 概念板块列表、行情、成分、K 线 |
| 资金流 | `sdk.fundFlow.individual` / `market` / `rank` / `sectorRank` | 个股 / 大盘 / 排行 / 板块资金流 |
| 北向资金 | `sdk.northbound.minute` / `summary` / `holdingRank` / `individual` | 沪深港通 / 北向资金 |
| 市场异动 | `sdk.marketEvent.ztPool` / `stockChanges` / `boardChanges` / `unusualFluctuation` | 涨停池 / 盘口异动 / 板块异动 / 监管异动预警 |
| 龙虎榜 | `sdk.dragonTiger.detail` / `stockStats` / `institution` / `branchRank` | 龙虎榜明细与统计 |
| 大宗交易 | `sdk.blockTrade.marketStat` / `detail` / `dailyStat` | 大宗交易统计与明细 |
| 融资融券 | `sdk.margin.accountInfo` / `targetList` | 两融账户信息与标的 |
| 期权 | `sdk.options.index.*` / `etf.*` / `commodity.*` / `cffex.*` / `lhb` | 股指 / ETF / 商品 / 中金所期权 |
| 期货 | `sdk.futures.kline` / `globalSpot` / `globalKline` / `inventory` | 国内/全球期货行情与库存 |
| 基金扩展 | `sdk.fund.dividendList` / `navHistory` / `rankHistory` / `profile` / `theme.*` | 公募基金分红 / 净值 / 排名 / 深度资料 / 主题基金 |
| 交易日历 | `sdk.calendar.isTradingDay` / `nextTradingDay` / `marketStatus` | 交易日判断与市场状态 |
| 参考数据 | `sdk.reference.dividendDetail` / `tradingCalendar` | 分红明细 / A 股交易日历 |
| 搜索 | `sdk.search(keyword)` | 按关键词搜索股票 / 基金 |
| 财务报表 *(仅 `stock-node-sdk`)* | `sdk.financial.indicators` / `income` / `balance` / `cashflow` / `forecast` / `express` | A/港/美股财务指标与三大表（美股支持 Nasdaq 备源）、A 股业绩预告与快报（6 个工具） |
| 快讯与公告 *(仅 `stock-node-sdk`)* | `sdk.news.flash` / `announcements` | 7×24 实时快讯（东财/新浪双源）、A/港/美股官方公告（东财/巨潮 + 港交所披露易 + SEC EDGAR） |
| 公司治理 *(仅 `stock-node-sdk`)* | `sdk.corporate.topHolders` / `holderCount` | 十大流通股东与股东户数 |
| 可转债 *(仅 `stock-node-sdk`)* | `sdk.bond.convertibleList` | 可转债发行与基础条款列表 |

## 个股研究和市场情绪

| 工具 | 工具集 | 入参示例 |
|---|---|---|
| `get_stock_boards` | core | `{"codes":["000001","600519"],"type":"industry"}` |
| `get_stock_concepts` | core | `{"codes":["300750"],"conceptSource":"ths"}` |
| `get_share_capital` | full | `{"symbol":"000333","startDate":"20250101","pageSize":10}` |
| `get_listing_dates` | full | `{"symbol":"600519"}` |
| `get_stock_popularity` | core | `{"pageSize":20,"includeQuotes":false}` |
| `get_hot_stocks` | core | `{"pageSize":5,"includeAnalysis":true}` |
| `get_hot_boards` | core | `{"type":"industry"}` |

设置 `STOCK_SDK_MCP_TOOLS=full` 可启用两个参考数据工具。板块和概念结果过长时按股票轮流取样，`coverage` 标注已展示股票的总条数和返回条数，`omittedStocks` 表示未展示的股票数量。股本历史超限时保留最近记录。上市日期和较长的热股分析建议缩小每页条数。

## 工具调用语义

- 股票代码使用字符串，例如 `"600519"` 或 `"AAPL"`。服务器按 `inputSchema` 校验数组元素与嵌套指标字段，错误会指出字段路径，例如 `codes[0]` 或 `indicators.ma.periods[0]`。
- **参数映射**：`tools/call` 按 `name` 查 manifest，由 `invoke(sdk, args)` 把命名参数**显式映射**到 SDK 方法的位置参数，不依赖运行时反射。
- **返回**：成功结果包成 `{ content: [{ type: 'text', text: JSON.stringify(result) }] }`，文本即按 v2 数据契约序列化的结果（统一 `Quote` 可辨识联合、`timestamp: number | null`、百分比为百分数、无 `raw` 字段，具体字段以实现为准）。
- **错误语义**：工具执行失败返回 `{ content, isError: true }`，把错误信息交给模型自行处理；只有未知工具 / 协议层错误才用 JSON-RPC `error`。

## 时间序列与大结果

- K 线和信号超过 200 条或 80,000 字符时，返回最近一段记录，按时间升序放在 `sample` 中。`total` 是裁剪前的条数，`returned` 是实际返回条数，`start` / `end` 是首末记录的日期或时间，并标记 `truncated: true`。完整返回时保留数组形态。
- 资金流等排名数组按原排名顺序取头部样本。样本最多 200 条，并按字符上限进一步缩减。需要指定排名区间时，通过工具提供的 `page` / `pageSize` 取数。
- `get_fund_nav_history` 和 `get_fund_rank_history` 保留 `code`、`name`、`items`，并附加 `coverage: { total, returned, start, end, truncated }`。`total` 统计筛选后、裁剪前的条数。空区间返回空 `items`，`start` / `end` 为 `null`。

基金历史的 `startDate` / `endDate` 均可省略，支持 `YYYY-MM-DD` 和 `YYYYMMDD`，包含首尾日期。例如 `get_fund_nav_history({ code: "110022", startDate: "2026-09-01", endDate: "2026-10-31" })`。日期筛选作用于 MCP 返回的数据。SDK 的 `fund.navHistory(code)` 和 `fund.rankHistory(code)` 可获取全量。

## 与 CLI 共用 manifest

在 `src/spec/methods.ts` 登记 `MethodSpec` 可同步派生 CLI 和 MCP。带指标 K 线通过一个手写 schema 描述嵌套的 `indicators` 配置。

## 下一步

- [MCP 安装配置](/mcp/installation)：在各 AI 客户端接入。
- [AI Skills](/skills/)：把这些工具组合成更高层的分析技能。
