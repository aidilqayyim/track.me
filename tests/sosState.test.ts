import { test } from "node:test";
import assert from "node:assert/strict";
import {
  RESEND_MS,
  dueToResend,
  markComing,
  noteSent,
  onBaseReply,
  onSafeHeard,
  onSosHeard,
  replyFor,
  startSos,
  type BaseSosState,
} from "../src/lib/sos/state.ts";

const T0 = Date.parse("2026-12-17T10:00:00.000Z");
const HIKER = "!a35af074";
const EMPTY: BaseSosState = { open: {}, safeAt: {} };

test("the hiker resends every 30 s", () => {
  assert.equal(RESEND_MS, 30_000);
  const s = startSos(T0);
  assert.deepEqual(s, { startedMs: T0, lastSentMs: T0, phase: "sending", sends: 1 });
  assert.equal(dueToResend(s, T0 + 29_000), false);
  assert.equal(dueToResend(s, T0 + 30_000), true);
  assert.equal(dueToResend(null, T0), false);
  assert.deepEqual(noteSent(s, T0 + 30_000), { ...s, lastSentMs: T0 + 30_000, sends: 2 });
});

test("the hiker's status only moves forward: sending, reached base, base coming", () => {
  const s = startSos(T0);
  const r = onBaseReply(s, "received");
  assert.equal(r?.phase, "received");
  const c = onBaseReply(r, "coming");
  assert.equal(c?.phase, "coming");
  assert.equal(onBaseReply(c, "received"), c);
  assert.equal(onBaseReply(null, "coming"), null);
});

test("the base opens an SOS once, then updates it", () => {
  const a = onSosHeard(EMPTY, HIKER, T0, { lat: 3, lon: 101 });
  assert.equal(a.isNew, true);
  assert.deepEqual(a.state.open[HIKER], { nodeId: HIKER, firstMs: T0, lastMs: T0, lat: 3, lon: 101, coming: false, sends: 1 });
  const b = onSosHeard(a.state, HIKER, T0 + 30_000, { lat: 3.1, lon: 101.1 });
  assert.equal(b.isNew, false);
  assert.deepEqual(b.state.open[HIKER], { nodeId: HIKER, firstMs: T0, lastMs: T0 + 30_000, lat: 3.1, lon: 101.1, coming: false, sends: 2 });
});

test("an SOS with no position keeps the last known one", () => {
  const a = onSosHeard(EMPTY, HIKER, T0, { lat: 3, lon: 101 }).state;
  const b = onSosHeard(a, HIKER, T0 + 30_000).state;
  assert.equal(b.open[HIKER].lat, 3);
});

test("the base replies 'received' until it taps I'm coming", () => {
  const a = onSosHeard(EMPTY, HIKER, T0).state;
  assert.equal(replyFor(a.open[HIKER]), "received");
  const c = markComing(a, HIKER);
  assert.equal(replyFor(c.open[HIKER]), "coming");
  assert.equal(markComing(c, "!00000001"), c);
});

test("safe closes the SOS; an older SOS heard late doesn't reopen it", () => {
  const a = onSosHeard(EMPTY, HIKER, T0).state;
  const s = onSafeHeard(a, HIKER, T0 + 60_000);
  assert.equal(s.wasOpen, true);
  assert.equal(HIKER in s.state.open, false);
  const late = onSosHeard(s.state, HIKER, T0 + 30_000);
  assert.equal(late.isNew, false);
  assert.equal(late.state, s.state);
  // A new SOS after that opens again.
  assert.equal(onSosHeard(s.state, HIKER, T0 + 120_000).isNew, true);
  assert.equal(onSafeHeard(EMPTY, HIKER, T0).wasOpen, false);
});

test("an SOS from the Are you OK? check is marked on both phones", () => {
  assert.deepEqual(startSos(T0, true), { startedMs: T0, lastSentMs: T0, phase: "sending", sends: 1, noResponse: true });
  const a = onSosHeard(EMPTY, HIKER, T0, undefined, true).state;
  assert.equal(a.open[HIKER].noResponse, true);
  // Stays marked when later copies arrive.
  assert.equal(onSosHeard(a, HIKER, T0 + 30_000).state.open[HIKER].noResponse, true);
});
