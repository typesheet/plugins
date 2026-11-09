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

**Any other MCP client:** add `https://typesheet.com/mcp/sheets` as a remote
server; it signs in with OAuth.

See [typesheet.com/docs/mcp](https://typesheet.com/docs/mcp) for every tool.
