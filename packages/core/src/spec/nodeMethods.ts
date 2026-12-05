/**
 * Node.js 专属方法 Spec（供 stock-node-sdk CLI / MCP / 文档统一派生）。
 *
 * 与 `methods.ts` 中的 `METHOD_SPECS`（双端 universal 方法）严格分离：
 * - `stock-sdk` 及浏览器 Playground 仅消费 `METHOD_SPECS`；
 * - `stock-node-sdk` CLI / MCP / 文档同时消费 `METHOD_SPECS` + `NODE_METHOD_SPECS`。
 */
import { METHOD_SPECS, SUPPORTED_MARKETS, type MethodSpec, type ParamSpec } from './methods';

const NODE_PAGE: ParamSpec = {
  flag: 'page',
  type: 'number',
  default: 1,
  desc: '页码（默认 1）',
};

const NODE_PAGE_SIZE: ParamSpec = {
  flag: 'pageSize',
  type: 'number',
  default: 20,
  desc: '每页条数（默认 20）',
};

const START_DATE: ParamSpec = { flag: 'startDate', type: 'string', desc: '开始日期 YYYY-MM-DD（含）' };
const END_DATE: ParamSpec = { flag: 'endDate', type: 'string', desc: '结束日期 YYYY-MM-DD（含）' };
const REQUIRED_RANGE = [{ ...START_DATE, required: true }, { ...END_DATE, required: true }];
const AS_OF: ParamSpec = { flag: 'asOf', type: 'string', desc: '截至该日的已公开版本，格式 YYYY-MM-DD' };
const STATEMENT_PERIOD: ParamSpec = {
  flag: 'period', type: 'enum', enum: ['annual', 'quarterly', 'ytd'], desc: 'SEC 年度、单季或跨季度累计口径（美股）',
};
const CN_EXCHANGE: ParamSpec = { flag: 'exchange', type: 'enum', enum: ['SSE', 'SZSE', 'BSE'], upper: true, desc: 'A 股交易所' };

