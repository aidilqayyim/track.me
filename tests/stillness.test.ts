import { test } from "node:test";
import assert from "node:assert/strict";
import {
  AVERAGE_MS,
  COUNTDOWN_MS,
  DEFAULT_CHECK_MIN,
  MAX_CHECK_MIN,
  MIN_CHECK_MIN,
  MOVE_THRESHOLD_M,
  answerOk,
  clampMinutes,
  isStill,
  pause,
  pruneFixes,
  startCheck,
  tick,
  type Fix,
} from "../src/lib/sos/stillness.ts";

const MIN = 60_000;
const T0 = Date.parse("2026-12-18T02:00:00.000Z");
const WINDOW = 15 * MIN;
// 0.00045° of latitude is about 50 m.
const still = (from: number, to: number, jitter = 0.0001): Fix[] =>
  Array.from({ length: (to - from) / MIN + 1 }, (_, i) => ({
    atMs: from + i * MIN,
    lat: 2.9922 + (i % 2 ? jitter : -jitter),
    lon: 101.7178,
  }));

test("the settings from the design: 50 m between 5-minute averages, 60 s countdown, 15 min by default", () => {
  assert.equal(MOVE_THRESHOLD_M, 50);
  assert.equal(AVERAGE_MS, 5 * MIN);
  assert.equal(COUNTDOWN_MS, 60_000);
  assert.equal(DEFAULT_CHECK_MIN, 15);
  // 10 at least: a shorter window can't hold two separate 5-minute averages.
  assert.deepEqual([MIN_CHECK_MIN, MAX_CHECK_MIN], [10, 60]);
  assert.equal(clampMinutes(2), 10);
  assert.equal(clampMinutes(5), 10);
  assert.equal(clampMinutes(90), 60);
  assert.equal(clampMinutes(20.4), 20);
});

test("GPS wobble of about 22 m around one spot counts as not moved", () => {
  assert.equal(isStill(still(T0, T0 + WINDOW, 0.0002), T0 + WINDOW, WINDOW), true);
});

test("walking 100 m during the window counts as moved", () => {
  const fixes = still(T0, T0 + WINDOW).map((f, i) => ({ ...f, lat: f.lat + i * 0.00006 }));
  assert.equal(isStill(fixes, T0 + WINDOW, WINDOW), false);
});

test("with no fixes at the start or the end of the window it can't tell", () => {
  assert.equal(isStill(still(T0 + 6 * MIN, T0 + WINDOW), T0 + WINDOW, WINDOW), null);
  assert.equal(isStill(still(T0, T0 + 9 * MIN), T0 + WINDOW, WINDOW), null);
  assert.equal(isStill([], T0, WINDOW), null);
});

test("old fixes are dropped", () => {
  const kept = pruneFixes(still(T0, T0 + 30 * MIN), T0 + 30 * MIN, WINDOW);
  assert.equal(kept[0].atMs, T0 + 15 * MIN);
});

test("it asks once a whole window has passed without moving, then sends the SOS after 60 s", () => {
  let s = startCheck(T0);
  const fixes = still(T0, T0 + WINDOW);
  let r = tick(s, T0 + WINDOW - MIN, fixes, WINDOW, false);
  assert.equal(r.action, undefined);
  r = tick(r.state, T0 + WINDOW, fixes, WINDOW, false);
  assert.equal(r.action, "ask");
  assert.deepEqual(r.state, { resetMs: T0, askedMs: T0 + WINDOW });
  s = r.state;
  assert.equal(tick(s, T0 + WINDOW + 59_000, fixes, WINDOW, false).action, undefined);
  r = tick(s, T0 + WINDOW + COUNTDOWN_MS, fixes, WINDOW, false);
  assert.equal(r.action, "sendSos");
  assert.deepEqual(r.state, { resetMs: T0 + WINDOW + COUNTDOWN_MS });
});

test("I'm OK ends the question and starts a new window", () => {
  const asked = tick(startCheck(T0), T0 + WINDOW, still(T0, T0 + WINDOW), WINDOW, false).state;
  assert.deepEqual(answerOk(asked, T0 + WINDOW + 10_000), { resetMs: T0 + WINDOW + 10_000 });
});

test("the window counts from the last reset, not from older fixes", () => {
  const s = startCheck(T0 + 10 * MIN);
  assert.equal(tick(s, T0 + 20 * MIN, still(T0, T0 + 20 * MIN), WINDOW, false).action, undefined);
});

test("no check while an SOS is already being sent", () => {
  const r = tick(startCheck(T0), T0 + WINDOW, still(T0, T0 + WINDOW), WINDOW, true);
  assert.equal(r.action, undefined);
  assert.deepEqual(r.state, { resetMs: T0 + WINDOW });
});

test("a pause stops the check, then a new window starts when it ends", () => {
  const p = pause(startCheck(T0), T0 + MIN, 60 * MIN);
  assert.deepEqual(p, { resetMs: T0 + MIN, pausedUntilMs: T0 + 61 * MIN });
  const fixes = still(T0, T0 + 80 * MIN);
  const during = tick(p, T0 + 40 * MIN, fixes, WINDOW, false);
  assert.equal(during.action, undefined);
  const after = tick(p, T0 + 62 * MIN, fixes, WINDOW, false);
  assert.equal(after.action, undefined);
  assert.deepEqual(after.state, { resetMs: T0 + 61 * MIN });
  assert.equal(tick(after.state, T0 + 76 * MIN, fixes, WINDOW, false).action, "ask");
});

test("the shortest setting still keeps the two 5-minute averages apart, so walking counts as moved", () => {
  const w = MIN_CHECK_MIN * MIN;
  const walking = still(T0, T0 + w).map((f, i) => ({ ...f, lat: f.lat + i * 0.0001 }));
  assert.equal(isStill(walking, T0 + w, w), false);
});
