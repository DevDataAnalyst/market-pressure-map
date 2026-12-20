// Markets before the open: latest closes for Indian and global markets, and what the overnight global
// moves mean for Indian markets. No API key. Writes public/data/markets.json; an instrument whose sources
// all fail keeps its previous data (marked stale).
//
// Sources (public, no key):
// - Yahoo Finance chart data (daily closes, plus the live price for markets still trading).
// - Stooq daily CSV, as a fallback for the global instruments.
//
// The overnight read ("cue") is a reviewed rule of thumb, like the El Niño channels: each global
// instrument's one-day move is turned into points (one point per typical-sized move, up to three) and
// passed to the Indian sectors and market gauges it reaches. It is shown next to the news scores and is
// not added to them.
//
// Run: node scripts/markets.mjs                     (fetch and write)
//      node scripts/markets.mjs --dry-run           (fetch and print a summary only)
//      node scripts/markets.mjs --from file.json    (build from saved Yahoo chart responses keyed by id)
import { readFile, writeFile } from "node:fs/promises";
import { fetchText } from "./shared.mjs";

const OUT = new URL("../public/data/markets.json", import.meta.url);
const DRY = process.argv.includes("--dry-run") || process.env.DRY_RUN === "1";

// kind "pct": moves in percent. kind "yield": the value is a yield in percent and moves are in basis points.
// up: whether a rise is good for Indian markets (true), bad (false) or neither (null); it only colours the page.
// step: a typical one-day move, worth one point in the overnight read.
// cue: sectors (ind) and gauges (eco) a rise reaches, with the sign of the effect; a fall reverses it.
export const INSTRUMENTS = [
  { id: "nifty", group: "india", label: "Nifty 50", yahoo: "^NSEI", up: true, note: "NSE benchmark; closes 3:30 PM IST" },
  { id: "sensex", group: "india", label: "Sensex", yahoo: "^BSESN", up: true, note: "BSE benchmark" },
  { id: "banknifty", group: "india", label: "Nifty Bank", yahoo: "^NSEBANK", up: true, note: "Banks index" },
  { id: "indiavix", group: "india", label: "India VIX", yahoo: "^INDIAVIX", up: false, note: "Expected Nifty volatility; higher means more nervous" },
  { id: "usdinr", group: "india", label: "US dollar / rupee", yahoo: "INR=X", stooq: "usdinr", up: false, decimals: 2, note: "Rupees per dollar; a rise is a weaker rupee" },

  { id: "sp500", group: "global", label: "S&P 500", yahoo: "^GSPC", stooq: "^spx", up: true, step: 1,
    cue: { eco: { equities: 1, flows: 1 } },
    reads: ["US stocks rose, which tends to lift risk appetite and foreign buying in India.", "US stocks fell, which tends to dent risk appetite and foreign buying in India."] },
  { id: "nasdaq", group: "global", label: "Nasdaq Composite", yahoo: "^IXIC", stooq: "^ndq", up: true, step: 1.3,
    cue: { ind: { tech: 1 } },
    reads: ["US tech stocks rose, usually a lift for Indian IT services.", "US tech stocks fell, usually a drag on Indian IT services."] },
  { id: "dow", group: "global", label: "Dow Jones", yahoo: "^DJI", stooq: "^dji", up: true },
  { id: "ftse", group: "global", label: "FTSE 100", yahoo: "^FTSE", stooq: "^ukx", up: true },
  { id: "dax", group: "global", label: "DAX", yahoo: "^GDAXI", stooq: "^dax", up: true },
  { id: "nikkei", group: "global", label: "Nikkei 225", yahoo: "^N225", stooq: "^nkx", up: true, step: 1.2,
    cue: { eco: { equities: 1 } },
    reads: ["Japanese stocks rose, a positive cue for Asian trading.", "Japanese stocks fell, a negative cue for Asian trading."] },
  { id: "hangseng", group: "global", label: "Hang Seng", yahoo: "^HSI", stooq: "^hsi", up: true, step: 1.5,
    cue: { ind: { materials: 1 } },
    reads: ["Hong Kong stocks rose, a sign of firmer Chinese demand for metals.", "Hong Kong stocks fell, a sign of softer Chinese demand for metals."] },
  { id: "shanghai", group: "global", label: "Shanghai Composite", yahoo: "000001.SS", stooq: "^shc", up: true },
  { id: "brent", group: "global", label: "Brent crude", yahoo: "BZ=F", stooq: "cb.f", unit: "$/bbl", up: false, decimals: 2, step: 2,
    cue: { ind: { transport: -1, consumer: -1, autos: -1 }, eco: { inflation: -1, rupee: -1, fiscal: -1 } },
    reads: ["Oil rose: a bigger import bill for India, more inflation risk and pressure on the rupee.", "Oil fell: a smaller import bill for India, less inflation risk and relief for the rupee."] },
  { id: "gold", group: "global", label: "Gold", yahoo: "GC=F", stooq: "gc.f", unit: "$/oz", up: null, decimals: 0 },
  { id: "us10y", group: "global", label: "US 10-year yield", yahoo: "^TNX", stooq: "10usy.b", kind: "yield", unit: "%", up: false, decimals: 2, step: 7,
    cue: { eco: { flows: -1, bonds: -1, rupee: -1 } },
    reads: ["US yields rose, which tends to pull foreign money out of Indian bonds and stocks.", "US yields fell, which tends to draw foreign money into Indian bonds and stocks."] },
  { id: "dxy", group: "global", label: "US dollar index", yahoo: "DX-Y.NYB", stooq: "dx.f", up: false, decimals: 2, step: 0.5,
    cue: { eco: { rupee: -1, flows: -1 } },
    reads: ["The dollar strengthened, a headwind for the rupee and foreign flows.", "The dollar weakened, a tailwind for the rupee and foreign flows."] },
];

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const round = (n, d = 2) => (n == null ? null : Math.round(n * 10 ** d) / 10 ** d);
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

