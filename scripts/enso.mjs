// El Niño and trade tracker: published ENSO indices and the trade prices and routes El Niño moves.
// No API keys. Writes public/data/enso.json; a source that fails keeps its previous data.
//
// Sources (all public, no key):
// - NOAA Climate Prediction Center: the Relative Oceanic Niño Index (RONI, CPC's official ENSO index
//   since 2025), the classic ONI, weekly Niño 3.4 sea surface temperature anomalies, and the monthly
//   ENSO diagnostic discussion (alert status and synopsis).
// - IMF Primary Commodity Prices, served as CSV by FRED (St. Louis Fed): monthly prices for crops whose
//   supply El Niño has historically hit.
// - IMF PortWatch (satellite AIS ship tracking): daily Panama Canal transits, which El Niño droughts cut.
//
// Run: node scripts/enso.mjs            (fetch and write)
//      node scripts/enso.mjs --dry-run  (fetch and print a summary only)
import { readFile, writeFile } from "node:fs/promises";
import { fetchText } from "./shared.mjs";

const OUT = new URL("../public/data/enso.json", import.meta.url);
const DRY = process.argv.includes("--dry-run") || process.env.DRY_RUN === "1";
const CPC = "https://www.cpc.ncep.noaa.gov/data/indices/";
const SEASONS = ["DJF", "JFM", "FMA", "MAM", "AMJ", "MJJ", "JJA", "JAS", "ASO", "SON", "OND", "NDJ"];

// Crops whose global supply El Niño has hit in past episodes, and the way each reaches India.
// FRED ids are IMF Primary Commodity Prices series (monthly, US dollars).
export const COMMODITIES = [
  { id: "rice", fred: "PRICENPQUSDM", label: "Rice", unit: "$/tonne", why: "A weak monsoon cuts India's kharif crop; India is the largest rice exporter and curbed exports in 2023." },
  { id: "sugar", fred: "PSUGAISAUSDM", label: "Sugar", unit: "US¢/lb", why: "Dry spells hit cane in India and Thailand; India limits sugar exports when output falls." },
  { id: "palmoil", fred: "PPOILUSDM", label: "Palm oil", unit: "$/tonne", why: "Drought in Indonesia and Malaysia cuts palm output 6–12 months later; India is the largest edible oil importer." },
  { id: "wheat", fred: "PWHEAMTUSDM", label: "Wheat", unit: "$/tonne", why: "El Niño tends to dry eastern Australia, a major exporter, and adds heat risk to India's rabi crop." },
  { id: "coffee", fred: "PCOFFROBUSDM", label: "Coffee (robusta)", unit: "US¢/lb", why: "Dry weather in Vietnam and Indonesia cuts robusta supply; India exports coffee too." },
  { id: "cocoa", fred: "PCOCOUSDM", label: "Cocoa", unit: "$/tonne", why: "West African harvests suffer in El Niño years; a cost for Indian chocolate and confectionery makers." },
];

const num = (s) => { const n = Number(s); return Number.isFinite(n) ? n : null; };
const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const pad = (n) => String(n).padStart(2, "0");

// "SEAS YR TOTAL ANOM" (ONI) or "SEAS YR ANOM" (RONI): last column is the anomaly. The season's middle
// month dates it: DJF 1950 is January 1950, NDJ 1950 is December 1950.
export function parseSeasonal(text) {
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    const f = line.trim().split(/\s+/);
    const si = SEASONS.indexOf(f[0]);
    if (si < 0 || f.length < 3) continue;
    const year = num(f[1]), anom = num(f[f.length - 1]);
    if (!year || anom == null || anom < -9 || anom > 9) continue;
    out.push({ s: f[0], y: year, m: `${year}-${pad(si + 1)}`, v: round(anom) });
  }
  return out;
}

