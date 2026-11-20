# Typesheet plugins

Typesheet is the visual context sheet for agents: a brand's colors, fonts,
logos, pictures, notes, rules and components on one sheet. This plugin
connects your sheets to your agent over MCP (`https://typesheet.com/mcp/sheets`,
signed in with your Typesheet account) and adds the `typesheet` Skill, which
tells it to get a brief for each task and check its work before handing it over.

## Install

**Claude Code**

```sh
claude plugin marketplace add typesheet/plugins
claude plugin install typesheet@typesheet
```

Then start a session and run `/mcp` to sign in.

**Claude (desktop and web):** Settings, Connectors, Add custom connector:
`https://typesheet.com/mcp/sheets`.

**Cursor:** copy the `plugin` folder to `~/.cursor/plugins/local/typesheet`, reload
the window, and sign in to Typesheet from Cursor's MCP settings.

**Codex:** add the plugin from the `plugin` folder, then sign in when asked
(`codex mcp login typesheet`).

**ChatGPT:** until Typesheet is in ChatGPT's app directory, Settings,
Connectors, create one with `https://typesheet.com/mcp/sheets` (developer mode
on). The package for the directory is in [`openai/`](openai/).

**Any other MCP client:** add `https://typesheet.com/mcp/sheets` as a remote
server; it signs in with OAuth.

See [typesheet.com/docs/mcp](https://typesheet.com/docs/mcp) for every tool.

## What's here

- `.claude-plugin/marketplace.json`: the marketplace Claude Code adds (`typesheet/plugins`).
- `plugin/`: the plugin itself, for Claude Code (`.claude-plugin/`), Cursor (`.cursor-plugin/`) and Codex (`.codex-plugin/`): the MCP server (`.mcp.json`) and the `typesheet` Skill.
- `openai/`: the package for ChatGPT's app directory (OpenAI's portable plugin format).

Plans: every plan (Free, Pro and Team) includes monthly credits for Typesheet's own checks of pictures and live pages; reading a sheet over MCP, and `check_design`, are never counted. A shared sheet's link (`https://typesheet.com/s/…`) works as an MCP server with no sign-in.
