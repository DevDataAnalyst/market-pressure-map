// News pulse: pulls the latest financial, political, geopolitical and trade-deal headlines for
// India from NewsAPI.org, reads each one with the keyword rules (good or bad for Indian markets?)
// and writes public/data/news.json for the front page. The keyword scan (rule-scan.mjs) also
// scores these headlines alongside its own searches.
//   NEWSAPI_KEY=... node scripts/newsapi.mjs          fetch and write news.json
//   node scripts/newsapi.mjs responses.json            build from saved responses ({ "<query id>": <NewsAPI JSON> })
// The key comes from the NEWSAPI_KEY repository secret and is never written anywhere. Without it,
// or if every request fails, the previous news.json is left as it is.
// Budget: 5 requests a run, well inside NewsAPI's free limit of 100 a day.
import { readFile, writeFile } from "node:fs/promises";
import { headlineImpact } from "./rule-scan.mjs";
import { titleKey } from "./shared.mjs";

export const NEWS_PATH = new URL("../public/data/news.json", import.meta.url);
const API = "https://newsapi.org/v2/";
const WINDOW_DAYS = 3;
const PER_CATEGORY = 24;
const warn = (msg) => console.warn(process.env.GITHUB_ACTIONS ? `::warning::${msg}` : msg);

// Display order. Requests run in `claim` order so a headline that fits two categories lands in the
// more specific one (a tariff story about Iran is a trade story, not a general financial one).
const CATEGORIES = [
  { id: "financial", label: "Financial", claim: 3 },
  { id: "political", label: "Political", claim: 4 },
  { id: "geopolitics", label: "Geopolitics", claim: 2 },
  { id: "trade", label: "Trade deals", claim: 1 },
];
const QUERIES = [
  { id: "trade", category: "trade", endpoint: "everything",
    params: { q: '("trade deal" OR "trade agreement" OR "free trade" OR FTA OR tariff OR tariffs OR "trade talks" OR "trade pact" OR "import duty") AND India' } },
  { id: "geopolitics", category: "geopolitics", endpoint: "everything",
    params: { q: '(Iran OR Hormuz OR "Red Sea" OR Russia OR Ukraine OR China OR Pakistan OR Israel OR sanctions OR war OR ceasefire) AND (India OR oil OR shipping OR markets)' } },
  { id: "financial-top", category: "financial", endpoint: "top-headlines", params: { country: "in", category: "business" } },
  { id: "financial", category: "financial", endpoint: "everything",
    params: { q: '(Sensex OR Nifty OR RBI OR rupee OR "bond yield" OR inflation OR FPI OR "repo rate" OR GDP) AND India' } },
  { id: "political", category: "political", endpoint: "everything",
    params: { q: 'India AND (government OR parliament OR "Lok Sabha" OR "Rajya Sabha" OR cabinet OR election OR "Prime Minister" OR budget OR minister)' } },
];

async function request(q) {
  const from = new Date(Date.now() - WINDOW_DAYS * 864e5).toISOString().slice(0, 19);
  const params = q.endpoint === "everything"
    ? { ...q.params, language: "en", sortBy: "publishedAt", searchIn: "title,description", from, pageSize: "60" }
    : { ...q.params, pageSize: "60" };
  const url = API + q.endpoint + "?" + new URLSearchParams(params);
  const res = await fetch(url, {
    headers: { "X-Api-Key": process.env.NEWSAPI_KEY, "User-Agent": "market-pressure-map/1.0", Accept: "application/json" },
    signal: AbortSignal.timeout(20_000),
  });
  const body = await res.json().catch(() => ({}));
  // NewsAPI explains failures in the body ({ status: "error", code, message }); never echo the request URL or key.
  if (!res.ok || body.status !== "ok") throw new Error(`${res.status} ${body.code || ""} ${String(body.message || "").slice(0, 160)}`.trim());
  return body;
}

const clip = (s, n) => {
  const t = String(s ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : t;
};

// One article -> what the page shows. `tilt` is the summed gauge score from the keyword rules:
// above zero reads good for Indian markets, below zero bad, 0 means no rule matched.
export function toArticle(a) {
  const source = clip(a?.source?.name, 60);
  let title = clip(a?.title, 220);
  if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -source.length - 3).trim();
  const url = String(a?.url ?? "");
  const published = Date.parse(a?.publishedAt);
  if (!title || title === "[Removed]" || !/^https:\/\//.test(url) || Number.isNaN(published)) return null;
  const hit = headlineImpact(title);
  const eco = hit ? Object.entries(hit.eco) : [];
  const ind = hit ? Object.entries(hit.ind).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])) : [];
  return {
    title,
    description: clip(a.description, 240),
    source,
    url,
    publishedAt: new Date(published).toISOString(),
    tilt: eco.reduce((s, [, v]) => s + v, 0),
    read: hit ? hit.label : "",
    theme: hit ? hit.theme : "",
    sectors: ind.slice(0, 3).map(([id, score]) => ({ id, score })),
    gauges: eco.map(([id, score]) => ({ id, score })),
  };
}

export function build(responses) {
  const cutoff = Date.now() - WINDOW_DAYS * 864e5;
  const seen = new Set();
  const byCat = Object.fromEntries(CATEGORIES.map((c) => [c.id, []]));
  const order = [...QUERIES].sort((a, b) => CATEGORIES.find((c) => c.id === a.category).claim - CATEGORIES.find((c) => c.id === b.category).claim);
  for (const q of order) {
    for (const raw of responses[q.id]?.articles ?? []) {
      const a = toArticle(raw);
      if (!a || Date.parse(a.publishedAt) < cutoff) continue;
      const key = titleKey(a.title);
      if (seen.has(key)) continue;
      seen.add(key);
      byCat[q.category].push(a);
    }
  }
  return CATEGORIES.map((c) => {
    const articles = byCat[c.id].sort((x, y) => y.publishedAt.localeCompare(x.publishedAt)).slice(0, PER_CATEGORY);
    return {
      id: c.id,
      label: c.label,
      up: articles.filter((a) => a.tilt > 0).length,
      down: articles.filter((a) => a.tilt < 0).length,
      articles,
    };
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let responses = {};
  let ok = 0;
  if (process.argv[2]) {
    responses = JSON.parse(await readFile(process.argv[2], "utf8"));
    ok = Object.keys(responses).length;
  } else {
    if (!process.env.NEWSAPI_KEY) {
      warn("NEWSAPI_KEY is not set (add it under Settings → Secrets and variables → Actions); keeping the previous news.json.");
      process.exit(0);
    }
    for (const q of QUERIES) {
      try {
        responses[q.id] = await request(q);
        ok++;
      } catch (err) {
        warn(`NewsAPI request "${q.id}" failed: ${err.message}`);
      }
    }
  }
  if (!ok) {
    warn("Every NewsAPI request failed; keeping the previous news.json.");
    process.exit(0);
  }
  const categories = build(responses);
  const total = categories.reduce((n, c) => n + c.articles.length, 0);
  if (total < 5) {
    warn(`Only ${total} usable NewsAPI articles; keeping the previous news.json.`);
    process.exit(0);
  }
  await writeFile(NEWS_PATH, JSON.stringify({
    updatedAt: new Date().toISOString(),
    source: "NewsAPI.org",
    windowDays: WINDOW_DAYS,
    requests: { ok, total: QUERIES.length },
    categories,
  }, null, 1) + "\n");
  console.log(`${ok}/${QUERIES.length} NewsAPI requests ok; ${total} articles: ` + categories.map((c) => `${c.label} ${c.articles.length} (${c.up}▲ ${c.down}▼)`).join(", "));
}
