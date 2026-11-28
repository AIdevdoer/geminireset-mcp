// Reads the public reset data published by geminireset.dev and derives stats from it.

export const SITE = "https://geminireset.dev";
const DATA = `${SITE}/_d/resets`;

export type ResetEvent = {
  slug: string;
  type: "reset" | "boost";
  date: string;
  label: string;
  scope: string;
  title: string;
  text: string;
  quote: string;
  by: string;
  src: string;
};

async function getJSON<T>(key: string): Promise<T> {
  const res = await fetch(`${DATA}/${key}`, {
    headers: { accept: "application/json", "user-agent": "geminireset-mcp" },
    cf: { cacheTtl: 60, cacheEverything: true },
  } as RequestInit);
  if (!res.ok) throw new Error(`Could not load ${key} from geminireset.dev (HTTP ${res.status})`);
  return (await res.json()) as T;
}

export async function loadEvents(): Promise<ResetEvent[]> {
  const d = await getJSON<{ events: ResetEvent[] }>("events");
  return [...(d.events || [])].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
}

/** Global resets only, newest first. Falls back to the dates list if the events key is unavailable. */
export async function loadResets(): Promise<ResetEvent[]> {
  try {
    return (await loadEvents()).filter((e) => e.type === "reset");
  } catch {
    const d = await getJSON<{ resets: string[] }>("dates");
    return d.resets
      .map((iso) => ({
        slug: iso.slice(0, 10),
        type: "reset" as const,
        date: iso,
        label: fmtUtc(iso),
        scope: "",
        title: "Global Gemini quota reset",
        text: "",
        quote: "",
        by: "",
        src: "",
      }))
      .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  }
}

export function timelineUrl(slug: string): string {
  return `${SITE}/timeline#${slug}`;
}

export function fmtUtc(iso: string): string {
  const d = new Date(iso);
  const date = d.toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });
  const time = d.toLocaleTimeString("en-GB", { timeZone: "UTC", hour: "2-digit", minute: "2-digit" });
  return `${date} · ${time} UTC`;
}

export function fmtIn(iso: string | Date, timeZone: string): string {
  return new Date(iso).toLocaleString("en-US", {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  });
}

export function validTimeZone(tz?: string): string | null {
  if (!tz) return null;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return null;
  }
}

/** YYYY-MM-DD of an instant in a time zone. */
export function dayIn(d: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export function humanDuration(ms: number): string {
  const h = ms / 3_600_000;
  if (h < 1) return `${Math.max(1, Math.round(ms / 60_000))} minutes`;
  if (h < 48) return `${Math.floor(h)} hours`;
  return `${(h / 24).toFixed(1)} days`;
}

const DAY = 86_400_000;
const r1 = (n: number) => Math.round(n * 10) / 10;

export function computeStats(resets: ResetEvent[]) {
  const asc = [...resets].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  const gaps = asc.slice(1).map((e, i) => ({
    from: asc[i],
    to: e,
    ms: Date.parse(e.date) - Date.parse(asc[i].date),
  }));
  const days = gaps.map((g) => g.ms / DAY).sort((a, b) => a - b);
  const median = days.length
    ? days.length % 2
      ? days[(days.length - 1) / 2]
      : (days[days.length / 2 - 1] + days[days.length / 2]) / 2
    : 0;
  const avg = asc.length > 1 ? (Date.parse(asc[asc.length - 1].date) - Date.parse(asc[0].date)) / DAY / (asc.length - 1) : 0;
  const shortest = gaps.reduce((m, g) => (!m || g.ms < m.ms ? g : m), null as (typeof gaps)[number] | null);
  const longest = gaps.reduce((m, g) => (!m || g.ms > m.ms ? g : m), null as (typeof gaps)[number] | null);
  const perMonth: Record<string, number> = {};
  for (const e of asc) {
    const k = e.date.slice(0, 7);
    perMonth[k] = (perMonth[k] || 0) + 1;
  }
  const last5 = gaps.slice(-5).reverse().map((g) => r1(g.ms / DAY));
  const g2 = (g: (typeof gaps)[number] | null) =>
    g && {
      gap: g.ms < DAY ? `${Math.round(g.ms / 3_600_000)} hours` : `${r1(g.ms / DAY)} days`,
      from: g.from.date,
      to: g.to.date,
    };
  return {
    count: asc.length,
    first: asc[0]?.date ?? null,
    latest: asc[asc.length - 1]?.date ?? null,
    average_gap_days: r1(avg),
    median_gap_days: r1(median),
    shortest_gap: g2(shortest),
    longest_gap: g2(longest),
    last_5_gaps_days_newest_first: last5,
    resets_per_month: perMonth,
  };
}

/** Next midnight in America/Los_Angeles after `from`. */
export function nextPacificMidnight(from: Date): Date {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Los_Angeles",
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(from)
      .map((p) => [p.type, p.value]),
  );
  const secs = (Number(parts.hour) % 24) * 3600 + Number(parts.minute) * 60 + Number(parts.second);
  // Step to the next midnight; correct by an hour if a DST switch happens in between.
  let t = new Date(from.getTime() + (86400 - secs) * 1000);
  const h = Number(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour12: false, hour: "2-digit" }).format(t),
  ) % 24;
  if (h === 23) t = new Date(t.getTime() + 3_600_000);
  else if (h === 1) t = new Date(t.getTime() - 3_600_000);
  return new Date(Math.round(t.getTime() / 60_000) * 60_000);
}
