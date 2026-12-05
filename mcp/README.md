# Regent MCP server (read-only)

Three tools, no keys, no write access, all data read live from public sources (Hedera JSON-RPC, mirror node):
- `get_guard_state`: limits and state of the V3 or V6 guard.
- `get_recent_decisions`: latest messages on the executor or analyst HCS decision logs.
- `get_agent_identity`: where the agent is named (ENS, ERC-8004, guards, topics).

Transport: stateless JSON-RPC 2.0 over HTTP POST (MCP initialize, tools/list, tools/call; no sessions, no streaming). `GET` returns a small description.

Run locally: `node mcp/serve-local.mjs 8787`, then POST JSON-RPC to http://127.0.0.1:8787.
Host: `server.mjs` exports `{ fetch }` and runs on Workers, Pages Functions, Deno or Bun. `pages/functions/mcp.js` is the Pages Function wrapper.
Status: tested locally only (initialize, tools/list, get_guard_state, get_recent_decisions). Not deployed. Testnet only.
