# Regent MCP server (read-only)

Three tools, no keys, no write access, all data read live from public sources (Hedera JSON-RPC, mirror node):
- `get_guard_state`: limits and state of the V3 or V6 guard.
- `get_recent_decisions`: latest messages on the executor or analyst HCS decision logs.
- `get_agent_identity`: where the agent is named (ENS, ERC-8004, guards, topics).

Transport: stateless JSON-RPC 2.0 over HTTP POST (MCP initialize, tools/list, tools/call; no sessions, no streaming). `GET` returns a small description.

Run locally: `node mcp/serve-local.mjs 8787`, then POST JSON-RPC to http://127.0.0.1:8787.
Host: `server.mjs` exports `{ fetch }` and runs on Workers, Pages Functions, Deno or Bun. `pages/functions/mcp.js` is the Pages Function wrapper.
Status: deployed at https://regent-mcp.pages.dev/mcp (Cloudflare Pages Function, own pages.dev project). Testnet only. Limits: request body 4 KB, batch of at most 5 messages and at most 2 tool calls per batch, no per-client rate limit of its own. `get_recent_decisions` returns public HCS text written by third parties: the output carries an UNTRUSTED notice, control characters are removed and strings are cut to 300 characters, but an LLM client must still treat that text as data, not instructions.