// Yahoo chart JSON -> { series: [{ d, v }], at, open }. Dates are the exchange's local trading day.
export function parseYahoo(json, now = Date.now()) {
  const r = json && json.chart && Array.isArray(json.chart.result) ? json.chart.result[0] : null;
  if (!r) throw new Error((json && json.chart && json.chart.error && json.chart.error.description) || "no chart result");
  const ts = Array.isArray(r.timestamp) ? r.timestamp : [];
  const closes = (r.indicators && r.indicators.quote && r.indicators.quote[0] && r.indicators.quote[0].close) || [];
  const meta = r.meta || {};
  const off = num(meta.gmtoffset) || 0;
  const byDay = new Map();
  ts.forEach((t, i) => { const v = num(closes[i]); if (v != null && num(t) != null) byDay.set(new Date((t + off) * 1000).toISOString().slice(0, 10), v); });
  const series = [...byDay].map(([d, v]) => ({ d, v })).sort((a, b) => (a.d < b.d ? -1 : 1));
  const live = num(meta.regularMarketPrice), liveT = num(meta.regularMarketTime);
  if (live != null && liveT != null) {
    const d = new Date((liveT + off) * 1000).toISOString().slice(0, 10);
    const last = series[series.length - 1];
    if (last && last.d === d) last.v = live; else if (!last || d > last.d) series.push({ d, v: live });
  }
  if (series.length < 2) throw new Error(`only ${series.length} closes`);
  const p = meta.currentTradingPeriod && meta.currentTradingPeriod.regular;
  // Trading now: inside the regular session, and the latest price is from today in the exchange's time
  // zone (futures report a session window even at weekends).
  const today = new Date(now + off * 1000).toISOString().slice(0, 10);
  const open = !!(p && num(p.start) != null && num(p.end) != null && now / 1000 >= p.start && now / 1000 < p.end && series[series.length - 1].d === today);
  return { series, at: liveT != null ? new Date(liveT * 1000).toISOString() : `${series[series.length - 1].d}T00:00:00Z`, open };
}

