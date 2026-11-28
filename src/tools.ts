import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  SITE,
  computeStats,
  dayIn,
  fmtIn,
  fmtUtc,
  humanDuration,
  loadEvents,
  loadResets,
  nextPacificMidnight,
  timelineUrl,
  validTimeZone,
  type ResetEvent,
} from "./data";

const FOOTER =
  "Source: geminireset.dev, an independent tracker (not affiliated with Google). Each reset is timed by its first official post on X.";

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true } as const;

function text(body: string) {
  return { content: [{ type: "text" as const, text: `${body}\n\n${FOOTER}` }] };
}

function describe(e: ResetEvent): string {
  const lines = [`${e.title} (${e.label || fmtUtc(e.date)})`];
  if (e.scope) lines.push(`Scope: ${e.scope}`);
  if (e.text) lines.push(e.text);
  if (e.quote) lines.push(`Post: “${e.quote}”${e.by ? ` (${e.by})` : ""}`);
  if (e.src) lines.push(`Original post: ${e.src}`);
  lines.push(`Details: ${timelineUrl(e.slug)}`);
  return lines.join("\n");
}

const QUOTA_RULES: Record<string, { title: string; rule: string; global: string; check: string; source: string; page: string }> = {
  antigravity: {
    title: "Google Antigravity",
    rule:
      "Gemini quota is measured by the work the agent does. AI Pro and AI Ultra refresh every 5 hours until the weekly limit; Free and AI Plus have a weekly limit on the account's own clock. On AI Pro, Argon has a separate weekly quota. Google does not publish the hour or weekday of each account's weekly window.",
    global: "Yes. Every global Gemini reset logged so far was for Antigravity (scope varies; see the timeline).",
    check: "Antigravity → Settings → quota dashboard (hourly and weekly limits in percent).",
    source: "https://antigravity.google/docs/plans",
    page: `${SITE}/antigravity-quota-reset`,
  },
  gemini_app: {
    title: "Gemini app (gemini.google.com and mobile)",
    rule:
      "Compute-based usage that refreshes every 5 hours until a weekly limit. AI Plus gets 2x the free limit, AI Pro 4x, AI Ultra 5x or 20x AI Pro. Heavy features (Deep Research, video) use more.",
    global: "No. Antigravity resets do not refill the Gemini app; no global reset has covered it so far.",
    check: "gemini.google.com → Settings → Usage limits.",
    source: "https://support.google.com/gemini/answer/16275805",
    page: `${SITE}/gemini-usage-limits`,
  },
  gemini_notebook: {
    title: "Gemini Notebook",
    rule:
      "Same rule as the Gemini app: compute-based, refreshes every 5 hours until a weekly limit; AI Plus 2x, AI Pro 4x, AI Ultra 5x or 20x AI Pro. When you run out, a notice in the chat shows the time everything is available again.",
    global: "No. No global reset has covered Gemini Notebook so far.",
    check: "Gemini Notebook → Settings → Usage.",
    source: "https://support.google.com/gemininotebook/answer/17670842",
    page: `${SITE}/gemini-usage-limits`,
  },
  gemini_api: {
    title: "Gemini API / Google AI Studio",
    rule:
      "Requests-per-day (RPD) quotas reset at midnight Pacific Time (08:00 UTC in winter, 07:00 UTC during US daylight time). Requests and tokens per minute roll continuously; paid tiers' spend cap rolls over 10 minutes. Limits apply per project, not per API key.",
    global: "No. API quotas follow the fixed daily schedule; no global reset has covered them.",
    check: "Google AI Studio → your project's rate limits. A 429 RESOURCE_EXHAUSTED means you are still over a limit.",
    source: "https://ai.google.dev/gemini-api/docs/rate-limits",
    page: `${SITE}/gemini-api-rate-limit-reset`,
  },
  gemini_cli: {
    title: "Gemini CLI / Gemini Code Assist",
    rule:
      "Per user per day: Code Assist for individuals 1,000 requests, Google AI Pro 1,500, AI Ultra 2,000; free Gemini API key 250 (Flash only); Code Assist Standard 1,500, Enterprise 2,000; pay-as-you-go varies. Free-tier and Google One users were moved to Antigravity CLI on June 18, 2026 (which uses Antigravity quota). API-key requests follow the midnight Pacific reset.",
    global: "Only via Antigravity CLI, which uses Antigravity quota. Gemini CLI quota itself is not refilled by global resets.",
    check: "Run /stats in Gemini CLI.",
    source: "https://geminicli.com/docs/resources/quota-and-pricing",
    page: `${SITE}/gemini-api-rate-limit-reset#gemini-cli-quota`,
  },
};

