import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { buildServer } from "./tools";

const ENDPOINT = "https://mcp.geminireset.dev/mcp";

const CORS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
  "access-control-allow-headers": "content-type, accept, authorization, mcp-session-id, mcp-protocol-version, last-event-id",
  "access-control-expose-headers": "mcp-session-id, mcp-protocol-version",
};

function withCors(res: Response): Response {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(CORS)) out.headers.set(k, v);
  return out;
}

const HOME = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Gemini Reset MCP server</title>
<meta name="description" content="Remote MCP server for global Gemini quota resets in Google Antigravity: latest reset, history, stats, next API reset and quota rules. Data from geminireset.dev.">
<link rel="canonical" href="https://geminireset.dev/gemini-reset-mcp">
<style>body{margin:0;background:#0b0e14;color:#e6e9ef;font:16px/1.6 system-ui,sans-serif}main{max-width:720px;margin:0 auto;padding:40px 16px}a{color:#4c8bf5}code,pre{font-family:ui-monospace,Menlo,monospace;background:#141925;border-radius:6px}code{padding:2px 6px}pre{padding:12px;overflow-x:auto}</style></head>
<body><main>
<h1>Gemini Reset MCP server</h1>
<p>A free, read-only remote MCP server that lets AI assistants answer “did Gemini reset today?” with live data from <a href="https://geminireset.dev/">geminireset.dev</a>, an independent tracker of global Gemini quota resets in Google Antigravity. Not affiliated with Google.</p>
<p>Endpoint (Streamable HTTP, no auth): <code>${ENDPOINT}</code></p>
<h2>Tools</h2>
<ul><li><code>get_latest_reset</code></li><li><code>did_gemini_reset_today</code></li><li><code>list_resets</code></li><li><code>get_reset_stats</code></li><li><code>get_next_api_reset</code></li><li><code>get_quota_rules</code></li></ul>
<h2>Connect</h2>
<p>Claude Code:</p><pre>claude mcp add --transport http geminireset ${ENDPOINT}</pre>
<p>Claude (web / desktop): Settings → Connectors → Add custom connector. Cursor and other clients with remote-server support:</p><pre>{
  "mcpServers": {
    "geminireset": { "url": "${ENDPOINT}" }
  }
}</pre>
<p>Setup guide: <a href="https://geminireset.dev/gemini-reset-mcp">geminireset.dev/gemini-reset-mcp</a> · Source: <a href="https://github.com/AIdevdoer/geminireset-mcp">GitHub</a></p>
</main></body></html>`;

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

    if (url.pathname === "/mcp") {
      // Stateless: a fresh server + transport per request.
      const server = buildServer();
      const transport = new WebStandardStreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      });
      await server.connect(transport);
      const res = await transport.handleRequest(request);
      return withCors(res);
    }

    if (url.pathname === "/" && request.method === "GET") {
      return new Response(HOME, {
        headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=3600" },
      });
    }

    if (url.pathname === "/robots.txt") {
      return new Response("User-agent: *\nAllow: /\n", { headers: { "content-type": "text/plain" } });
    }

    return new Response("Not found. MCP endpoint: " + ENDPOINT, { status: 404 });
  },
};
