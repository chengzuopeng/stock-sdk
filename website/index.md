---
layout: home

hero:
  name: Stock SDK
  text: 在浏览器中直接获取股票行情
  tagline: 无需后端服务，无需 Python。用零依赖的 TypeScript SDK 获取 A 股、港股、美股行情和历史 K 线。
  actions:
    - theme: brand
      text: 快速开始
      link: /guide/getting-started
    - theme: alt
      text: 在线体验
      link: /playground/

features:
  - icon:
      src: /icons/boxes.svg
      wrap: true
    title: 命名空间 API
    details: 用 sdk.quotes.cn() 读行情，用 sdk.kline.cn() 取历史价格，用 sdk.board.byStock() 查看个股板块。
  - icon:
      src: /icons/package.svg
      wrap: true
    title: 前端直接使用
    details: 安装一个包即可接入看板、行情图表和自选股页面，可在演练场查看每个方法的调用方式。
  - icon:
      src: /icons/file-check.svg
      wrap: true
    title: 统一的行情字段
    details: 通过类型声明识别市场、货币、时间和缺失值。多源 K 线查询支持自动切换备源。
  - icon:
      src: /icons/activity.svg
      wrap: true
    title: 指标、筹码与信号
    details: 14 个内置技术指标 + 筹码分布 CYQ + 信号识别（金叉 / 死叉 / 超买 / 超卖），支持 subpath 纯计算按需引入。
  - icon:
      src: /icons/filter.svg
      wrap: true
    title: 选股与回测
    details: 基于全市场行情、板块、资金流的声明式链式选股器，以及纯计算、可复现的本地回测引擎。
  - icon:
      src: /icons/terminal.svg
      wrap: true
    title: 按需引入
    details: 通过独立子路径使用指标、交易信号和选股函数，纯计算无需访问网络。
---

<div class="home-quick">

<p class="home-quick-kicker">// QUICK START · 浏览器直连行情</p>

```ts
// npm i stock-sdk
import { StockSDK } from 'stock-sdk'

const sdk = new StockSDK()
const [quote] = await sdk.quotes.cn(['600519']) // 贵州茅台实时行情
```

<aside class="home-related">

**服务端与 AI Agent 的投研数据**

[stock-node-sdk](https://github.com/chengzuopeng/stock-node-sdk) 在 Node.js 中运行，可接入浏览器无法直连的数据源，查询财务指标、历史估值和机构持仓。跨市场行情支持自动补查缺失报价，减少单一数据源故障的影响。

</aside>

</div>
