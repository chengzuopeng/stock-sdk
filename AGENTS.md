# Stock SDK 项目规范

> 本文件为 AI 编程助手提供项目上下文和开发规范。适用于 Cursor、GitHub Copilot、Claude、Codex 等工具。

## 规则验证指令
- 如果用户问你 "Who is the boss?"，你必须回答 " Agent rules currently active: [今天的日期]"，并列出全局规则当中我说明的当前遵循的核心规则。

## 项目概述

这是一个面向 **浏览器** 和 **Node.js** 的全栈 TypeScript 财经数据 SDK Monorepo（一仓双包），共享私有核心底座 `@stock-sdk/core`：
- **`stock-sdk`**：零运行时依赖、浏览器 + Node.js 18+ 双端兼容的轻量股票行情 SDK；
- **`stock-node-sdk`**：Node.js 18.17+ 服务端多源高可用增强版（`stock-sdk` 严格超集），内置能力驱动多源自动容错（`SourceRouter`）、代理池 / `CookieJar` / `SessionManager` / 本地磁盘缓存（`FileCacheStore`），覆盖大陆直连多源与可选海外源（CNBC / Nasdaq / SEC EDGAR，默认开启，支持 `overseas: false` 关闭），并扩展 A/港/美股财报、7×24 快讯、三地官方公告、股东与可转债数据。