// Weekly OISST: "Week  Nino1+2 (SST SSTA)  Nino3 (SST SSTA)  Nino34 (SST SSTA)  Nino4 (SST SSTA)".
// Week looks like 03JAN1990. Niño 3.4 anomaly is the 7th number after the date.
const MON = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };
export function parseWeekly(text) {
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(\d{2})([A-Z]{3})(\d{4})\s+(.*)$/.exec(line);
    if (!m || !MON[m[2]]) continue;
    // Columns can run together ("26.7-0.2"), so pull signed decimals rather than splitting on spaces.
    const nums = (m[4].match(/-?\d+\.\d+/g) || []).map(Number);
    if (nums.length < 8) continue;
    out.push({ w: `${m[3]}-${pad(MON[m[2]])}-${m[1]}`, v: round(nums[5]) });
  }
  return out;
}

// The monthly ENSO diagnostic discussion: issue date, alert status and synopsis sentence.
export function parseDiscussion(html) {
  const text = html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&ntilde;/g, "ñ").replace(/&Ntilde;/g, "Ñ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&[a-z]+;/gi, " ").replace(/Ni\uFFFDo/g, "Niño").replace(/Ni\uFFFDa/g, "Niña").replace(/\s+/g, " ");
  const status = /ENSO Alert System Status:\s*([A-Za-zñ\- ]+?(?:Watch|Advisory|Not Active|Final [A-Za-zñ]+ Advisory))/i.exec(text);
  const synopsis = /Synopsis:\s*(.+?\.)(?=\s+[A-Z])/.exec(text);
  const issued = /issued by\s+CLIMATE PREDICTION CENTER[^0-9]*?(\d{1,2} [A-Z][a-z]+ \d{4})/i.exec(text) || /\b(\d{1,2} (?:January|February|March|April|May|June|July|August|September|October|November|December) \d{4})\b/.exec(text);
  if (!status && !synopsis) throw new Error("no status or synopsis found");
  return {
    status: status ? status[1].trim().slice(0, 60) : "",
    synopsis: synopsis ? synopsis[1].trim().slice(0, 400) : "",
    issued: issued ? issued[1] : "",
  };
}

export function parseFredCsv(text) {
  const rows = text.trim().split(/\r?\n/);
  if (!/date/i.test(rows[0] || "")) throw new Error("unexpected FRED header");
  const out = [];
  for (const r of rows.slice(1)) {
    const [d, v] = r.split(",");
    const n = num(v);
    if (/^\d{4}-\d{2}/.test(d) && n != null && v !== ".") out.push({ m: d.slice(0, 7), v: round(n, 2) });
  }
  if (!out.length) throw new Error("no observations");
  return out;
}

async function fetchJson(url) { return JSON.parse(await fetchText(url)); }

// Daily Panama Canal transits from IMF PortWatch (ArcGIS feature service), the last 3 years.
async function fetchPanama() {
  const base = "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/Daily_Chokepoints_Data/FeatureServer/0/query";
  const since = new Date(Date.now() - 3 * 365 * 864e5).toISOString().slice(0, 10);
  const rows = [];
  for (let offset = 0; offset < 5000; offset += 1000) {
    const q = new URLSearchParams({
      where: `portname='Panama Canal' AND date >= DATE '${since}'`,
      outFields: "date,n_total", orderByFields: "date ASC",
      resultOffset: String(offset), resultRecordCount: "1000", f: "json",
    });
    const j = await fetchJson(`${base}?${q}`);
    if (j.error) throw new Error(j.error.message || "PortWatch error");
    const feats = Array.isArray(j.features) ? j.features : [];
    for (const f of feats) {
      const a = f.attributes || {};
      const t = typeof a.date === "number" ? new Date(a.date) : new Date(String(a.date));
      if (isNaN(t) || !Number.isFinite(a.n_total)) continue;
      rows.push({ d: t.toISOString().slice(0, 10), n: a.n_total });
    }
    if (!j.exceededTransferLimit && feats.length < 1000) break;
  }
  if (rows.length < 30) throw new Error(`only ${rows.length} days`);
  return rows;
}

