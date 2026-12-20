import test from "node:test";
import assert from "node:assert/strict";
import { parseYahoo, parseStooq, moves, points, overnightCue, buildRow, verdict, INSTRUMENTS } from "../scripts/markets.mjs";

// A Yahoo chart answer with daily closes (UTC timestamps at the exchange's open) and the live price.
function yahoo(closes, { start = Date.UTC(2026, 10, 3, 14, 30) / 1000, live, liveT, gmtoffset = -18000, period } = {}) {
  const timestamp = closes.map((_, i) => start + i * 86400);
  return { chart: { error: null, result: [{
    meta: { gmtoffset, regularMarketPrice: live, regularMarketTime: liveT, currentTradingPeriod: period ? { regular: period } : undefined },
    timestamp, indicators: { quote: [{ close: closes }] },
  }] } };
}

test("parseYahoo reads closes by exchange day and skips gaps", () => {
  const r = parseYahoo(yahoo([100, null, 102, 101]));
  assert.deepEqual(r.series.map((p) => p.v), [100, 102, 101]);
  assert.equal(r.series[0].d, "2026-11-03");
  assert.equal(r.open, false);
});

test("parseYahoo uses the live price for today and flags a market that is trading", () => {
  const start = Date.UTC(2026, 10, 3, 0, 0) / 1000;
  const liveT = start + 2 * 86400 + 3600;
  const r = parseYahoo(yahoo([100, 101, 103], { start, live: 104, liveT, gmtoffset: 32400, period: { start: liveT - 600, end: liveT + 7200 } }), liveT * 1000);
  assert.equal(r.series.at(-1).v, 104);
  assert.equal(r.series.length, 3);
  assert.equal(r.open, true);
});

test("parseYahoo does not call a market trading when its latest price is from an earlier day", () => {
  const start = Date.UTC(2026, 11, 16, 14, 30) / 1000;
  const liveT = start + 2 * 86400;
  const sunday = Date.UTC(2026, 11, 20, 15, 0);
  const r = parseYahoo(yahoo([100, 101, 103], { start, live: 103, liveT, period: { start: sunday / 1000 - 3600, end: sunday / 1000 + 3600 } }), sunday);
  assert.equal(r.open, false);
});

test("parseYahoo rejects an error answer", () => {
  assert.throws(() => parseYahoo({ chart: { result: null, error: { description: "No data found" } } }), /No data found/);
});

test("parseStooq reads a daily CSV", () => {
  const r = parseStooq("Date,Open,High,Low,Close,Volume\n2026-12-17,1,1,1,4.10,0\n2026-12-18,1,1,1,4.18,0\n");
  assert.deepEqual(r.series, [{ d: "2026-12-17", v: 4.1 }, { d: "2026-12-18", v: 4.18 }]);
  assert.throws(() => parseStooq("No data"), /unexpected/);
});

test("moves gives percent changes, and basis points for yields", () => {
  const s = Array.from({ length: 30 }, (_, i) => ({ d: new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10), v: 100 + i }));
  const m = moves(s);
  assert.equal(m.last, 129);
  assert.equal(m.chg1, round2(((129 - 128) / 128) * 100));
  assert.equal(m.chg5, round2(((129 - 124) / 124) * 100));
  const y = moves([{ d: "2026-12-17", v: 4.1 }, { d: "2026-12-18", v: 4.18 }], "yield");
  assert.equal(y.chg1, 8);
});
const round2 = (n) => Math.round(n * 100) / 100;

test("points count typical moves and cap at three", () => {
  assert.equal(points(0.4, 1), 0);
  assert.equal(points(1.6, 1), 2);
  assert.equal(points(-9, 1), -3);
  assert.equal(points(2, undefined), 0);
});

test("the overnight read passes global moves to Indian sectors and gauges", () => {
  const row = (id, chg1) => ({ id, chg1, stale: false });
  // Oil up 4% (2 points), US stocks down 1% (-1), Nasdaq down 2.6% (-2), dollar flat.
  const cue = overnightCue([row("brent", 4), row("sp500", -1), row("nasdaq", -2.6), row("dxy", 0.1)]);
  const eco = Object.fromEntries(cue.eco.map((x) => [x.id, x.v]));
  const ind = Object.fromEntries(cue.ind.map((x) => [x.id, x.v]));
  assert.equal(eco.inflation, -2);
  assert.equal(eco.rupee, -2);
  assert.equal(eco.equities, -1);
  assert.equal(eco.flows, -1);
  assert.equal(ind.tech, -2);
  assert.equal(ind.transport, -2);
  assert.equal(cue.verdict, "weighing");
  assert.deepEqual(cue.drivers.slice(0, 2).map((d) => d.id).sort(), ["brent", "nasdaq"]);
  assert.match(cue.drivers.find((d) => d.id === "brent").text, /Oil rose/);
  assert.equal(cue.drivers.find((d) => d.id === "brent").impact, -1);
  assert.equal(cue.drivers.at(-1).id, "sp500");
});

test("stale instruments are left out of the overnight read", () => {
  const cue = overnightCue([{ id: "brent", chg1: 6, stale: true }]);
  assert.equal(cue.net, 0);
  assert.equal(cue.verdict, "mixed");
});

test("verdict bands", () => {
  assert.equal(verdict(4), "supportive");
  assert.equal(verdict(1), "mildly supportive");
  assert.equal(verdict(0), "mixed");
  assert.equal(verdict(-2), "mildly weighing");
  assert.equal(verdict(-5), "weighing");
});

test("every instrument with a cue has a step and both readings, and ids are unique", () => {
  const ids = new Set();
  for (const d of INSTRUMENTS) {
    assert.ok(!ids.has(d.id), d.id); ids.add(d.id);
    assert.ok(d.yahoo, d.id);
    if (d.cue) { assert.ok(d.step > 0, d.id); assert.equal(d.reads.length, 2, d.id); }
  }
});

test("buildRow keeps the last 30 points and the instrument's display details", () => {
  const def = INSTRUMENTS.find((d) => d.id === "us10y");
  const series = Array.from({ length: 40 }, (_, i) => ({ d: new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10), v: 4 + i / 100 }));
  const r = buildRow(def, { series, at: "2026-12-10T21:00:00Z", open: false }, "Yahoo Finance");
  assert.equal(r.series.length, 30);
  assert.equal(r.kind, "yield");
  assert.equal(r.chg1, 1);
  assert.equal(r.up, false);
});