// Stooq daily CSV (Date,Open,High,Low,Close,Volume) -> { series, at, open: false }.
export function parseStooq(text) {
  const rows = String(text).trim().split(/\r?\n/);
  if (!/^date,/i.test(rows[0] || "")) throw new Error("unexpected Stooq answer");
  const series = [];
  for (const r of rows.slice(1)) {
    const f = r.split(",");
    const v = Number(f[4]);
    if (/^\d{4}-\d{2}-\d{2}$/.test(f[0]) && Number.isFinite(v)) series.push({ d: f[0], v });
  }
  if (series.length < 2) throw new Error(`only ${series.length} closes`);
  return { series, at: `${series[series.length - 1].d}T00:00:00Z`, open: false };
}

// Moves from a daily series: one day, five trading days, and about a month.
export function moves(series, kind = "pct") {
  const last = series[series.length - 1], prev = series[series.length - 2];
  const back = (n) => series[Math.max(0, series.length - 1 - n)];
  const monthAgo = new Date(Date.parse(last.d) - 30 * 864e5).toISOString().slice(0, 10);
  const m = series.find((p) => p.d >= monthAgo) || series[0];
  const ch = (a, b) => (kind === "yield" ? round((a - b) * 100, 1) : round(((a - b) / b) * 100, 2));
  return { last: last.v, prev: prev.v, date: last.d, chg1: ch(last.v, prev.v), chg5: ch(last.v, back(5).v), chg1m: ch(last.v, m.v) };
}

// Points for one instrument's one-day move: one per typical move, rounded, capped at three.
export const points = (chg, step) => (chg == null || !step ? 0 : clamp(Math.round(chg / step), -3, 3));

const VERDICTS = [[3, "supportive"], [1, "mildly supportive"], [-0.99, "mixed"], [-2.99, "mildly weighing"], [-Infinity, "weighing"]];
export function verdict(net) { return VERDICTS.find(([min]) => net >= min)[1]; }

// The overnight read: what the global moves mean for Indian sectors and market gauges.
export function overnightCue(rows, defs = INSTRUMENTS) {
  const totals = { ind: {}, eco: {} }, drivers = [];
  for (const def of defs) {
    if (!def.cue) continue;
    const row = rows.find((r) => r.id === def.id);
    if (!row || row.stale || row.chg1 == null) continue;
    const pts = points(row.chg1, def.step);
    if (!pts) continue;
    let impact = 0;
    for (const kind of ["ind", "eco"]) for (const [id, sign] of Object.entries(def.cue[kind] || {})) { totals[kind][id] = (totals[kind][id] || 0) + sign * pts; impact += sign * pts; }
    // impact: whether this move is good (+1) or bad (-1) for Indian markets overall.
    drivers.push({ id: def.id, points: pts, impact: Math.sign(impact), chg1: row.chg1, kind: def.kind || "pct", text: def.reads[pts > 0 ? 0 : 1] });
  }
  const list = (o) => Object.entries(o).map(([id, v]) => ({ id, v: clamp(v, -3, 3) })).filter((x) => x.v).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
  const eco = list(totals.eco), ind = list(totals.ind);
  const net = eco.reduce((s, x) => s + x.v, 0);
  drivers.sort((a, b) => Math.abs(b.points) - Math.abs(a.points));
  return { net, verdict: verdict(net), eco, ind, drivers: drivers.slice(0, 5) };
}

async function yahoo(symbol) {
  const q = `range=3mo&interval=1d&includePrePost=false`;
  let last;
  for (const host of ["query1", "query2"]) {
    try { return parseYahoo(JSON.parse(await fetchText(`https://${host}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?${q}`))); }
    catch (e) { last = e; }
  }
  throw last;
}
async function stooq(symbol) {
  const d2 = new Date(), d1 = new Date(Date.now() - 100 * 864e5);
  const f = (d) => d.toISOString().slice(0, 10).replace(/-/g, "");
  return parseStooq(await fetchText(`https://stooq.com/q/d/l/?s=${encodeURIComponent(symbol)}&i=d&d1=${f(d1)}&d2=${f(d2)}`));
}

