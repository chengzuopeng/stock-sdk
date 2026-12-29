# reference · 参考数据

`sdk.reference` 提供分红明细、交易日历、股本变动与上市日期。

| 方法 | 说明 |
|---|---|
| `sdk.reference.shareCapital(symbol, options?)` | 个股股本变动历史，单位为股 |
| `sdk.reference.listingDates(options?)` | A 股上市日期及交易所 |
| `sdk.reference.dividendDetail(symbol)` | A 股个股分红派送历史明细 |
| `sdk.reference.tradingCalendar()` | A 股交易日历（原始日期数组） |

> `dividendDetail` 关注「单只股票的完整分红送转记录」；如需「全市场基金分红」请用 [`sdk.fund.dividendList()`](./fund.md)。

## sdk.reference.shareCapital(symbol, options?)

返回 `ShareCapitalRecord[]`，默认最新在前。日期支持 YYYYMMDD 和 YYYY-MM-DD，包含首尾两天。SDK 取齐上游各页后，再按区间筛选、排序和分页。传 `order: 'asc'` 可按日期升序查询。数量单位为股，缺值保留 `null`。流通 A 股和限售股相加未必等于总股本。

## sdk.reference.listingDates(options?)

返回 `StockListingDate[]`。不传 `symbol` 时按当前 `codes.cn()` 名录的顺序返回。缺少记录或交易所不一致时保留代码，日期为空。单股优先查询东财，未匹配再检查当前名录。两边均无记录时返回空数组。当前在市名单无法还原历史退市股票池。

两个方法都默认返回全部匹配结果。传 `page` 或 `pageSize` 开启分页，页码从 1 开始。只传页码时，股本每页 200 条，上市日期每页 100 条。时间戳使用上海时区零点。股本和上市报表的实例缓存分别为 6 小时和 24 小时。

```ts
const latest = await sdk.reference.shareCapital('000333', { pageSize: 1 })
const history = await sdk.reference.shareCapital('600519', {
  startDate: '2020-01-01', endDate: '2025-12-31', order: 'asc'
})
const listing = await sdk.reference.listingDates({ symbol: '000001' })
const page = await sdk.reference.listingDates({ page: 1, pageSize: 50 })
```

```ts
/** 股本变动历史。省略分页参数返回整个日期区间。 */
export interface ShareCapitalOptions {
  /** 起始日期（含），YYYY-MM-DD 或 YYYYMMDD */
  startDate?: string;
  /** 结束日期（含），YYYY-MM-DD 或 YYYYMMDD */
  endDate?: string;
  /** 按变动日期排序，默认最新在前 */
  order?: 'desc' | 'asc';
  /** 页码，从 1 开始 */
  page?: number;
  /** 每页条数，仅指定 page 时默认 200 */
  pageSize?: number;
}

/** A 股股本变动，数量均以股为单位。timestamp 对应变动日上海时间零点。 */
export interface ShareCapitalRecord extends TimeMeta {
  code: string;
  /** 变动日期 YYYY-MM-DD */
  date: string;
  totalShares: number | null;
  /** 限售股 */
  limitedShares: number | null;
  /** 无限售条件股份，可能包含非 A 股 */
  unlimitedShares: number | null;
  /** 流通 A 股 */
  listedAShares: number | null;
  /** 东财 FREE_SHARES 字段 */
  freeShares: number | null;
  changeReason: string | null;
  source: 'eastmoney';
}

/** 上市日期查询。省略 symbol 时按当前 A 股名录顺序返回，省略分页参数返回全部。 */
export interface ListingDatesOptions {
  /** 单只沪深北 A 股代码 */
  symbol?: string;
  /** 页码，从 1 开始 */
  page?: number;
  /** 每页条数，仅指定 page 时默认 100 */
  pageSize?: number;
}

/** A 股上市日期。东财未覆盖的当前股票仍保留代码和交易所。 */
export interface StockListingDate extends TimeMeta {
  code: string;
  name: string | null;
  exchange: 'SSE' | 'SZSE' | 'BSE';
  /** YYYY-MM-DD，缺失时日期和时间戳均为 null */
  listDate: string | null;
  /** 无匹配报表记录时为 null */
  source: 'eastmoney' | null;
}
```

## sdk.reference.dividendDetail

获取指定 A 股个股的分红派送历史记录，含送股转增、现金分红、财务指标、关键日期等完整信息。

### 参数

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `symbol` | `string` | 是 | 股票符号，如 `'600519'` / `'sh600519'` / `'600519.SH'` |

