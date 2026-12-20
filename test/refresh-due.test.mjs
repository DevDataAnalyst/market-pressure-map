import test from "node:test";
import assert from "node:assert/strict";
import { isDue, lastCutoff } from "../scripts/refresh-due.mjs";

const at = (s) => new Date(s);

test("the cutoff is 6 AM IST (00:30 UTC) today, or yesterday before it", () => {
  assert.equal(new Date(lastCutoff(at("2026-12-21T01:15:00Z"))).toISOString(), "2026-12-21T00:30:00.000Z");
  assert.equal(new Date(lastCutoff(at("2026-12-21T00:10:00Z"))).toISOString(), "2026-12-20T00:30:00.000Z");
  assert.equal(new Date(lastCutoff(at("2026-12-20T19:30:00Z"))).toISOString(), "2026-12-20T00:30:00.000Z");
});

test("dispatched and push runs always refresh", () => {
  const stamps = ["2026-12-21T01:20:00Z", "2026-12-21T01:21:00Z"];
  assert.equal(isDue({ event: "workflow_dispatch", now: at("2026-12-21T01:30:00Z"), stamps }).run, true);
  assert.equal(isDue({ event: "push", now: at("2026-12-21T01:30:00Z"), stamps }).run, true);
});

test("a backup skips when the morning refresh already ran", () => {
  const stamps = ["2026-12-21T01:20:00Z", "2026-12-21T01:21:00Z"];
  assert.equal(isDue({ event: "schedule", now: at("2026-12-21T07:40:00Z"), stamps }).run, false);
  // An undelayed 1 AM IST backup the same evening still sees this morning's refresh.
  assert.equal(isDue({ event: "schedule", now: at("2026-12-21T19:31:00Z"), stamps }).run, false);
});

test("a backup refreshes when the morning refresh is missing", () => {
  const stamps = ["2026-12-20T09:53:00Z", "2026-12-20T09:53:00Z"];
  assert.equal(isDue({ event: "schedule", now: at("2026-12-21T01:35:00Z"), stamps }).run, true);
});

test("a backup refreshes when either file is stale or missing", () => {
  assert.equal(isDue({ event: "schedule", now: at("2026-12-21T02:00:00Z"), stamps: ["2026-12-21T01:20:00Z", "2026-12-20T09:53:00Z"] }).run, true);
  assert.equal(isDue({ event: "schedule", now: at("2026-12-21T02:00:00Z"), stamps: ["2026-12-21T01:20:00Z", ""] }).run, true);
});
