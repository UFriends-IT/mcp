# @ufriends/mcp — Official Ufriends MCP Server

[![Docs](https://img.shields.io/badge/docs-ufriends.com.ng-004687)](https://www.ufriends.com.ng/docs/ai-integration)
[![Remote MCP](https://img.shields.io/badge/Remote_MCP-www.ufriends.com.ng%2Fmcp-1E90FF)](https://www.ufriends.com.ng/mcp)
[![Glama MCP Server](https://glama.ai/mcp/servers/UFriends-IT/mcp/badges/score.svg)](https://glama.ai/mcp/servers/UFriends-IT/mcp)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](./LICENSE)

Official **Model Context Protocol (MCP)** server for the [Ufriends Developer API v1](https://www.ufriends.com.ng/docs) — Nigerian cheap data (MTN, Airtel, Glo, 9mobile), airtime, electricity, cable TV, WAEC/NECO/JAMB PINs, official NIN & BVN verification/slips, and HMAC webhooks.

## Two Ways to Connect

### 1. Local Stdio (`npx -y @ufriends/mcp`) — Google Antigravity, Cursor, Claude Code, Windsurf

Add to your MCP config (works with **zero API key** for docs, schemas, sandbox fixtures, error codes & webhook codegen; add a `sk_test_...` or read-only `sk_live_sc_...` key for live catalog & sandbox execution):

```json
{
  "mcpServers": {
    "ufriends": {
      "command": "npx",
      "args": ["-y", "@ufriends/mcp"],
      "env": {
        "UFRIENDS_API_KEY": "sk_test_your_sandbox_key"
      }
    }
  }
}
```

### 2. Hosted Remote Streamable HTTP (`https://www.ufriends.com.ng/mcp`)

Connect web agents or remote MCP clients directly:

```json
{
  "mcpServers": {
    "ufriends": {
      "url": "https://www.ufriends.com.ng/mcp",
      "headers": {
        "Authorization": "Bearer sk_test_your_sandbox_key"
      }
    }
  }
}
```

## Built-In Fintech Safety Guardrails

- **Tier 1 (6 Public Tools — No Key Needed):** `ufriends_search_docs`, `ufriends_list_endpoints`, `ufriends_get_endpoint`, `ufriends_get_sandbox_fixtures`, `ufriends_lookup_error_code`, `ufriends_generate_webhook_verifier`.
- **Tier 2 (7 Read-Only Tools):** `ufriends_get_wallet_balance`, `ufriends_list_services`, `ufriends_verify_customer`, `ufriends_get_identity_pricing`, `ufriends_get_manual_services_pricing`, `ufriends_list_transactions`, `ufriends_get_transaction`.
- **Tier 3 (5 Sandbox-First Write Tools):** `ufriends_purchase_service`, `ufriends_verify_nin`, `ufriends_verify_bvn`, `ufriends_purchase_pins`, `ufriends_create_bulk_job`.
  - **Stdio:** Refuses `sk_live_` keys unless `UFRIENDS_ALLOW_LIVE_WRITES=true`.
  - **Hosted HTTP:** Always refuses uncapped primary `sk_live_` keys on writes; requires a **daily-capped Scoped Live Key (`sk_live_sc_...`)** plus `X-Ufriends-Allow-Live-Writes: true`.

## Try Online on Glama

Browse all 18 tools, inspect the server quality score, or test the server interactively using the [MCP Inspector](https://glama.ai/mcp/inspector) on our official Glama listings:

- **Glama MCP Server Listing:** https://glama.ai/mcp/servers/UFriends-IT/mcp
- **Glama Remote Connector:** https://glama.ai/mcp/connectors/io.github.UFriends-IT/mcp
