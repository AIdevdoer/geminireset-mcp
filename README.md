# Gemini Reset MCP server

A free, read-only remote [MCP](https://modelcontextprotocol.io) server that lets AI assistants answer **"Did Gemini reset today?"** with live data from [geminireset.dev](https://geminireset.dev/), an independent tracker of global Gemini quota resets in Google Antigravity.

- **Endpoint:** `https://mcp.geminireset.dev/mcp` (Streamable HTTP, stateless, no auth)
- **Setup guide:** https://geminireset.dev/gemini-reset-mcp
- **Source:** https://github.com/AIdevdoer/geminireset-mcp
- Not affiliated with or endorsed by Google.

## Tools

| Tool | Arguments | Returns |
| --- | --- | --- |
| `get_latest_reset` | – | Latest global Gemini reset: time (UTC), scope, quote, original post, time since |
| `did_gemini_reset_today` | `timezone?` (IANA) | Yes/no for the last 24 h and for "today" in that zone |
| `list_resets` | `limit?` (1–50), `since?`, `include_limit_changes?` | Reset history, newest first |
| `get_reset_stats` | – | Count, average / median gap, shortest / longest gap, last 5 gaps, resets per month |
| `get_next_api_reset` | `timezone?` | Next Gemini API requests-per-day reset (midnight Pacific) in that zone |
| `get_quota_rules` | `product`: `antigravity` · `gemini_app` · `gemini_notebook` · `gemini_api` · `gemini_cli` | Normal refresh rule, whether global resets apply, where to check, official source |

Every answer links to the matching entry on https://geminireset.dev/timeline and to the original post on X.

## Connect

**Claude Code**

```sh
claude mcp add --transport http geminireset https://mcp.geminireset.dev/mcp
```

**Claude (web / desktop):** Settings → Connectors → Add custom connector → `https://mcp.geminireset.dev/mcp`

**Cursor, Windsurf and other clients with remote-server support**

```json
{
  "mcpServers": {
    "geminireset": { "url": "https://mcp.geminireset.dev/mcp" }
  }
}
```

## Data

The server reads the public reset log that powers geminireset.dev (`https://geminireset.dev/_d/resets/{events,dates}`), cached for 60 seconds. Each reset is logged by hand from the first official post on X (almost always Varun Mohan, @_mohansolo), counted once, and tagged with its scope. Stats are computed from that list; past gaps are not a forecast.

## Development

```sh
npm install
npx wrangler dev          # http://localhost:8787/mcp
npx wrangler deploy
```

Built with `@modelcontextprotocol/sdk` (`WebStandardStreamableHTTPServerTransport`) on Cloudflare Workers.

## License

MIT