> 符号经 `normalizeSymbol` 容错解析，写法不限前缀风格。详见 [符号与代码规则](../guide/symbols.md)。

### 调用示例

```ts
import { StockSDK } from 'stock-sdk';

const sdk = new StockSDK();

// 获取贵州茅台的分红历史
const dividends = await sdk.reference.dividendDetail('600519');
console.log('分红记录数:', dividends.length);

const latest = dividends[0];
console.log('股票名称:', latest.name);
console.log('报告期:', latest.reportDate);
console.log('每10股派息(税前):', latest.dividendPretax, '元');
console.log('分红描述:', latest.dividendDesc);
console.log('除权除息日:', latest.exDividendDate);
console.log('方案进度:', latest.assignProgress);
```

### 返回说明

返回 `Promise<DividendDetail[]>`，按报告日期降序排列（最新在前）：

```ts
interface DividendDetail {
  code: string;
  name: string;
  reportDate: string | null;       // 报告期 YYYY-MM-DD
  planNoticeDate: string | null;   // 预案公告日
  disclosureDate: string | null;   // 业绩披露日期

  // 送转股份信息
  assignTransferRatio: number | null; // 送转总比例（每10股送转 X 股）
  bonusRatio: number | null;          // 送股比例（每10股送 X 股）
  transferRatio: number | null;       // 转股比例（每10股转 X 股）

  // 现金分红信息
  dividendPretax: number | null;    // 原始税前派息（A 股为每 10 股派息；港/美股为每 1 股派息）
  dividendPerShare?: number | null; // 统一折算后的每股税前现金派息（A 股 = dividendPretax / 10，港/美股 = dividendPretax）
  shareUnit?: 1 | 10;               // dividendPretax 对应的股数基数（A 股为 10，港/美股为 1）
  currency?: string;                // 派息币种（如 'CNY' / 'HKD' / 'USD'）
  dividendDesc: string | null;      // 分红描述，如「10派2.36元(含税...)」
  dividendYield: number | null;     // 股息率

  // 财务指标
  eps: number | null;              // 每股收益（元）
  bps: number | null;              // 每股净资产（元）
  capitalReserve: number | null;   // 每股公积金（元）
  unassignedProfit: number | null; // 每股未分配利润（元）
  netProfitYoy: number | null;     // 净利润同比增长（百分数）
  totalShares: number | null;      // 总股本（股）

  // 关键日期
  equityRecordDate: string | null; // 股权登记日 YYYY-MM-DD
  exDividendDate: string | null;   // 除权除息日 YYYY-MM-DD
  payDate: string | null;          // 现金分红发放日 YYYY-MM-DD

  // 进度信息
  assignProgress: string | null;   // 方案进度（如「实施分配」）
  noticeDate: string | null;       // 最新公告日期 YYYY-MM-DD
}
```

> 部分字段可能为 `null`，表示数据缺失或不适用；新上市 / 未分红公司可能返回空数组。具体字段以实现为准。

## sdk.reference.tradingCalendar

获取 A 股交易日历的原始日期数组（升序）。

这是底层日历数据；多数场景更推荐用 [`sdk.calendar.*`](./calendar.md) 的高层便利方法（判断交易日 / 跳转交易日 / 市场状态）。

### 参数

无。

### 调用示例

```ts
const days = await sdk.reference.tradingCalendar();

console.log('交易日总数:', days.length);
console.log('最早:', days[0], '最晚:', days[days.length - 1]);

// 自行判断某日是否交易日
const isOpen = days.includes('2026-06-01');
```

### 返回说明

返回 `Promise<string[]>`，元素为 `'YYYY-MM-DD'` 字符串，按日期升序。底层带缓存（约 12 小时），首次调用拉取全量列表。

## 注意事项

1. **缓存**：`tradingCalendar` 底层带约 12 小时缓存，`sdk.calendar.*` 的交易日相关方法复用同一份数据。
2. **市场范围**：双端基础包 `stock-sdk` 的交易日历与 `dividendDetail` 均针对 A 股；若使用 Node 增强版 `stock-node-sdk`，`dividendDetail` 额外支持**港股（东财直连）与美股（东财直连 + Nasdaq 备源）**，且 A 股支持东财 / 新浪 HTML 双源容错（详见 [Node 增强版指南](../guide/node-sdk.md)）。
3. **高层便利方法优先**：判断「是否交易日 / 下一交易日 / 市场状态」请优先用 [`sdk.calendar`](./calendar.md)，无需自行处理原始数组。