async function main() {
  let prev = {};
  try { prev = JSON.parse(await readFile(OUT, "utf8")); } catch {}
  const sources = [];
  const attempt = async (name, url, fn) => {
    try { const v = await fn(); sources.push({ name, url, ok: true }); return v; }
    catch (e) { console.warn(`${name}: ${e.message}`); sources.push({ name, url, ok: false }); return undefined; }
  };

  const roni = await attempt("NOAA CPC · Relative Oceanic Niño Index", CPC + "RONI.ascii.txt",
    async () => { const r = parseSeasonal(await fetchText(CPC + "RONI.ascii.txt")); if (r.length < 100) throw new Error("too short"); return r; });
  const oni = await attempt("NOAA CPC · Oceanic Niño Index", CPC + "oni.ascii.txt",
    async () => { const r = parseSeasonal(await fetchText(CPC + "oni.ascii.txt")); if (r.length < 100) throw new Error("too short"); return r; });
  const weekly = await attempt("NOAA CPC · weekly Niño 3.4", CPC + "wksst9120.for",
    async () => { const r = parseWeekly(await fetchText(CPC + "wksst9120.for")); if (r.length < 20) throw new Error("too short"); return r.slice(-104); });
  const discUrl = "https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso_advisory/ensodisc.shtml";
  const outlook = await attempt("NOAA CPC · ENSO diagnostic discussion", discUrl,
    async () => ({ ...parseDiscussion(await fetchText(discUrl)), url: discUrl }));

  const commodities = [];
  for (const c of COMMODITIES) {
    const url = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${c.fred}`;
    const series = await attempt(`IMF commodity prices via FRED · ${c.label}`, url,
      async () => parseFredCsv(await fetchText(url)).filter((p) => p.m >= "1990-01"));
    const old = (prev.commodities || []).find((x) => x.id === c.id);
    const keep = series || (old && old.series);
    if (keep) commodities.push({ id: c.id, label: c.label, unit: c.unit, why: c.why, source: "IMF Primary Commodity Prices (FRED " + c.fred + ")", url: `https://fred.stlouisfed.org/series/${c.fred}`, series: keep });
  }

  const panama = await attempt("IMF PortWatch · Panama Canal transits", "https://portwatch.imf.org/", fetchPanama);

  const ok = sources.filter((s) => s.ok).length;
  if (!ok) { console.error("No El Niño source answered; keeping the previous enso.json."); return; }

  const data = {
    updatedAt: new Date().toISOString(),
    index: (roni || (prev.roni && prev.roni.length)) ? "RONI" : "ONI",
    roni: roni || prev.roni || [],
    // The classic ONI is kept only as a fallback when the relative index is unavailable.
    oni: roni ? [] : (oni || prev.oni || []),
    weekly: weekly || prev.weekly || [],
    outlook: outlook || prev.outlook || null,
    commodities,
    panama: panama || prev.panama || [],
    sources,
  };

  const series = data.index === "RONI" ? data.roni : data.oni;
  const last = series[series.length - 1], wk = data.weekly[data.weekly.length - 1], pn = data.panama[data.panama.length - 1];
  console.log(`${ok}/${sources.length} sources answered.`);
  if (last) console.log(`${data.index} ${last.s} ${last.y}: ${last.v}`);
  if (wk) console.log(`Weekly Niño 3.4 (${wk.w}): ${wk.v}`);
  if (data.outlook) console.log(`CPC: ${data.outlook.status} · ${data.outlook.issued} · ${data.outlook.synopsis}`);
  for (const c of data.commodities) { const p = c.series[c.series.length - 1]; console.log(`${c.label}: ${p.v} ${c.unit} (${p.m})`); }
  if (pn) console.log(`Panama Canal (${pn.d}): ${pn.n} transits`);
  if (DRY) return;
  await writeFile(OUT, JSON.stringify(data) + "\n");
  console.log("Wrote public/data/enso.json");
}

if (import.meta.url === `file://${process.argv[1]}`) main();
