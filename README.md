# Agent Native Registry — Open Standard, CLI & `/sota` Skill (`anr-standard`)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Agent Native Registry MCP connector](https://glama.ai/mcp/connectors/com.agentnativeregistry/mcp/badges/score.svg)](https://glama.ai/mcp/connectors/com.agentnativeregistry/mcp)

The open-source specification, deterministic URL auditor (`anr-audit`), stdio MCP bridge (`anr-mcp`), and `/sota` agent skill behind **[Agent Native Registry](https://agentnativeregistry.com)**—the meta-MCP discovery index of **1,450+ software APIs & physical-commerce vendors** and **1,300+ verified first-party MCP server endpoints**.

---

## 1. Connect the Meta-MCP Server (Zero Auth)

Give Claude Code, Cursor, Codex, or any MCP client instant access to 1,300+ verified live MCP URLs, `llms.txt` links, OpenAPI specs, and onboarding friction warnings:

```bash
# Claude Code (one line, zero API key)
claude mcp add --transport http agent-native-registry https://agentnativeregistry.com/api/mcp
```

Or add to `.claude/settings.json` / Cursor MCP config:

```json
{
  "mcpServers": {
    "agent-native-registry": {
      "type": "http",
      "url": "https://agentnativeregistry.com/api/mcp"
    }
  }
}
```

For stdio-only MCP clients:

```json
{
  "mcpServers": {
    "agent-native-registry": {
      "command": "npx",
      "args": ["-y", "-p", "anr-standard", "anr-mcp"]
    }
  }
}
```

### 10 Available MCP Tools
- `recommend_stack` — Pass 1–8 stack needs (`["database", "auth", "email", "payments"]`) and get top verified tools, live MCP endpoints, friction warnings, and a combined `mcpServers` JSON config.
- `get_mcp_endpoints` — Verified first-party MCP URLs & ready-to-paste config by tool name or MECE category.
- `audit_tool_url` — Live deterministic Tier-1 HTTP & Official MCP Registry probe on any URL (~3s).
- `search_tools` / `recommend_tools` / `get_score` / `compare_tools` / `get_connection_info` / `list_categories` / `get_tool_schema`.

### Try Online on Glama

You can browse all 10 tools, inspect endpoint health/quality scores, and test the server live in [MCP Inspector](https://glama.ai/mcp/inspector) via our Glama listings:
- Remote connector: [glama.ai/mcp/connectors/com.agentnativeregistry/mcp](https://glama.ai/mcp/connectors/com.agentnativeregistry/mcp)
- Open-source package: [glama.ai/mcp/servers/cushmachine/anr-standard](https://glama.ai/mcp/servers/cushmachine/anr-standard)

---

## 2. Audit Any URL From Your Terminal (`anr-audit`)

Zero runtime dependencies (Node 20+):

```bash
# Live audit (combines Tier-1 HTTP probes + ANR v2 provenance score)
npx -p anr-standard anr-audit https://stripe.com

# Pure offline/local deterministic HTTP + Official MCP Registry probe
npx -p anr-standard anr-audit https://yoursite.com --offline

# Markdown scorecard for PRs/READMEs or CI threshold gating
npx -p anr-standard anr-audit https://yoursite.com --markdown --ci-min 75
```

---

## 3. Install the `/sota` Agent Skill

Copy [`skills/sota/SKILL.md`](./skills/sota/SKILL.md) into your Claude Code / Codex / Antigravity skills folder (`~/.claude/skills/sota/SKILL.md` or `.claude/skills/sota/SKILL.md`) so your agent automatically checks ANR + live web sources before recommending or integrating any external tool.

---

## 4. Open Scoring Standard (0–100 Deterministic Public Scale)

- **[`rubrics/software-api.json`](./rubrics/software-api.json)** — 19 publicly verifiable checks across Discovery & Docs (8), Auth & Onboarding (6), and Pricing & Self-Serve (5).
- **[`rubrics/physical-commerce.json`](./rubrics/physical-commerce.json)** — 16 publicly verifiable checks for agentic physical-goods vendors across Structured Catalog (4), Agentic Checkout / UCP / MCP (4), Transparent Pricing & Fulfillment (4), and Reliability (4).
- **[`src/probes.js`](./src/probes.js)** — Open Tier-1 HTTP + exact-domain Official MCP Registry probe implementation.

Full December 2026 empirical report across 1,451 tools: **[agentnativeregistry.com/report/state-of-agent-native-2026](https://agentnativeregistry.com/report/state-of-agent-native-2026)**.
