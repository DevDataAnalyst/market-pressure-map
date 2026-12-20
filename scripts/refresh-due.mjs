// Decides whether a run of the daily refresh should refresh the data.
//
// The site is meant to be fresh by 8 AM IST. The main trigger is a Vercel cron that starts the workflow
// by workflow_dispatch at about 6:30–7:30 AM IST (see api/cron-refresh.js); dispatched runs start within
// a minute. GitHub's own schedule is only a backup, because GitHub often starts scheduled runs hours
// late. A scheduled run therefore refreshes only if nothing has refreshed since this morning's cutoff
// (6 AM IST, 00:30 UTC), so a backup that lands early or late never replaces a good morning refresh.
// Dispatched and push runs always refresh.
//
// Run: node scripts/refresh-due.mjs   (prints the decision and writes run=true|false to $GITHUB_OUTPUT)
import { readFileSync, appendFileSync } from "node:fs";

// 6 AM IST. Indian markets open at 9:15 AM IST; by 6 AM the US session (closes 2:30 AM IST, 1:30 AM in
// US summer time) and Europe's are over, and Tokyo opens at 5:30 AM IST.
export const CUTOFF_UTC = { h: 0, m: 30 };

// The most recent cutoff at or before `now` (a Date), as epoch milliseconds.
export function lastCutoff(now, cutoff = CUTOFF_UTC) {
  const t = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), cutoff.h, cutoff.m);
  return t <= now.getTime() ? t : t - 864e5;
}

// event: the GitHub event name. stamps: ISO times of the last refresh of each data file that must be fresh.
export function isDue({ event, now = new Date(), stamps = [] }) {
  if (event !== "schedule") return { run: true, reason: `Triggered by ${event || "hand"}; refreshing.` };
  const since = lastCutoff(now);
  const times = stamps.map((s) => Date.parse(s || ""));
  const fresh = times.length > 0 && times.every((t) => Number.isFinite(t) && t >= since);
  return fresh
    ? { run: false, reason: `Already refreshed since ${new Date(since).toISOString()} (6 AM IST); skipping this backup run.` }
    : { run: true, reason: `Not refreshed since ${new Date(since).toISOString()} (6 AM IST); refreshing.` };
}

function stampOf(file, key) {
  try { return JSON.parse(readFileSync(new URL(`../public/data/${file}`, import.meta.url), "utf8"))[key] || ""; } catch { return ""; }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const d = isDue({ event: process.env.EVENT, stamps: [stampOf("osint.json", "updatedAt"), stampOf("scan.json", "scannedAt")] });
  console.log(d.reason);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `run=${d.run}\n`);
}
