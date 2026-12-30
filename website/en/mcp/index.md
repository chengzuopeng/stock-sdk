# MCP Overview

The built-in MCP server communicates over stdio. It exposes 31 frequently used tools by default and 100 in the full set.

> For an agent that compares markets or analyzes financial statements, [stock-node-sdk](https://github.com/chengzuopeng/stock-node-sdk) offers task-specific MCP tool sets and reports stale or missing quotes so the agent can flag gaps in its analysis.

## One-command start

The MCP server ships with the main package — no extra protocol library to install. The two common ways to launch it:

```bash
# Start once via npx (most common inside an AI client config)
npx -y stock-sdk mcp

# Or install globally and call it directly
npm install -g stock-sdk
stock-sdk mcp
```

The server talks to the client over **stdio** (standard input/output) and listens on no network port. For per-client configuration, see [MCP Installation](/en/mcp/installation).

## Closing standard input

When stdin ends, the server waits up to 30 seconds for pending requests to write their replies. Once all requests finish or the timeout expires, it calls `onClose` once and ignores late replies. Use `startMcpServer({ shutdownTimeoutMs: 5000 })` to set a five-second wait.

The timeout leaves the host process running. Use `onClose` to cancel unfinished custom tools and release their timers and connections. The server logs cleanup errors to stderr.

## Design highlights

### Zero-dependency, hand-written protocol

MCP is essentially **JSON-RPC 2.0 over newline-delimited (NDJSON) stdin/stdout**. `stock-sdk` does **not** pull in `@modelcontextprotocol/sdk`; instead it **hand-writes the minimal subset** of the protocol, preserving the main package's zero-runtime-dependency stance.

The server exposes read-only market-data tools and analysis prompts over `stdio`. Clients negotiate capabilities with `initialize`, discover and invoke tools with `tools/list` and `tools/call`, and discover and retrieve prompts whose tools are available with `prompts/list` and `prompts/get`.

### No impact on bundle size or zero-dependency

Both the CLI and MCP live behind a **separate entry** (`stock-sdk/mcp`), strictly one-way isolated from the main library:

- When you `import { StockSDK } from 'stock-sdk'`, **not a single byte of MCP code enters your bundle**.
- MCP itself has **zero third-party dependencies** — it neither lands in your bundle nor grows the main package's `node_modules`.
- Only the compiled artifact `dist/mcp.*` ships in the npm package, adding slightly to the tarball.

### Tools derived from read-only namespace methods

Each tool the server exposes maps to a **read-only namespace method** of the SDK (e.g. `quotes` / `kline` / `search`). Every tool is an explicit declaration — `name`, `description`, a hand-written JSON Schema `inputSchema`, and an `invoke` that maps args explicitly onto the SDK call — collected into a single manifest as the single source of truth (SSOT), shared with the CLI. See the [MCP tool table](/en/mcp/tools).

Multi-source tool errors can include per-source results in `_meta.details.routeAttempts`. An attempt includes `httpStatus` when the upstream returns an HTTP response and `networkCode` when the transport reports a code such as `ECONNRESET`.

## Protocol version

The server keeps a **supported-versions array** and negotiates during `initialize`, falling back to a version both sides support. It tracks the current MCP spec's stable version and stays backward-compatible with the previous stable one. Exact values follow the implementation and the current MCP spec.

## Next steps

- [MCP Installation](/en/mcp/installation): connect Cursor / Claude Desktop / Codex / Gemini.
- [MCP Tool Table](/en/mcp/tools): the available tools at a glance.
- [AI Skills](/en/skills/): built-in skills like technical analysis, smart screening, market overview and live monitoring.