export const NODE_METHOD_SPECS: MethodSpec[] = [
  // ---------- financial（财务与基本面，自动识别 A/HK/US 三市场） ----------
  {
    path: ['financial', 'indicators'],
    toolName: 'get_financial_indicators',
    tier: 'core',
    runtime: 'node',
    summary: 'A/HK/US 个股核心财务指标（EPS/ROE/营收/净利/毛利率）',
    mcpDesc: '获取 A 股 / 港股 / 美股个股多报告期核心财务指标（EPS、每股净资产、ROE、营收及归母净利同比、销售毛利率等）。',
    argShape: 'symbol+options',
    positional: [{ name: 'symbol', required: true, desc: '股票代码，如 600519 / 00700 / AAPL' }],
    params: [NODE_PAGE, NODE_PAGE_SIZE],
  },
  {
    path: ['financial', 'income'],
    toolName: 'get_income_statement',
    tier: 'full',
    runtime: 'node',
    summary: 'A/HK/US 个股利润表（多报告期）',
    mcpDesc: '获取 A 股 / 港股 / 美股个股利润表（营收、营业成本、三费、营业利润、净利润；美股支持东财、Nasdaq 与 SEC 容错）。美股可传 asOf 获取指定申报日可见的 SEC 版本，或按 period 筛选年度、单季和累计口径。',
    argShape: 'symbol+options',
    positional: [{ name: 'symbol', required: true, desc: '股票代码，如 600519 / 00700 / AAPL' }],
    params: [NODE_PAGE, NODE_PAGE_SIZE, AS_OF, STATEMENT_PERIOD],
  },
  {
    path: ['financial', 'balance'],
    toolName: 'get_balance_sheet',
    tier: 'full',
    runtime: 'node',
    summary: 'A/HK/US 个股资产负债表（多报告期）',
    mcpDesc: '获取 A 股 / 港股 / 美股个股资产负债表（总资产、货币资金、应收账款、存货、总负债、股东权益、资产负债率等；美股支持东财、Nasdaq 与 SEC 容错）。美股可传 asOf 获取指定申报日可见的 SEC 版本。',
    argShape: 'symbol+options',
    positional: [{ name: 'symbol', required: true, desc: '股票代码，如 600519 / 00700 / AAPL' }],
    params: [NODE_PAGE, NODE_PAGE_SIZE, AS_OF],
  },
  {
    path: ['financial', 'cashflow'],
    toolName: 'get_cashflow_statement',
    tier: 'full',
    runtime: 'node',
    summary: 'A/HK/US 个股现金流量表（多报告期）',
    mcpDesc: '获取 A 股 / 港股 / 美股个股现金流量表（经营、投资、筹资现金流净额及现金净增加额；美股支持东财、Nasdaq 与 SEC 容错）。美股可传 asOf 获取指定申报日可见的 SEC 版本，或按 period 筛选年度、单季和累计口径。',
    argShape: 'symbol+options',
    positional: [{ name: 'symbol', required: true, desc: '股票代码，如 600519 / 00700 / AAPL' }],
    params: [NODE_PAGE, NODE_PAGE_SIZE, AS_OF, STATEMENT_PERIOD],
  },
  {
    path: ['financial', 'forecast'],
    toolName: 'get_performance_forecast',
    tier: 'core',
    runtime: 'node',
    summary: '业绩预告列表（可按代码或报告期筛选）',
    mcpDesc: '获取 A 股业绩预告列表，支持按股票代码或报告期过滤。',
    argShape: 'options',
    params: [
      { flag: 'symbol', type: 'string', desc: '可选按股票代码过滤，如 600519' },
      { flag: 'reportDate', type: 'string', desc: '可选报告期 YYYY-MM-DD，如 2026-12-31' },
      NODE_PAGE,
      NODE_PAGE_SIZE,
    ],
  },
  {
    path: ['financial', 'express'],
    toolName: 'get_performance_express',
    tier: 'full',
    runtime: 'node',
    summary: '业绩快报列表（可按代码或报告期筛选）',
    mcpDesc: '获取 A 股业绩快报列表，支持按股票代码或报告期过滤。',
    argShape: 'options',
    params: [
      { flag: 'symbol', type: 'string', desc: '可选按股票代码过滤，如 688235' },
      { flag: 'reportDate', type: 'string', desc: '可选报告期 YYYY-MM-DD，如 2026-09-30' },
      NODE_PAGE,
      NODE_PAGE_SIZE,
    ],
  },

  // ---------- news（7×24 快讯与上市公司公告，双源容错） ----------
  {
    path: ['news', 'flash'],
    toolName: 'get_market_news_flash',
    tier: 'core',
    runtime: 'node',
    summary: '7×24 实时财经快讯（东财 + 新浪双源容错）',
    mcpDesc: '获取 7×24 小时实时财经快讯流，默认自动在东方财富与新浪财经快讯间容错切换。',
    argShape: 'options',
    params: [NODE_PAGE, NODE_PAGE_SIZE],
  },
  {
    path: ['news', 'announcements'],
    toolName: 'get_stock_announcements',
    tier: 'core',
    runtime: 'node',
    summary: 'A/HK/US 上市公司公告（东财/巨潮 + 港交所披露易 + SEC EDGAR）',
    mcpDesc: '获取上市公司最新公告与官方原文链接，按代码市场自动路由：A 股东财/巨潮双源、港股港交所披露易（HKEXnews）、美股 SEC EDGAR。',
    argShape: 'options',
    params: [
      { flag: 'symbol', type: 'string', desc: '可选按股票代码筛选，如 600519 / 00700 / AAPL' },
      { flag: 'keyword', type: 'string', desc: '可选公告标题或表格类型关键词筛选（如 分红 / 10-K）' },
      NODE_PAGE,
      NODE_PAGE_SIZE,
    ],
  },

  // ---------- corporate（公司治理与股东数据） ----------
  {
    path: ['corporate', 'topHolders'],
    toolName: 'get_top_shareholders',
    tier: 'core',
    runtime: 'node',
    summary: '个股十大流通股东',
    mcpDesc: '获取 A 股个股各报告期十大流通股东持股与变动明细。',
    argShape: 'symbol+options',
    positional: [{ name: 'symbol', required: true, desc: '股票代码，如 600519' }],
    params: [NODE_PAGE, NODE_PAGE_SIZE],
  },
  {
    path: ['corporate', 'holderCount'],
    toolName: 'get_shareholder_count',
    tier: 'full',
    runtime: 'node',
    summary: '个股股东户数与筹码集中度变化',
    mcpDesc: '获取 A 股个股历期股东户数、较上期变动比例及户均持股。',
    argShape: 'symbol+options',
    positional: [{ name: 'symbol', required: true, desc: '股票代码，如 600519' }],
    params: [NODE_PAGE, NODE_PAGE_SIZE],
  },

  // ---------- bond（可转债） ----------
  {
    path: ['bond', 'convertibleList'],
    toolName: 'get_convertible_bond_list',
    tier: 'full',
    runtime: 'node',
    summary: '可转债发行与条款列表',
    mcpDesc: '获取 A 股可转债列表，含正股代码、信用评级、发行规模、转股价与到期日等基础条款。',
    argShape: 'options',
    params: [NODE_PAGE, NODE_PAGE_SIZE],
  },
  {
    path: ['calendar', 'sessions'], toolName: 'get_trading_sessions', tier: 'core', runtime: 'node',
    summary: 'A 股、港股和美股的交易所日历及半日市', argShape: 'options',
    params: [{ ...START_DATE, required: true }, END_DATE,
      { flag: 'market', type: 'enum', enum: SUPPORTED_MARKETS, upper: true, default: 'A', desc: '市场 A / HK / US' }],
  },
  {
    path: ['batch', 'cnDaily'], toolName: 'get_cn_daily_snapshot', runtime: 'node',
    summary: 'A 股历史日终快照与同日估值（Tushare Pro）', argShape: 'options',
    params: [{ flag: 'tradeDate', type: 'string', required: true, desc: '交易日 YYYY-MM-DD' }, CN_EXCHANGE,
      { flag: 'includeValuation', type: 'boolean', default: true, desc: '附带当日市值及估值字段' }],
  },
  {
    path: ['reference', 'securities'], toolName: 'get_security_master', runtime: 'node',
    summary: 'A 股证券档案、上市和退市日期（Tushare Pro）', argShape: 'options',
    params: [CN_EXCHANGE, { flag: 'activeOn', type: 'string', desc: '按该日的上市有效区间过滤' },
      { flag: 'status', type: 'enum', enum: ['listed', 'delisted', 'suspended'], desc: '当前上市状态' }],
  },
  {
    path: ['reference', 'indexWeights'], toolName: 'get_index_constituent_weights', runtime: 'node',
    summary: 'A 股指数成分与历史权重快照（Tushare Pro）', argShape: 'symbol+options',
    positional: [{ name: 'index', required: true, desc: '完整指数代码，如 000300.SH' }], params: REQUIRED_RANGE,
  },
  {
    path: ['corporate', 'actions'], toolName: 'get_corporate_actions', runtime: 'node',
    summary: '分红、回购、配股、股本变动或拆合股', argShape: 'symbol+options',
    positional: [{ name: 'symbol', required: true, desc: '股票代码，如 000001 或 AAPL' }],
    params: [{ flag: 'type', type: 'enum', enum: ['dividend', 'repurchase', 'rights', 'shareChange', 'split'], required: true, desc: '公司行动类型' },
      START_DATE, END_DATE],
  },
  {
    path: ['corporate', 'adjustmentFactors'], toolName: 'get_cn_adjustment_factors', runtime: 'node',
    summary: 'A 股日度累计复权因子（Tushare Pro）', argShape: 'symbol+options',
    positional: [{ name: 'symbol', required: true, desc: 'A 股股票代码，如 600519' }], params: [START_DATE, END_DATE],
  },
  {
    path: ['macro', 'fx'], toolName: 'get_fx_reference_rates', runtime: 'node',
    summary: 'ECB 日度参考汇率和欧元交叉汇率', argShape: 'options',
    params: [{ flag: 'base', type: 'string', required: true, desc: '基准货币代码，如 EUR' },
      { flag: 'quote', type: 'string', required: true, desc: '报价货币代码，如 USD' }, ...REQUIRED_RANGE],
  },
  {
    path: ['macro', 'series'], toolName: 'get_macro_series', runtime: 'node',
    summary: 'FRED 宏观时间序列及历史版本', argShape: 'symbol+options',
    positional: [{ name: 'series', required: true, desc: 'FRED 序列标识，如 GDP 或 DGS10' }], params: [START_DATE, END_DATE, AS_OF],
  },
  {
    path: ['kline', 'usBars'], toolName: 'get_us_feed_daily_bars', runtime: 'node',
    summary: '美股日线，支持 SIP / IEX 与显式复权口径（Alpaca）', argShape: 'symbol+options',
    positional: [{ name: 'symbol', required: true, desc: '美股股票代码，如 AAPL' }],
    params: [...REQUIRED_RANGE,
      { flag: 'feed', type: 'enum', enum: ['sip', 'iex'], default: 'sip', desc: '成交数据覆盖范围' },
      { flag: 'adjustment', type: 'enum', enum: ['raw', 'split', 'dividend', 'all'], default: 'raw', desc: '复权方式' }],
  },
];

/** `stock-node-sdk` 的全量方法 Spec（universal + node）。 */
export const ALL_NODE_METHOD_SPECS: MethodSpec[] = [
  ...METHOD_SPECS,
  ...NODE_METHOD_SPECS,
];