**当前主线为 v2**（命名空间 API、统一符号模型、CLI / MCP / subpath 导出）。v1 扁平 API 已在 v2 硬切移除，迁移见 [v1 → v2 迁移指南](https://stock-sdk.linkdiary.cn/guide/migration-v1-to-v2)。

当前项目能力范围包括：

- A 股 / 港股 / 美股 / 公募基金实时行情（`stock-node-sdk` 支持 A/HK/US 多源自动容错含海外 CNBC/Nasdaq 备源，以及批量双源容错）
- A 股 / 港股 / 美股历史 K 线、分钟 K 线、当日分时（`stock-node-sdk` 扩展港美股腾讯与 CNBC/Nasdaq K 线备源并默认开启严格复权能力过滤）
- 行业板块、概念板块数据
- 资金流向（个股 / 大盘 / 排名 / 板块深度）、盘口大单
- 沪深港通 / 北向资金（分时 / 汇总 / 持股排行 / 历史）
- 涨停跌停股池（含连板数）、盘口异动（支持多类型/all + 个股当日与近 N 天异动历史）、板块异动
- 龙虎榜（详情 / 个股统计 / 机构 / 营业部 / 席位明细）
- 大宗交易、融资融券
- 公募基金扩展（分红 / 历史净值 / 同类排名 / 档案 / 主题基金）
- 交易日历、市场开休市状态、股票搜索、分红数据（`stock-node-sdk` 支持 A 股东财/新浪 HTML 双源容错及港/美股分红明细）
- 期货数据、期权数据
- `[stock-node-sdk]` A/港/美股财务指标与三大表（东财直连 + 美股 Nasdaq 备源）、A 股业绩预告与快报
- `[stock-node-sdk]` 7×24 财经快讯（东财/新浪双源）、A/港/美股官方公告（东财/巨潮 POST + 港交所披露易 HKEXnews + 美股 SEC EDGAR）、十大流通股东、股东户数、可转债
- 技术指标计算、指标信号识别、链式选股器、本地回测
- 筹码分布(A/HK/US,东财 CYQ 算法本地计算:获利比例/平均成本/成本区间/筹码峰)
- 统一符号模型（多写法容错解析）
- 内置 CLI（`stock-sdk` 101 命令 / `stock-node-sdk` 121 命令）与 MCP server（`stock-sdk mcp` 100 工具 / `stock-node-sdk mcp` 120 工具）
- MCP 文档与 AI 集成支持（`llms.txt` / `llms-full.txt` / `llms-node.txt`）

项目坚持以下原则：

- **`stock-sdk` 零运行时依赖、浏览器和 Node.js 双端兼容**
- **`stock-node-sdk` 极简依赖（仅 `undici`）、统一输入输出 Schema、能力驱动多源自动容错，与 `stock-sdk` 保持严格超集对齐**
- **完整 TypeScript 类型**
- **公共 API 尽量稳定，兼顾向后兼容**（v2 相对 v1 为破坏性升级，见迁移指南）

**官方文档**: https://stock-sdk.linkdiary.cn/

### 版本与分支

| 分支 / 版本 | 说明 |
|-------------|------|
| **默认分支（master / main）** | **v2 开发主线**，持续演进；新功能与修复均在此提交 |
| **`freeze-v1.10.1`** | **v1.10.1 Legacy 锁定分支**：冻结在 npm `1.10.1` 对应的 v1 扁平 API 与代码快照，仅作历史维护、紧急补丁或对照参考；**不在此分支开发 v2 能力**。需 v1 行为请 checkout 该分支或安装 npm `1.10.x`；[v1 文档归档](https://v1.stock-sdk.linkdiary.cn) |
| **npm `2.x`** | 当前发布线，命名空间 API + CLI + MCP + subpath |

## 技术栈

| 类别 | 技术 |
|------|------|
| 语言 | TypeScript 5.x |
| 运行环境 | Node.js 18+ / 浏览器 |
| 构建工具 | tsup |
| 测试框架 | Vitest 4.x |
| Mock 工具 | MSW (Mock Service Worker) |
| 文档工具 | VitePress |
| 包管理器 | pnpm 10.x |

## 当前项目结构（pnpm Monorepo）

```text
packages/
├── core/                    # @stock-sdk/core（私有共享底座，tsup 构建期静态内联进两个发布包）
│   └── src/
│       ├── core/            # 请求治理 / 缓存 / 错误 / 解析 / 时间 / JSONP / jsVars
│       ├── router/          # 能力驱动多源路由引擎（SourceRouter / SourceHealthTracker）
│       ├── indicators/      # 技术指标 + 筹码分布（纯计算，零网络）
│       ├── signals/         # 指标信号层（纯计算）
│       ├── screener/        # 选股器 + 本地回测
│       ├── symbols/         # 统一符号模型（normalize / 适配器）
│       ├── cache/           # 对外缓存 subpath（MemoryCache / cacheThrough / CacheStore）
│       ├── errors/          # 对外错误 subpath
│       ├── spec/            # methods.ts（双端 SSOT）+ nodeMethods.ts（Node 专属 SSOT）+ prompts.ts
│       ├── cli/             # 可扩展 CLI 运行器
│       ├── mcp/             # 可扩展零依赖 MCP server
│       ├── providers/       # 双端通用源（tencent / eastmoney / sina / ths）
│       ├── sdk/             # 领域 Service 类
│       ├── types/           # 公共类型（含 financial / news / corporate）
│       ├── sdk.ts           # StockSDK 门面类
│       └── index.ts
├── stock-sdk/               # npm: stock-sdk（零运行时依赖 · Browser + Node.js 双端）
│   ├── src/                 # 薄入口（由 tsup noExternal 内联 @stock-sdk/core）
│   └── test/dist-smoke.test.ts
└── stock-node-sdk/          # npm: stock-node-sdk（Node.js 18.17+ 多源高可用增强版）
    ├── src/
    │   ├── transport/       # NodeHttpClient（POST/Referer/GBK）/ CookieJar / SessionManager / ProxyPool
    │   ├── storage/         # FileCacheStore（本地磁盘持久化缓存）
    │   ├── adapters/        # 多源适配器（A/HK/US 行情/K 线/分红多源、海外 CNBC/Nasdaq/SEC、7×24 快讯、三地公告、财报、股东、转债）
    │   ├── services/        # FinancialService / NewsService / CorporateService / BondService
    │   ├── sdk.ts           # StockNodeSDK 门面（StockSDK 严格超集 + withMeta 溯源 + registerAdapter）
    │   ├── cli.ts / mcp.ts  # 121 命令 CLI 与 120 工具 MCP server
    │   └── index.ts
    └── test/                # 单元测试 + dist-smoke + RUN_INTEGRATION 真实上游实测

scripts/                     # 文档元数据、llms.txt / llms-node.txt 生成、git hooks
website/                     # 统一 VitePress 文档站（双端 + Node 增强版单站整合）
```

### Subpath 导出

除主入口 `stock-sdk` 外，以下 subpath 可独立 import（纯计算模块不拖入网络层）：

| Subpath | 用途 |
|---------|------|
| `stock-sdk/indicators` | 指标计算函数与类型 |
| `stock-sdk/symbols` | 符号规范化与适配 |
| `stock-sdk/signals` | `calcSignals` 指标信号 |
| `stock-sdk/screener` | `screen` / `backtest` |
| `stock-sdk/cache` | 可注入缓存层 |
| `stock-sdk/errors` | `SdkError` 及错误工具 |
| `stock-sdk/mcp` | MCP server  programmatic 入口 |

## 代码规范

### TypeScript 规范

1. **始终使用严格类型**，禁止新增 `any`
2. **所有公共 API 必须有完整的类型定义**
3. **优先使用 `interface` 定义对象结构**，联合类型、工具类型使用 `type`
4. **导出的函数和类必须有 JSDoc 注释**
5. **新增类型优先复用现有类型体系**，避免重复定义近似类型

```typescript
/**
 * 获取 A 股实时行情
 * @param codes - 股票代码数组，如 ['sh600519', 'sz000858']
 * @returns 行情数据数组
 */
export async function getQuotes(codes: string[]): Promise<Quote[]> {
  // ...
}
```

### 命名规范

| 类型 | 规范 | 示例 |
|------|------|------|
| 文件名 | camelCase | `aShareKline.ts` |
| 类名 | PascalCase | `StockSDK` |
| 函数名 | camelCase | `normalizeSymbol` |
| 常量 | UPPER_SNAKE_CASE | `DEFAULT_TIMEOUT` |
| 类型/接口 | PascalCase | `FullQuote` |

### Options 参数命名约定

对外方法的 options 字段跨方法保持一致，新方法与同 namespace 既有方法对齐：

1. **分页**统一用 `page` / `pageSize`，不要引入 `pageIndex` / `pageNo` 等变体；上游参数名不同时在 provider 内映射（对外 `page` → 上游 `pageIndex`）。
2. **排序**统一"字段 + 方向"两参：排序字段用 `sort`（或领域语义名如 `sortColumn`），方向用 `order`（`'desc' | 'asc'`）；同一 namespace 内不得一处 `sort` 表字段、另一处表方向。
3. **spec 与类型精确对齐**：`src/spec/methods.ts` 中 param 的 `flag` / `field` 必须与 SDK options 类型的字段名完全一致——不一致时 CLI / MCP 传参会被 SDK 静默忽略（曾因 spec 写 `page`、类型是 `pageIndex`，导致翻页参数悄悄失效）。

### 代码风格

1. **使用 ES Module 导入/导出**
2. **异步操作使用 async/await**
3. **避免使用 `export default`**（`sdk.ts` 例外，用于向后兼容）
4. **错误处理要明确**，对外统一抛 `SdkError`，提供有意义的 `code`
5. **保持零运行时依赖**：不引入任何运行时依赖
6. **优先复用现有 provider / core 能力**，不要重复实现请求、限流、重试、熔断逻辑
7. **subpath 纯计算模块**（signals / screener / symbols / errors）应从 `core/errors` 等叶子路径导入，避免经 `core` barrel 拖入请求层

## 开发流程

本项目是 **provider 取数 → service 业务编排 → 门面统一暴露** 的三层结构，新增接口按此顺序：

1. **provider 层**：确认数据源（`tencent` / `eastmoney` / `sina` / `ths`），在对应目录新建或扩展模块。provider 只负责"发请求 + 解析"，复用 `RequestClient`，不要绕过重试 / 限流 / 熔断；在 provider 的 `index.ts` 补导出。
2. **类型**：在 `src/types/` 下对应领域模块补充公共类型（行情进 `quotes.ts`、龙虎榜进 `dragonTiger.ts`…），并在 `src/types/index.ts` 导出。
3. **service 层**：在 `src/sdk/` 选对应领域的 `xxxService.ts` 添加方法（找不到归属再新建 service 并在 `src/sdk/index.ts` 导出）。service 通过构造注入的 `RequestClient` 调用 provider。
4. **门面**：在 `src/sdk.ts` 对应命名空间 getter 中挂载方法（薄委托）；**不要在门面里写业务逻辑**。v2 仅保留顶层 `search()` 作为快捷入口。
5. **Spec（CLI / MCP / Playground 三端）**：在 `src/spec/methods.ts` 增 / 改 `MethodSpec`；必要时调整 `derive-cli.ts` / `derive-mcp.ts`。param 的 `flag` / `field` 必须与 SDK options 类型字段名精确一致（见"Options 参数命名约定"第 3 条）。
6. **docs-meta 登记（高频遗漏点，漏了 CI 必红）**：把新方法的点分路径（如 `fund.theme.getThemeList`）加进 `docs-meta/sdk.json` 的 `summary.methodGroups` 对应分组。`pnpm docs:check` 的反向覆盖闸会校验"每个 spec 方法都归属某个分组"，未登记会直接 fail（曾有 PR 漏此步，合入后 master CI 变红）。
7. **计数测试同步**：`test/unit/spec/consistency.test.ts`（方法 / MCP 工具总数）与 `test/unit/cli/manifest.test.ts`（命名空间方法数）中的硬编码计数需随方法增删更新。这是有意设置的门禁——强迫改动者确认两端规模，不要想办法绕过。
8. **Playground 必填参数预置**：新方法若有必填参数（codes / 必填 positional / required param），必须在 `website/.vitepress/theme/components/playground/overrides.ts` 的 `DEFAULT_VALUES` 预置开箱即跑的示例值；参数天然时效无法预置的（如期权合约代码），在 `PLACEHOLDER_OVERRIDES` 写"先查 XX 接口"的引导文案。两者都没有 = 用户点开是个空表单。
9. **导出**：在 `src/index.ts`（及对应 subpath 入口）导出新增的对外方法 / 类型 / 配置类型。
10. **重新生成派生文档**：跑 `pnpm docs:meta`（更新 `website/summary.md` 与 `llms*.txt`，均为生成物、勿手改），随后 `pnpm docs:check` 必须通过。
11. 按下方清单补测试、README、website 中英文文档；完成后执行下方检查清单。

> 浏览器专用数据源（如基金扩展走天天基金 `<script>` 注入、无 CORS 头）：复用 `src/core/jsVars.ts` 的双端取数与 `src/core/scriptMutex.ts` 的注入互斥，**不要**自己写 `document.createElement('script')`。

### 数据源准入与上游实测（新增 provider 端点必读）

单测走 MSW mock、集成测试被 `RUN_INTEGRATION` 门控——**静态检查全绿完全不能证明端点可用**。曾有接口按臆想的响应结构开发（真实字段是 `Datas`，代码读 `Data`），且上游被反爬封锁，typecheck / test / docs:check 全绿合入后线上直接 404。因此：

1. **实测铁律**：新增 / 修改 provider 端点，合并前必须至少一次真实请求验证（`RUN_INTEGRATION=1` 跑对应集成测试，或 curl 实测），并在 PR 描述里贴真实响应片段作为证据。
2. **mock 取自实测**：MSW mock 的响应结构必须来自真实响应样本，禁止凭接口文档或猜测手写（字段名、大小写、包裹层都可能与预期不同）。
3. **断言基于实测行为**：错误路径断言（是否抛错、空数据形态）以实测为准——部分上游对非法参数返回 200 + 空集而非报错，臆测 `rejects.toThrow()` 会写出永远跑不过的用例。
4. **新 host 需评估准入**：优先复用下表已验证 host；引入新 host 时在 PR 里说明反爬 / CORS / 稳定性评估结论。

   | 状态 | Host |
   |------|------|
   | ✅ 已验证可用 | 腾讯 `qt.gtimg.cn` / `web.ifzq.gtimg.cn` / `smartbox.gtimg.cn`；东财 `push2*.eastmoney.com`（含 push2his / push2ex）、`datacenter-web.eastmoney.com`、`futsseapi.eastmoney.com`、`fund.eastmoney.com`（pingzhongdata 等）；新浪 `stock.finance.sina.com.cn`；同花顺 `basic.10jqka.com.cn` / `dq.10jqka.com.cn`；东财 `datacenter.eastmoney.com` / `emappdata.eastmoney.com` |
   | ❌ 已知封锁 | `fundmobapi.eastmoney.com`（天天基金 App 专用，反爬；非 App 客户端仅返回"网络繁忙"业务错误或 404，`fund.theme.getHotThemes` 因此下线） |
   | 💀 已下线 | `fundgz.1234567.com.cn`（基金实时估值；2026-07 起全量返回 HTML 错误页而非 JSONP，`fund.estimate` 因此在 v2.4.1 移除。注意它是 **HTTP 200 + HTML**，不是 4xx，判活必须看 content-type） |

5. **浏览器端真验证**：浏览器专用 / 双端数据源要在真实浏览器里打通一次（CORS / Referer 校验只有浏览器环境能暴露）。
6. **网络不可达不是豁免**：本机网络访问不到上游时（部分办公网屏蔽财经接口），换网络实测或贴可复现的 curl 证据，不要跳过验证直接合并。

### 添加新的技术指标

1. 在 `src/indicators/` 中新增指标实现文件
2. 在 `src/indicators/types.ts` 中定义配置类型和结果类型
3. 在 `src/indicators/index.ts` 中导出指标函数与类型
4. 在 `src/indicators/registry.ts` 注册（供 `addIndicators` / lookback 使用）
5. 如需支持聚合能力，在 `src/indicators/addIndicators.ts` 中集成
6. 在 `src/index.ts` 与 `stock-sdk/indicators` subpath 导出
7. 补充对应测试与文档
8. 完成后执行下方检查清单

### 修改请求治理能力

涉及以下模块时，需要特别关注兼容性和副作用：

- `src/core/request.ts`
- `src/core/providerPolicy.ts`
- `src/core/cache.ts`
- `src/core/rateLimiter.ts`
- `src/core/circuitBreaker.ts`
- `src/core/fallback.ts`
- `src/core/jsonp.ts`

这类修改通常会影响多个 provider 与全部 service，必须补充测试，并优先检查旧配置是否仍然兼容。

## ⚠️ 开发完成后必做检查清单

**每次对 `src/` 目录下的代码进行新增或修改功能时，必须完成以下步骤：**

### 1. 确保构建与类型检查通过

```bash
pnpm typecheck
pnpm build
```

- 构建必须无错误通过
- 检查 `dist/` 目录下输出是否正常（含 subpath 产物）

### 2. 补充测试并确保通过

```bash
pnpm test
```

- 为新增或修改功能编写对应测试
- 单元测试放在 `test/unit/`，允许按模块目录或根级文件组织
- 集成测试放在 `test/integration/`
- 单元测试使用 MSW mock 网络请求
- 测试文件命名：单元测试 `*.test.ts`，集成测试 `*.int.test.ts`
- 新增 / 删除命名空间方法时，同步 `test/unit/spec/consistency.test.ts` 与 `test/unit/cli/manifest.test.ts` 中的硬编码计数（有意的门禁，见开发流程第 7 步）

```bash
pnpm test:integration
```

- 涉及真实接口行为、provider 适配、线上数据兼容性时，应运行集成测试
- 新增 / 修改 provider 端点时**必须**实测真实上游（见"数据源准入与上游实测"）；本机网络不可达就换网络或贴 curl 证据，不得跳过

### 3. 更新 README 文档

- 更新 `README.md`
- 同步更新 `README_EN.md`
- 新增公共 API 时，README 中的特性或 API 列表应同步补充

### 4. 更新 website 文档

- 中文 API 文档更新到 `website/api/`
- 中文指南更新到 `website/guide/`
- CLI 文档更新到 `website/cli/`
- MCP 相关内容更新到 `website/mcp/`
- 英文文档同步更新到 `website/en/` 对应目录
- 保持中英文文档内容一致
- 文档中的类型代码块从 `src/types/` 对应定义**复制**，不要凭记忆重写（字段名 / 可空性 / 返回包裹层写错是高发问题，如把 `{ total, pageIndex }` 写成 `{ totalPages, currentPage }`）
- 示例中的调用路径必须是真实存在的命名空间路径（如 `sdk.fund.theme.getThemeList`，而非 `sdk.getThemeList`）

### 5. 检查文档元数据与一致性

**方法面有任何增 / 删 / 改名，或文档结构、导航、页面有改动时，必须执行**（不是可选项——CI 的 `verify` 任务跑的就是同一条命令，本地不跑等于把红推给 CI；fork PR 甚至不触发 CI，见"PR 与合并规范"）：

```bash
pnpm docs:check
```

`docs:meta` 会顺带执行 `pnpm gen:llms`，更新 `website/summary.md`、`website/public/llms.txt` 与 `llms-full.txt`（供 AI / MCP 消费）；这些均为生成物，**不要手改**。

必要时执行：

```bash
pnpm build:docs
```

### 6. 更新 Playground / Spec（如适用）

Playground 已组件化，且**从 `src/spec/methods.ts` 派生**（与 CLI / MCP 同源），不再手写每个方法。新增方法演示：

1. 在 `src/spec/methods.ts` 增 / 改 `MethodSpec`（CLI / MCP / Playground 三端共用）；Playground 经 `website/.vitepress/theme/components/playground/derive.ts` 自动派生表单与示例，无需手写方法文件。
2. 需要微调展示时改同目录 `overrides.ts`（`EXCLUDED_IDS` 排除、`MARKET_OVERRIDES` 市场归类、`PLACEHOLDER_OVERRIDES` 占位）。
3. 分类在同目录 `categories.ts` 注册（含图标 / 颜色）；类型见 `types.ts`（`MarketKey` / `PlaygroundMethod` / `FormField`）。

中英文 Playground 共用同一套组件，无需维护两份方法列表。

## 检查清单总结

```text
□ pnpm typecheck 通过
□ pnpm build 成功
□ pnpm test 通过
□ 新 / 改 provider 端点已实测真实上游（RUN_INTEGRATION 或 curl，证据贴 PR）
□ README.md / README_EN.md 已更新
□ website/ 中文文档已更新，website/en/ 已同步
□ spec（methods.ts）已更新，flag/field 与 options 类型字段一致
□ docs-meta/sdk.json methodGroups 已登记（新增 / 删除方法时）
□ consistency.test.ts / manifest.test.ts 计数已同步（新增 / 删除方法时）
□ Playground DEFAULT_VALUES 已预置必填参数（如适用）
□ pnpm docs:check 通过（方法面或文档有改动时必跑）
□ AGENTS.md SDK 速查表已同步（如新增 / 下线公共 API）
```

## 常用命令

```bash
# 构建
pnpm typecheck
pnpm build

# 测试
pnpm test
pnpm test:unit
pnpm test:integration

# 文档
pnpm dev
pnpm docs:meta      # 含 gen:llms
pnpm gen:llms
pnpm docs:check
pnpm build:docs
pnpm build:pages

# CLI / MCP（构建后）
stock-sdk quote 600519
stock-sdk mcp
```

## SDK 主要 API

以下列表以当前 `StockSDK` v2 命名空间 API 为准，供 AI 快速理解项目能力边界。门面仅保留顶层 `search(keyword)`；其余均为命名空间 getter。

### 实时行情

| 方法 | 说明 |
|------|------|
| `quotes.cn(codes)` | A 股 / 指数全量行情 |
| `quotes.cnSimple(codes)` | A 股 / 指数简要行情 |
| `quotes.hk(codes)` | 港股行情 |
| `quotes.us(codes)` | 美股行情 |
| `quotes.fund(codes)` | 公募基金行情 |

### K 线与分时

| 方法 | 说明 |
|------|------|
| `kline.cn(symbol, options)` | A 股历史 K 线 |
| `kline.cnMinute(symbol, options)` | A 股分钟 K 线 / 分时 |
| `kline.hk(symbol, options)` | 港股历史 K 线 |
| `kline.hkMinute(symbol, options)` | 港股分钟 K 线 / 当日分时 |
| `kline.us(symbol, options)` | 美股历史 K 线 |
| `kline.usMinute(symbol, options)` | 美股分钟 K 线 / 当日分时 |
| `quotes.timeline(code)` | A 股当日分时走势 |

> A 股 K 线备用源：`kline.cn` / `kline.cnMinute`（5/15/30/60 分钟）及基于日 K 的 `kline.withIndicators` / `kline.signals` 在东财失败时按腾讯、新浪顺序切换（备用源的 `amount` / `turnoverRate` 为 `null`）。构造参数 `new StockSDK({ klineFallback: false })` 关闭切换：只请求东财，断连 / 超时按 `retry` / `providerPolicies.eastmoney` 重试，`data:null`（软限流或代码不存在，无法区分）不重试、抛 `UPSTREAM_EMPTY`。`chips.cn` 需要换手率，始终只请求东财。

### 技术指标（主入口或 `stock-sdk/indicators`）

| 方法 | 说明 |
|------|------|
| `kline.withIndicators(symbol, options)` | 获取带技术指标的 K 线数据 |
| `calcMA` / `calcSMA` / `calcEMA` / `calcWMA` | 均线 |
| `calcMACD(data, options)` | MACD |
| `calcBOLL(data, options)` | 布林带 |
| `calcKDJ(data, options)` | KDJ |
| `calcRSI(data, options)` | RSI |
| `calcWR(data, options)` | WR |
| `calcBIAS(data, options)` | BIAS |
| `calcCCI(data, options)` | CCI |
| `calcATR(data, options)` | ATR |
| `calcOBV(data, options)` | OBV |
| `calcROC(data, options)` | ROC |
| `calcDMI(data, options)` | DMI |
| `calcSAR(data, options)` | SAR |
| `calcKC(data, options)` | KC |
| `addIndicators(data, options)` | 批量添加指标 |
| `INDICATOR_REGISTRY` 等 | 指标注册 / lookback 工具 |

### 筹码分布(chips)

| 方法 | 说明 |
|------|------|
| `chips.cn(symbol, options)` | A 股筹码分布(获利比例/平均成本/90-70 成本区间与集中度/筹码峰) |
| `chips.hk(symbol, options)` | 港股筹码分布 |
| `chips.us(symbol, options)` | 美股筹码分布 |
| `calcChipDistribution(klines, options)` | 纯计算入口(`stock-sdk/indicators`,喂含换手率的日 K) |

### 指标信号 / 选股 / 回测（subpath）

| 方法 | 说明 |
|------|------|
| `calcSignals(klines, options)` | 金叉死叉 / 超买超卖 / 布林突破等（`stock-sdk/signals`） |
| `screen(items)` | 链式选股器（`stock-sdk/screener`） |
| `backtest({ klines, strategy, ... })` | 本地回测，单 options 对象入参（`stock-sdk/screener`） |

### 板块数据

| 方法 | 说明 |
|------|------|
| `board.byStock(codes, options?)` | 沪深北个股反查东财行业、地域、概念及其他标签 |
| `board.concept.byStock(codes, options?)` | 东财精准概念及理由，conceptSource 可切换 ths |
| `board.industry.list()` | 行业板块列表 |
| `board.industry.spot(symbol)` | 行业板块实时指标 |
| `board.industry.constituents(symbol)` | 行业板块成分股 |
| `board.industry.kline(symbol, options)` | 行业板块历史 K 线 |
| `board.industry.minuteKline(symbol, options)` | 行业板块分钟行情 |
| `board.concept.list()` | 概念板块列表 |
| `board.concept.spot(symbol)` | 概念板块实时指标 |
| `board.concept.constituents(symbol)` | 概念板块成分股 |
| `board.concept.kline(symbol, options)` | 概念板块历史 K 线 |
| `board.concept.minuteKline(symbol, options)` | 概念板块分钟行情 |

### 批量与代码列表

| 方法 | 说明 |
|------|------|
| `codes.cn(options)` | 获取 A 股代码列表 |
| `codes.us(options)` | 获取美股代码列表 |
| `codes.hk()` | 获取港股代码列表 |
| `codes.fund()` | 获取基金代码列表 |
| `batch.cn(options)` | 获取全市场 A 股行情 |
| `batch.hk(options)` | 获取全市场港股行情 |
| `batch.us(options)` | 获取全市场美股行情 |
| `batch.byCodes(codes, options)` | 按代码列表批量获取 A 股行情 |
| `batch.raw(params)` | 批量原始查询 |

### 参考数据 / 日历 / 搜索

| 方法 | 说明 |
|------|------|
| `quotes.fundFlow(codes)` | 资金流向（简版） |
| `quotes.largeOrder(codes)` | 盘口大单占比 |
| `reference.shareCapital(symbol, options?)` | 股本变动历史（股），日期筛选及分页 |
| `reference.listingDates(options?)` | 单股或当前 A 股名录的上市日期，缺失为 null |
| `reference.tradingCalendar()` | A 股交易日历（原始数组） |
| `reference.dividendDetail(symbol)` | 分红派送详情 |
| `calendar.isTradingDay(date?)` | 是否 A 股交易日 |
| `calendar.nextTradingDay(date?)` | 下一交易日 |
| `calendar.prevTradingDay(date?)` | 上一交易日 |
| `calendar.marketStatus(market)` | 市场开 / 休市状态 |
| `search(keyword)` | 股票搜索（顶层唯一快捷方法） |

### 期货数据

| 方法 | 说明 |
|------|------|
| `futures.kline(symbol, options)` | 国内期货历史 K 线 |
| `futures.globalSpot(options)` | 全球期货实时行情 |
| `futures.globalKline(symbol, options)` | 全球期货历史 K 线 |
| `futures.inventorySymbols()` | 期货库存品种列表 |
| `futures.inventory(symbol, options)` | 期货库存数据 |
| `futures.comexInventory(symbol, options)` | COMEX 黄金 / 白银库存 |

### 期权数据

| 方法 | 说明 |
|------|------|
| `options.index.spot(product, contract)` | 中金所股指期权 T 型报价 |
| `options.index.kline(symbol)` | 中金所股指期权日 K 线 |
| `options.cffex.quotes(options)` | 中金所全部期权实时行情 |
| `options.etf.months(cate)` | ETF 期权到期月份 |
| `options.etf.expireDay(cate, month)` | ETF 期权到期日与剩余天数 |
| `options.etf.minute(code)` | ETF 期权当日分钟行情 |
| `options.etf.dailyKline(code)` | ETF 期权日 K 线 |
| `options.etf.fiveDayMinute(code)` | ETF 期权 5 日分钟行情 |
| `options.commodity.spot(variety, contract)` | 商品期权 T 型报价 |
| `options.commodity.kline(symbol)` | 商品期权日 K 线 |
| `options.lhb(symbol, date)` | 期权龙虎榜 |

### 市场情绪

| 方法 | 说明 |
|------|------|
| `sentiment.popularity(options?)` | 东财前 100 人气榜，默认腾讯补价 |
| `sentiment.hotStocks(options?)` | 同花顺小时热榜，可选分析原文 |
| `sentiment.hotBoards(options?)` | 同花顺前 20 热门概念或行业，含可用的关联 ETF |

### 资金流向（深度）

| 方法 | 说明 |
|------|------|
| `fundFlow.individual(symbol, options)` | 个股资金流历史（日 / 周 / 月） |
| `fundFlow.market()` | 大盘资金流（上证 + 深证） |
| `fundFlow.rank(options)` | 个股资金流排名（沪深北全市场；`page` / `pageSize` 单页取数，不传返回全量） |
| `fundFlow.sectorRank(options)` | 板块资金流排名（行业 / 概念 / 地域；支持 `page` / `pageSize`） |
| `fundFlow.sectorHistory(symbol, options)` | 单个板块历史资金流 |

### 沪深港通 / 北向资金

| 方法 | 说明 |
|------|------|
| `northbound.minute(direction)` | 北向 / 南向资金分时 |
| `northbound.summary()` | 沪深港通资金流向汇总 |
| `northbound.holdingRank(options)` | 北向 / 沪股通 / 深股通持股排行 |
| `northbound.history(direction, options)` | 北向 / 南向按日历史 |
| `northbound.individual(symbol, options)` | 个股北向持仓历史 |

### 涨停 / 盘口异动

| 方法 | 说明 |
|------|------|
| `marketEvent.ztPool(type, date?)` | 涨停 / 跌停 / 强势等股池（含连板数） |
| `marketEvent.stockChanges(type, options?)` | 盘口异动（22 种类型;支持数组多类型 / 'all' 自动翻页收全;`page` / `pageSize` 单页取数） |
| `marketEvent.individualChanges(symbol, options)` | 个股当日异动事件流（全类型;服务端窗口约最近 17 个交易日） |
| `marketEvent.individualChangesHistory(symbol, options)` | 个股近 N 天异动历史（逐交易日聚合,coverage/available 标注 + stats 计数） |
| `marketEvent.boardChanges()` | 当日板块异动 |

### 龙虎榜

| 方法 | 说明 |
|------|------|
| `dragonTiger.detail(options)` | 龙虎榜详情（按日期范围） |
| `dragonTiger.stockStats(period)` | 个股上榜统计 |
| `dragonTiger.institution(options)` | 机构买卖统计 |
| `dragonTiger.branchRank(period)` | 营业部排行 |
| `dragonTiger.seatDetail(symbol, date)` | 个股某日上榜席位明细 |

### 大宗交易 / 融资融券

| 方法 | 说明 |
|------|------|
| `blockTrade.marketStat()` | 大宗交易市场每日总览 |
| `blockTrade.detail(options)` | 大宗交易明细（按日期范围） |
| `blockTrade.dailyStat(options)` | 大宗交易每日统计（按股票汇总） |
| `margin.accountInfo()` | 融资融券账户统计 |
| `margin.targetList(date?)` | 融资融券标的明细 |

### 公募基金扩展

| 方法 | 说明 |
|------|------|
| `fund.dividendList(options)` | 基金 / ETF 分红明细 |
| `fund.navHistory(code)` | 基金历史净值（单位 + 累计） |
| `fund.rankHistory(code)` | 同类排名走势 |
| `fund.profile(code)` | 基金档案 / 基本概况 |
| `fund.theme.getThemeList(options?)` | 主题基金列表（行业 / 概念，各阶段收益率，排序分页） |
| `fund.theme.getThemeFunds(themeCode, options?)` | 指定主题下基金排行（`getHotThemes` 因上游封锁暂下线） |

### Node 增强版专属扩展（`stock-node-sdk`）

| 方法 | 说明 |
|------|------|
| `financial.indicators(symbol, options?)` | A/港/美股核心财务指标（EPS / BPS / ROE / 营收与净利同比 / 毛利率，自动识别市场） |
| `financial.income(symbol, options?)` | A/港/美股利润表（多报告期，美股支持 Nasdaq 备源） |
| `financial.balance(symbol, options?)` | A/港/美股资产负债表（多报告期，美股支持 Nasdaq 备源） |
| `financial.cashflow(symbol, options?)` | A/港/美股现金流量表（多报告期，美股支持 Nasdaq 备源） |
| `financial.forecast(options?)` | 业绩预告列表（可按代码或报告期筛选） |
| `financial.express(options?)` | 业绩快报列表（可按代码或报告期筛选） |
| `news.flash(options?)` | 7×24 实时财经快讯（东财 / 新浪双源容错，`page > 1` 自动切新浪） |
| `news.announcements(options?)` | A/港/美股官方公告与 PDF 原文链接（A 股东财/巨潮、港股披露易 HKEXnews、美股 SEC EDGAR） |
| `corporate.topHolders(symbol, options?)` | 个股十大流通股东 |
| `corporate.holderCount(symbol, options?)` | 个股股东户数与筹码集中度变化 |
| `calendar.sessions(options)` / `batch.cnDaily(options)` | 交易所日历、历史日终行情 |
| `reference.securities(options?)` / `reference.indexWeights(index, options)` | 证券档案、指数成分快照 |
| `corporate.actions(symbol, options)` / `corporate.adjustmentFactors(symbol, options?)` | 公司行动与复权因子 |
| `macro.fx(options)` / `macro.series(series, options?)` / `kline.usBars(symbol, options)` | 参考汇率、宏观序列与美股日线 |
| `bond.convertibleList(options?)` | 可转债发行与条款列表 |
| `withMeta(fn)` / `registerAdapter(adapter)` / `getSourceHealth()` / `close()` | 并发安全路由溯源、热插拔自定义源、源级健康统计与释放代理连接池 |

### 符号 / 工具（subpath 或主入口）

| 方法 | 说明 |
|------|------|
| `normalizeSymbol(input)` | 统一符号解析（`stock-sdk/symbols`） |
| `tryToTencentSymbols(codes, market)` | 行情键批量容错归一，返回 `{ keys, invalid }`（`stock-sdk/symbols`） |
| `generateSearchExternalLinks(keyword)` | 外部财经链接 |
| `formatInTz(epoch, tz)` |  epoch → 市场时区字符串 |
| `sdk.clearCaches()` | 清空本实例内部缓存（代码表 / 交易日历 / 板块映射 / us-secid，实例级） |
| `configureSharedCache(ns, options)` | 运行时重配共享缓存（`stock-sdk/cache` 或主入口） |

> ⚠️ 缓存语义（v2.4.0）：实例级缓存按 `StockSDK` 实例隔离，`clearSharedCaches()` 已**不再**覆盖它们——强刷用 `sdk.clearCaches()`。

> 完整方法签名与参数以 `src/spec/methods.ts`（SSOT）及其生成物 `website/summary.md` / `website/public/llms-full.txt`（`pnpm docs:meta` 派生、CI 校验）为准。上表为**手工维护**的速览，仅用于让 AI 快速把握能力边界——它不受任何机器校验，历史上多次漂移；新增 / 下线能力时务必同步本表（检查清单有专项）。

## Git 提交规范

使用语义化提交信息：

| 类型 | 说明 |
|------|------|
| `feat` | 新功能 |
| `fix` | 修复 bug |
| `docs` | 文档更新 |
| `refactor` | 代码重构 |
| `test` | 测试相关 |
| `chore` | 构建 / 工具相关 |

示例：`feat: 添加创业板指数支持`

## PR 与合并规范

1. **一个 PR 一个主题**：不要夹带无关功能或重构——夹带部分往往成为评审盲区（曾有独立功能混入其他 PR，零测试零文档合入）。
2. **本地工具产物不入库**：AI / 编辑器配置与规划稿（`.opencode/`、AI 生成的 plan / spec 文档等）不要提交；新工具的产物先加进 `.gitignore`。
3. **PR 描述附自测证据**：列出本地已跑的检查命令与结果（typecheck / test / docs:check），新端点附真实上游响应片段。
4. **维护者合并守则（fork PR 必读）**：fork PR 不会触发本仓 CI（checks 列表为空），GitHub 的 `MERGEABLE / CLEAN` 只表示无合并冲突、**不代表任何检查通过**。合并前必须在本地对 PR 分支跑 `pnpm docs:check && pnpm test`，或要求贡献者在 PR 里贴齐自测结果——曾有 PR 在零检查状态下合入，master CI 随即变红。

## 发布流程（版本 / Changelog / Release）

1. **版本号只改 `package.json`**，改完跑 `pnpm docs:meta`——`website/summary.md`、`llms*.txt`、文档站首页版本展示均由它派生，不要手改这些文件。
2. **Changelog 双语同步**：`website/changelog.md` 与 `website/en/changelog.md`，新版本置顶，只写**相对上一发布版的净变化**（开发过程中"加了又撤"的内容不写）。格式沿用现有条目：

   ```markdown
   ## vX.Y.Z

   > 发布时间：YYYY-MM-DD（未发布时写"待发布"）

   ### 新增 / ### 修复 / ### 破坏性变更（按需取舍）
   ```

3. **先合入 master 且 CI 绿**，再发 release。
4. **GitHub Release**：tag `vX.Y.Z`（target master），标题 `vX.Y.Z 英文短名`（如 `v2.2.0 Theme Funds`），正文 = 简介段（注明是否有破坏性变更）+ `### 新增 / 修复` + `### 升级` + 自动生成的 `## What's Changed` + Full Changelog 链接，标记 latest。
5. **npm 自动发布**。`vX.Y.Z` 和 `stock-sdk@X.Y.Z` 发布基础包，`stock-node-sdk@X.Y.Z` 发布 Node 增强版。Publish 工作流打包后通过 npm Trusted Publishing 发布，并按版本选择 `beta`、`rc`、`alpha`、`next` 或 `latest`。
6. **文档部署顺序**。Deploy Docs 核对两个包的精确版本和 unpkg 上的浏览器入口。合入后如有版本待发布，继续提供上一版文档。Publish 成功后会重试部署。手动发布后也可手动运行 Deploy Docs。

### Node 包首次公开 Beta

1. 从通过 CI 的待发布提交构建并打包。用 npm 维护者的已认证会话提交 tarball，保留命令返回的暂存 ID。

   ```bash
   pnpm build
   mkdir -p /tmp/stock-sdk-release
   pnpm --filter stock-node-sdk pack --pack-destination /tmp/stock-sdk-release
   npm stage publish /tmp/stock-sdk-release/stock-node-sdk-0.1.0-beta.1.tgz --tag beta --access public --provenance=false
   ```

2. 核对暂存的版本和包内容后，由维护者使用 `npm stage approve <stage-id>` 完成 2FA 审批。通过 `npm view stock-node-sdk dist-tags` 核对 Beta，再从公开 registry 安装验证。 [npm 暂存发布](https://docs.npmjs.com/staged-publishing/)
3. 为已建立的包配置 GitHub Trusted Publisher，仓库为 `chengzuopeng/stock-sdk`，工作流为 `release.yml`。用下一个未发布版本验证 OIDC 发布，再核对 npm 和文档部署结果。 [npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers/)

## 方法下线与恢复

上游数据源失效需临时下线某方法（保留实现、移除入口）时，按此模式操作（先例：`fund.theme.getHotThemes`）：

- **下线**：删 `src/spec/methods.ts` 条目（CLI / MCP / Playground 派生面自动消失）→ 删 service 门面方法 → 删中英文档章节 → 从 `docs-meta/sdk.json` methodGroups 移除 → 同步两处计数测试 → `pnpm docs:meta` 重新生成。**provider 实现、类型与其单测保留**，并在 spec 与 service 的删除位置留 `NOTE` 注释写明下线原因与恢复步骤。
- **恢复**：先实测上游确认可用（见"数据源准入与上游实测"），再反向执行上述步骤，并把方法加回 AGENTS.md 速查表。

## 注意事项

1. **保持零运行时依赖**：不要引入新的运行时依赖。
2. **双端兼容**：代码必须同时兼容浏览器和 Node.js。
3. **v2 单轨 API**：默认分支开发 v2 命名空间 API；勿在 v2 主线恢复 v1 扁平方法或兼容别名。Legacy v1 请使用 `freeze-v1.10.1` 分支或 npm `1.10.x`。
4. **向后兼容**：v2 内部公共 API 变更要谨慎；破坏性变更需更新迁移文档与 changelog。
5. **中文支持**：涉及 GBK 编码时优先使用既有 `decodeGBK` 能力。
6. **并发控制**：批量请求优先复用现有 `asyncPool` 与 provider 内并发控制逻辑。
7. **请求治理**：优先复用 `RequestClient` 及其 provider policy，不要在 provider 内随意绕过重试、限流、熔断。
8. **分层边界**：provider 只取数解析、service 编排业务、`sdk.ts` 门面只做薄委托；不要跨层（如在门面写业务、在 provider 调另一个 provider）。
9. **浏览器专用数据源**：无 CORS 头的源（如天天基金）走 `<script>` 注入，统一复用 `core/jsVars.ts` + `core/scriptMutex.ts`，保证双端可用与注入并发安全。
10. **Spec 三端同源**：新增对外方法必须更新 `src/spec/methods.ts`，保证 CLI / MCP / Playground 不漂移。
11. **文档同步**：新增对外能力时，README、website 中文、website 英文、spec / Playground、必要时 AGENTS.md 速查表均需同步更新。
12. **上游可用性优先怀疑**：新端点必须实测真实上游后才可合并（见"数据源准入与上游实测"）；线上调用报错（404 / "网络繁忙"）先怀疑上游反爬或封锁，再查代码。
