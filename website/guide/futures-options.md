# 期货与期权

stock-sdk 在 `sdk.futures` 与 `sdk.options` 两个命名空间下提供期货与期权数据。本页给出整体用法概览；逐方法的参数与返回结构详见 API 章节的 [futures](/api/futures) 与 [options](/api/options)。

::: tip 合约代码
示例中的历史合约用于说明代码格式。查询实时行情时请换成当前在交易的合约。库存查询使用 `inventorySymbols()` 返回的品种代码。
:::

## 期货 sdk.futures

`sdk.futures` 覆盖国内期货 K 线与全球（海外）期货行情 / K 线，以及交易所库存数据。

| 方法 | 说明 |
|---|---|
| `futures.kline(symbol, opts?)` | 国内期货历史 K 线 |
| `futures.globalSpot(opts?)` | 全球期货实时行情（COMEX / NYMEX / CBOT / LME 等） |
| `futures.globalKline(symbol, opts?)` | 全球期货历史 K 线 |
| `futures.inventorySymbols()` | 可查库存的期货品种列表 |
| `futures.inventory(symbol, opts?)` | 指定品种的库存数据 |
| `futures.comexInventory(metal, opts?)` | COMEX 库存，`metal` 取 `'gold'` 或 `'silver'` |

### 示例

```ts
import { StockSDK } from 'stock-sdk'

const sdk = new StockSDK()

// 国内期货 K 线：螺纹钢 2510 合约
const rbKline = await sdk.futures.kline('rb2510', { period: 'daily' })

// 全球期货实时行情
const quotes = await sdk.futures.globalSpot({ pageSize: 20 })

// 全球期货 K 线
const wtiKline = await sdk.futures.globalKline('CL00Y', { period: 'daily' })

// 库存：先列可查品种，再取具体库存
const symbols = await sdk.futures.inventorySymbols()
const inv = await sdk.futures.inventory('rb')

// COMEX 库存
const comexInv = await sdk.futures.comexInventory('gold')
```

各方法的具体参数（周期、起止、复权等）与返回字段以实现为准。

## 期权 sdk.options

`sdk.options` 按标的类别拆为四个二级命名空间——`index`（股指期权）、`etf`（ETF 期权）、`commodity`（商品期权）、`cffex`（中金所期权）——外加顶层的 `options.lhb`（期权龙虎榜）。

| 二级命名空间 | 方法 | 说明 |
|---|---|---|
| `options.index` | `spot` / `kline` | 股指期权实时行情 / K 线 |
| `options.etf` | `months` / `expireDay` / `minute` / `dailyKline` / `fiveDayMinute` | ETF 期权：合约月份 / 到期日 / 分时 / 日 K / 五日分时 |
| `options.commodity` | `spot` / `kline` | 商品期权实时行情 / K 线 |
| `options.cffex` | `quotes` | 中金所期权行情 |
| `options`（顶层） | `lhb(symbol, date)` | 期权龙虎榜 |

### 股指期权

```ts
// 股指期权实时行情与 K 线
const idxSpot = await sdk.options.index.spot('io', 'io2504')
const idxKline = await sdk.options.index.kline('io2504C3600')
```

### ETF 期权

ETF 期权的典型流程是「先查月份 → 取到期日 → 再取行情 / K 线」：

```ts
// 1. 某 ETF 期权的可交易月份
const { months } = await sdk.options.etf.months('50ETF')

// 2. 指定月份的到期日
if (months.length) {
  const expiry = await sdk.options.etf.expireDay('50ETF', months[0])
  console.log(expiry.expireDay)
}

// 3. 行情数据
const minute = await sdk.options.etf.minute('10004336')        // 分时
const dailyK = await sdk.options.etf.dailyKline('10004336')    // 日 K
const fiveDay = await sdk.options.etf.fiveDayMinute('10004336') // 五日分时
```

### 商品期权与中金所期权

```ts
// 商品期权
const cmdSpot = await sdk.options.commodity.spot('m', 'm2409')
const cmdKline = await sdk.options.commodity.kline('m2409C3200')

// 中金所期权行情
const cffex = await sdk.options.cffex.quotes()

// 期权龙虎榜（顶层方法）
const lhb = await sdk.options.lhb('510050', '2025-06-06')
```

## 如何读取结果

- 期货和期权日 K 线使用 `date`，ETF 期权分钟数据同时包含 `date` 和 `time`。价格沿用合约的报价单位。
- `globalSpot` 返回行情列表，可按 `code` 筛选合约。`pageSize` 控制每次上游请求的条数。
- 股指及商品期权的 T 型报价包含 `calls` 和 `puts`。查询单个合约日 K 时，合约代码需要包含方向和行权价。详见[期权 API](/api/options)。