export function buildServer(): McpServer {
  const server = new McpServer(
    { name: "geminireset", title: "Gemini Reset", version: "1.0.0", websiteUrl: SITE },
    {
      instructions:
        "Answers questions about global Gemini quota resets in Google Antigravity (unscheduled refills announced on X, mostly by Varun Mohan @_mohansolo) and the normal refresh rules of Gemini products. Data comes from geminireset.dev. Always cite the geminireset.dev link and the original post when you use a result. A 'Gemini reset' here never means clearing chat history or resetting an account password.",
    },
  );

  server.registerTool(
    "get_latest_reset",
    {
      title: "Latest global Gemini reset",
      description:
        "The most recent global Gemini quota reset in Google Antigravity: when it happened (UTC), who it covered, the original post, and how long ago it was.",
      annotations: READ_ONLY,
    },
    async () => {
      const [latest] = await loadResets();
      if (!latest) return text("No global Gemini reset has been logged yet.");
      const ago = humanDuration(Date.now() - Date.parse(latest.date));
      return text(`Latest global Gemini reset, ${ago} ago:\n${describe(latest)}`);
    },
  );

  server.registerTool(
    "did_gemini_reset_today",
    {
      title: "Did Gemini reset today?",
      description:
        "Whether a global Gemini quota reset happened in the last 24 hours, and whether one happened 'today' in the given time zone.",
      inputSchema: {
        timezone: z
          .string()
          .optional()
          .describe("IANA time zone for 'today', e.g. America/New_York or Asia/Tokyo. Defaults to UTC."),
      },
      annotations: READ_ONLY,
    },
    async ({ timezone }) => {
      const tz = validTimeZone(timezone) ?? "UTC";
      const resets = await loadResets();
      const now = new Date();
      const latest = resets[0];
      if (!latest) return text("No global Gemini reset has been logged yet.");
      const within24 = now.getTime() - Date.parse(latest.date) < 86_400_000;
      const today = dayIn(now, tz);
      const todays = resets.filter((e) => dayIn(new Date(e.date), tz) === today);
      const lines = [
        within24
          ? `Yes: a global Gemini reset was posted ${humanDuration(now.getTime() - Date.parse(latest.date))} ago.`
          : `No global Gemini reset in the last 24 hours. The last one was ${humanDuration(now.getTime() - Date.parse(latest.date))} ago (${fmtIn(latest.date, tz)}).`,
        todays.length
          ? `Today (${today}, ${tz}): ${todays.length} reset${todays.length > 1 ? "s" : ""}.`
          : `Today (${today}, ${tz}): none so far.`,
        timezone && tz === "UTC" && timezone !== "UTC" ? `(Unknown time zone "${timezone}", used UTC.)` : "",
        "",
        describe(latest),
        "",
        "Resets are unscheduled; a reset can take hours to reach every account.",
      ].filter((l) => l !== "");
      return text(lines.join("\n"));
    },
  );

  server.registerTool(
    "list_resets",
    {
      title: "Gemini reset history",
      description:
        "Global Gemini quota resets in Google Antigravity, newest first, with scope, quote and original post. Optionally include limit changes that were not resets.",
      inputSchema: {
        limit: z.number().int().min(1).max(50).optional().describe("How many entries to return (1–50, default 10)."),
        since: z.string().optional().describe("Only entries on or after this date (YYYY-MM-DD or ISO time)."),
        include_limit_changes: z
          .boolean()
          .optional()
          .describe("Also include limit changes (bigger or cheaper quota without a refill). Default false."),
      },
      annotations: READ_ONLY,
    },
    async ({ limit = 10, since, include_limit_changes = false }) => {
      let list = include_limit_changes ? await loadEvents() : await loadResets();
      if (since) {
        const t = Date.parse(since);
        if (!Number.isNaN(t)) list = list.filter((e) => Date.parse(e.date) >= t);
      }
      const shown = list.slice(0, limit);
      if (!shown.length) return text("No matching entries.");
      const body = shown
        .map((e, i) => `${i + 1}. [${e.type === "reset" ? "Reset" : "Limit change, not a reset"}] ${describe(e)}`)
        .join("\n\n");
      return text(`${shown.length} of ${list.length} entries:\n\n${body}\n\nFull history: ${SITE}/timeline`);
    },
  );

  server.registerTool(
    "get_reset_stats",
    {
      title: "Gemini reset stats",
      description:
        "Count of global Gemini resets since the first one, average and median gap, shortest and longest gap, last five gaps and resets per month. Past gaps are not a schedule.",
      annotations: READ_ONLY,
    },
    async () => {
      const stats = computeStats(await loadResets());
      return text(
        `${JSON.stringify(stats, null, 2)}\n\nPast gaps describe what happened; they do not predict the next reset. Stats page: ${SITE}/#stats`,
      );
    },
  );

  server.registerTool(
    "get_next_api_reset",
    {
      title: "Next Gemini API daily reset",
      description:
        "When the Gemini API / AI Studio requests-per-day quota next resets (midnight Pacific Time), shown in the given time zone. This is the only fixed daily Gemini reset.",
      inputSchema: {
        timezone: z.string().optional().describe("IANA time zone to show the time in, e.g. Europe/London. Defaults to UTC."),
      },
      annotations: READ_ONLY,
    },
    async ({ timezone }) => {
      const tz = validTimeZone(timezone) ?? "UTC";
      const now = new Date();
      const next = nextPacificMidnight(now);
      return text(
        [
          `Next Gemini API daily (RPD) reset: ${fmtIn(next, tz)} (midnight Pacific Time, ${next.toISOString()}).`,
          `That is in ${humanDuration(next.getTime() - now.getTime())}.`,
          "Per-minute limits roll continuously. The Gemini app and Antigravity refresh on 5-hour / weekly windows tied to your own usage instead.",
          `Details: ${SITE}/gemini-api-rate-limit-reset`,
        ].join("\n"),
      );
    },
  );

  server.registerTool(
    "get_quota_rules",
    {
      title: "Normal Gemini quota refresh rules",
      description:
        "The normal (non-global) refresh rule for a Gemini product, whether global resets apply to it, where to check your remaining quota, and the official source.",
      inputSchema: {
        product: z
          .enum(["antigravity", "gemini_app", "gemini_api", "gemini_cli", "gemini_notebook"])
          .describe("Which product."),
      },
      annotations: READ_ONLY,
    },
    async ({ product }) => {
      const r = QUOTA_RULES[product];
      return text(
        [
          r.title,
          `Normal refresh: ${r.rule}`,
          `Do global resets refill it? ${r.global}`,
          `Check your quota: ${r.check}`,
          `Official source: ${r.source}`,
          `Explained on: ${r.page}`,
        ].join("\n"),
      );
    },
  );

  return server;
}
