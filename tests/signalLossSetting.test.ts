import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_THRESHOLD,
  MAX_THRESHOLD,
  MIN_THRESHOLD,
  parseThreshold,
  withThreshold,
} from "../src/lib/signalLossSetting.ts";
import type { SavedPairing } from "../src/lib/pairingStore.ts";

const PAIRING: SavedPairing = {
  deviceId: "AA:BB",
  nodeId: "!f66fa0ac",
  role: "base",
  thresholdMinutes: 10,
  pairedAt: "2026-12-18T01:00:00.000Z",
};

test("10 minutes by default, 1 to 120 allowed", () => {
  assert.deepEqual([DEFAULT_THRESHOLD, MIN_THRESHOLD, MAX_THRESHOLD], [10, 1, 120]);
});

test("a whole number of minutes from 1 to 120 is accepted", () => {
  assert.equal(parseThreshold("1"), 1);
  assert.equal(parseThreshold(" 15 "), 15);
  assert.equal(parseThreshold("120"), 120);
});

test("anything else is refused", () => {
  for (const bad of ["", "0", "121", "7.5", "-3", "abc", "10 min"]) assert.equal(parseThreshold(bad), null, bad);
});

test("changing the minutes keeps the pairing time, so the trip, Log and chat don't reset", () => {
  const next = withThreshold(PAIRING, 20);
  assert.equal(next.thresholdMinutes, 20);
  assert.equal(next.pairedAt, PAIRING.pairedAt);
  assert.deepEqual({ ...next, thresholdMinutes: 10 }, PAIRING);
});
