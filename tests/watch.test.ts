import { test } from "node:test";
import assert from "node:assert/strict";
import {
  GRACE_MS,
  RESUME_DELAY_MS,
  canCheck,
  checkSilence,
  milestones,
  notePosition,
  resolvedAtFor,
  silentMinutes,
  stageOf,
  unwatch,
  type WatchState,
} from "../src/lib/alerts/watch.ts";

const MIN = 60_000;
const T0 = Date.parse("2026-12-17T08:00:00.000Z");
const HIKER = "!a35af074";

const heardAt = (ms: number): WatchState => notePosition({}, HIKER, ms).state;

test("there is a milestone for every minute up to the threshold", () => {
  assert.deepEqual(milestones(10), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(milestones(3), [1, 2, 3]);
  assert.deepEqual(milestones(1), [1]);
});

test("the grace is 30 s and checks resume 60 s after reconnecting", () => {
  assert.equal(GRACE_MS, 30_000);
  assert.equal(RESUME_DELAY_MS, 60_000);
});

test("a broadcast a few seconds late is not a miss", () => {
  const { events } = checkSilence(heardAt(T0), T0 + MIN + 5_000, 10);
  assert.deepEqual(events, []);
});

test("1/10 is logged once the first minute plus grace has passed", () => {
  const r = checkSilence(heardAt(T0), T0 + MIN + GRACE_MS, 10);
  assert.deepEqual(r.events, [{ kind: "silent", nodeId: HIKER, minutes: 1, threshold: 10, atMs: T0 + MIN + GRACE_MS }]);
  // Not logged twice.
  assert.deepEqual(checkSilence(r.state, T0 + 2 * MIN, 10).events, []);
});

test("a line every minute, then the alert at 10/10", () => {
  let s = heardAt(T0);
  for (let m = 1; m <= 9; m++) {
    const r = checkSilence(s, T0 + m * MIN + GRACE_MS, 10);
    assert.deepEqual(r.events, [{ kind: "silent", nodeId: HIKER, minutes: m, threshold: 10, atMs: T0 + m * MIN + GRACE_MS }]);
    s = r.state;
  }
  const now = T0 + 10 * MIN + GRACE_MS;
  const ten = checkSilence(s, now, 10);
  assert.deepEqual(ten.events, [{ kind: "raised", nodeId: HIKER, threshold: 10, atMs: now, lastPositionMs: T0 }]);
  assert.equal(ten.state[HIKER].alertRaisedMs, now);
  assert.deepEqual(checkSilence(ten.state, now + 20 * MIN, 10).events, []);
});

test("after a pause only the highest missed milestone is logged", () => {
  const now = T0 + 11 * MIN;
  const r = checkSilence(heardAt(T0), now, 10);
  assert.deepEqual(r.events, [{ kind: "raised", nodeId: HIKER, threshold: 10, atMs: now, lastPositionMs: T0 }]);
  assert.deepEqual(r.state[HIKER].logged, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

test("a position after a silence logs heard again and starts over", () => {
  let s = checkSilence(heardAt(T0), T0 + 11 * MIN, 10).state;
  const back = notePosition(s, HIKER, T0 + 12 * MIN);
  assert.deepEqual(back.events, [
    { kind: "heard", nodeId: HIKER, silentMinutes: 12, atMs: T0 + 12 * MIN, alertRaisedMs: T0 + 11 * MIN },
  ]);
  assert.deepEqual(back.state[HIKER], { lastPositionMs: T0 + 12 * MIN, logged: [] });
  s = back.state;
  assert.deepEqual(checkSilence(s, T0 + 12 * MIN + 30_000, 10).events, []);
});

test("a regular position logs nothing", () => {
  const r = notePosition(heardAt(T0), HIKER, T0 + MIN);
  assert.deepEqual(r.events, []);
  assert.equal(r.state[HIKER].lastPositionMs, T0 + MIN);
});

test("an older replayed position changes nothing", () => {
  const s = checkSilence(heardAt(T0 + 5 * MIN), T0 + 7 * MIN, 10).state;
  const r = notePosition(s, HIKER, T0 + 4 * MIN);
  assert.equal(r.state, s);
  assert.deepEqual(r.events, []);
});

test("a heard-again after only 1/10 has no alert time", () => {
  const s = checkSilence(heardAt(T0), T0 + 2 * MIN, 10).state;
  const r = notePosition(s, HIKER, T0 + 2 * MIN + 10_000);
  assert.deepEqual(r.events, [{ kind: "heard", nodeId: HIKER, silentMinutes: 2, atMs: T0 + 2 * MIN + 10_000 }]);
});

test("resolvedAtFor never goes before the raise time", () => {
  assert.equal(resolvedAtFor(T0 + 5 * MIN, T0 + 6 * MIN), T0 + 6 * MIN);
  assert.equal(resolvedAtFor(T0 + 5 * MIN, T0 + 4 * MIN), T0 + 5 * MIN);
});

test("canCheck waits for a connection that has been up for 60 s", () => {
  assert.equal(canCheck(null, T0), false);
  assert.equal(canCheck(T0, T0 + 59_000), false);
  assert.equal(canCheck(T0, T0 + RESUME_DELAY_MS), true);
});

test("silentMinutes counts whole minutes since the last position", () => {
  assert.equal(silentMinutes(heardAt(T0)[HIKER], T0 + 7 * MIN + 59_000), 7);
  assert.equal(silentMinutes(undefined, T0), 0);
});

test("unwatch removes the node, so it raises nothing more", () => {
  const s = checkSilence(heardAt(T0), T0 + 11 * MIN, 10).state;
  const after = unwatch(s, HIKER);
  assert.equal(HIKER in after, false);
  assert.deepEqual(checkSilence(after, T0 + 60 * MIN, 10).events, []);
});

test("an unwatched node that sends a position again is watched from scratch", () => {
  const s = unwatch(checkSilence(heardAt(T0), T0 + 11 * MIN, 10).state, HIKER);
  const back = notePosition(s, HIKER, T0 + 30 * MIN);
  assert.deepEqual(back.events, []);
  assert.deepEqual(back.state[HIKER], { lastPositionMs: T0 + 30 * MIN, logged: [] });
});

test("unwatching a node that isn't watched changes nothing", () => {
  const s = heardAt(T0);
  assert.equal(unwatch(s, "!00000099"), s);
});

test("stageOf: ok while heard, silent from 1/10, lost once the alert is raised", () => {
  assert.equal(stageOf(undefined), "ok");
  assert.equal(stageOf(heardAt(T0)[HIKER]), "ok");
  const one = checkSilence(heardAt(T0), T0 + MIN + GRACE_MS, 10).state;
  assert.equal(stageOf(one[HIKER]), "silent");
  const ten = checkSilence(one, T0 + 10 * MIN + GRACE_MS, 10).state;
  assert.equal(stageOf(ten[HIKER]), "lost");
});
