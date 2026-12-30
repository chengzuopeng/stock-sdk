---
layout: home

hero:
  name: Stock SDK
  text: Market data in your browser
  tagline: Get quotes and historical prices for Chinese, Hong Kong and US stocks in TypeScript. No backend, Python or runtime dependencies required.
  actions:
    - theme: brand
      text: Get Started
      link: /en/guide/getting-started
    - theme: alt
      text: Playground
      link: /en/playground/

features:
  - icon:
      src: /icons/boxes.svg
      wrap: true
    title: Namespaced API
    details: Call sdk.quotes.cn() for quotes, sdk.kline.cn() for historical prices and sdk.board.byStock() for board membership.
  - icon:
      src: /icons/package.svg
      wrap: true
    title: Runs on the client
    details: Build a watchlist, chart or dashboard with a single package. Try the calls in the Playground.
  - icon:
      src: /icons/file-check.svg
      wrap: true
    title: Consistent quote fields
    details: Type declarations identify markets, currencies, timestamps and missing values. A-share price history supports fallback providers.
  - icon:
      src: /icons/activity.svg
      wrap: true
    title: Indicators, CYQ & Signals
    details: 14 built-in indicators, CYQ chip distribution, and signal detection (golden/death cross, overbought/oversold) via tree-shakeable subpaths.
  - icon:
      src: /icons/filter.svg
      wrap: true
    title: Screener & Backtest
    details: A declarative chainable screener over market-wide quotes, boards and capital flow, plus a local, reproducible backtest engine.
  - icon:
      src: /icons/terminal.svg
      wrap: true
    title: Import only what you use
    details: Use separate imports for technical indicators, signals and stock screening. Run calculations offline.
---

<div class="home-quick">

<p class="home-quick-kicker">// QUICK START · Quotes in the browser</p>

```ts
// npm i stock-sdk
import { StockSDK } from 'stock-sdk'

const sdk = new StockSDK()
const [quote] = await sdk.quotes.cn(['600519']) // Kweichow Moutai
```

</div>