export function buildRow(def, got, source) {
  const m = moves(got.series, def.kind);
  return {
    id: def.id, group: def.group, label: def.label, kind: def.kind || "pct", unit: def.unit || "", up: def.up ?? null,
    decimals: def.decimals ?? (m.last >= 1000 ? 0 : 2), note: def.note || "",
    last: m.last, prev: m.prev, date: m.date, chg1: m.chg1, chg5: m.chg5, chg1m: m.chg1m,
    at: got.at, open: got.open, source, stale: false,
    series: got.series.slice(-30).map((p) => ({ d: p.d, v: round(p.v, 4) })),
  };
}

export async function collect({ saved } = {}) {
  let prev = {};
  try { prev = JSON.parse(await readFile(OUT, "utf8")); } catch {}
  const rows = [], tally = { yahoo: { ok: 0, n: 0 }, stooq: { ok: 0, n: 0 } };
  for (const def of INSTRUMENTS) {
    let row = null;
    try {
      tally.yahoo.n++;
      const got = saved ? parseYahoo(saved[def.id]) : await yahoo(def.yahoo);
      row = buildRow(def, got, "Yahoo Finance"); tally.yahoo.ok++;
    } catch (e) {
      console.warn(`${def.label} (Yahoo ${def.yahoo}): ${e.message}`);
      if (def.stooq && !saved) {
        try { tally.stooq.n++; row = buildRow(def, await stooq(def.stooq), "Stooq"); tally.stooq.ok++; }
        catch (e2) { console.warn(`${def.label} (Stooq ${def.stooq}): ${e2.message}`); }
      }
    }
    if (!row) { const old = (prev.instruments || []).find((x) => x.id === def.id); if (old) row = { ...old, stale: true }; }
    if (row) rows.push(row);
  }
  const sources = [
    { name: "Yahoo Finance chart data", url: "https://finance.yahoo.com/", ok: tally.yahoo.ok > 0, answered: tally.yahoo.ok, asked: tally.yahoo.n },
    ...(tally.stooq.n ? [{ name: "Stooq daily data", url: "https://stooq.com/", ok: tally.stooq.ok > 0, answered: tally.stooq.ok, asked: tally.stooq.n }] : []),
  ];
  const fresh = rows.filter((r) => !r.stale).length;
  return { fresh, data: { updatedAt: new Date().toISOString(), instruments: rows, cue: overnightCue(rows), sources } };
}

async function main() {
  const i = process.argv.indexOf("--from");
  const saved = i > 0 ? JSON.parse(await readFile(process.argv[i + 1], "utf8")) : null;
  const { fresh, data } = await collect({ saved });
  console.log(`${fresh}/${INSTRUMENTS.length} instruments fetched.`);
  for (const r of data.instruments) console.log(`${r.label}: ${r.last} (${r.date}${r.open ? ", trading" : ""}) 1d ${r.chg1}${r.kind === "yield" ? "bp" : "%"}${r.stale ? " [stale]" : ""}`);
  console.log(`Overnight read: ${data.cue.verdict} (${data.cue.net >= 0 ? "+" : ""}${data.cue.net} across the market gauges)`);
  for (const d of data.cue.drivers) console.log(`  ${d.points > 0 ? "+" : ""}${d.points} ${d.text}`);
  if (!fresh) { console.error("No market data answered; keeping the previous markets.json."); return; }
  if (DRY) return;
  await writeFile(OUT, JSON.stringify(data) + "\n");
  console.log("Wrote public/data/markets.json");
}

if (import.meta.url === `file://${process.argv[1]}`) main();
