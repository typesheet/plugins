# Typesheet plugins

Typesheet is the strictly typed spreadsheet built for agents and operators.
Strict schemas, cited extraction, CSV quarantine, MCP, and TypeScript/Zod
exports. This plugin connects your typed sheets to your agent over MCP
(`https://typesheet.com/mcp/tables`, signed in with your Typesheet account)
and adds the `typesheet` Skill, which tells it to read a sheet's schema before
it uses the data and to propose rows, with citations, for you to approve.

## Install

**Claude Code**

```sh
claude plugin marketplace add typesheet/plugins
claude plugin install typesheet@typesheet
```

Then start a session and run `/mcp` to sign in.

**Claude (desktop and web):** Settings, Connectors, Add custom connector:
`https://typesheet.com/mcp/tables`.

**Grok Build:** copy the `plugin` folder to `~/.cursor/plugins/local/typesheet`,
reload the window, and sign in to Typesheet from Grok Build's MCP settings.

**Codex:** add the plugin from the `plugin` folder, then sign in when asked
(`codex mcp login typesheet`).

**ChatGPT:** until Typesheet is in ChatGPT's app directory, Settings,
Connectors, create one with `https://typesheet.com/mcp/tables` (developer mode
on). The package for the directory is in [`openai/`](openai/).

**Antigravity:** add `"typesheet": { "serverUrl": "https://typesheet.com/mcp/tables" }`
under `mcpServers` in `~/.gemini/config/mcp_config.json`, then choose
Authenticate beside it under MCP Servers.

**Any other MCP client:** add `https://typesheet.com/mcp/tables` as a remote
server; it signs in with OAuth.

## Tools

- `list_tables`: every typed sheet in the workspace, with its slug, column count, row count and pending proposals.
- `get_table`: a sheet's strict column schema, its rows with formatted values and citations, and pending proposals.
- `query_rows`: filter a sheet's rows by text, or by an exact column value.
- `export_types`: zero-dependency TypeScript interfaces or JSON Schema for a sheet.
- `propose_row`: validate a new row against the sheet's schema and queue it, with optional per-cell citations, for human approval. Invalid types are rejected immediately.

Zod and CSV exports are in the Typesheet app. See
[typesheet.com/docs/mcp](https://typesheet.com/docs/mcp) for more.

## What's here

- `.claude-plugin/marketplace.json`: the marketplace Claude Code adds (`typesheet/plugins`).
- `plugin/`: the plugin itself, for Claude Code (`.claude-plugin/`), Grok Build (`.cursor-plugin/`) and Codex (`.codex-plugin/`): the MCP server (`.mcp.json`) and the `typesheet` Skill.
- `openai/`: the package for ChatGPT's app directory (OpenAI's portable plugin format).

Plans: Team is $250 a month for up to 5 editors, with a 14-day free trial (no
card). Organization plans start at $2,000 a month, billed annually, with
SSO/SAML, audit trails and dedicated onboarding. See
[typesheet.com/pricing](https://typesheet.com/pricing).
