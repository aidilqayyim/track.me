import { test } from "node:test";
import assert from "node:assert/strict";
import { OFFLINE_AREA, isWhole, packPercent, squareBounds } from "../src/lib/offlineArea.ts";

test("squareBounds makes a square of the given width around the centre", () => {
  const [w, s, e, n] = squareBounds([101.715, 3.0], 50);
  // 25 km each way. A degree of latitude is about 111 km.
  assert.ok(Math.abs(n - 3.0 - 25 / 111) < 1e-3);
  assert.ok(Math.abs(3.0 - s - 25 / 111) < 1e-3);
  // Longitude degrees are slightly shorter at 3°N, so the span is a bit wider in degrees.
  assert.ok(e - 101.715 > n - 3.0);
  assert.ok(Math.abs(e - 101.715 - (101.715 - w)) < 1e-9);
});

test("the offline area is 50 km around UPM, zoom 0 to 16", () => {
  assert.equal(OFFLINE_AREA.km, 50);
  assert.deepEqual(OFFLINE_AREA.center, [101.715, 3.0]);
  assert.equal(OFFLINE_AREA.minZoom, 0);
  assert.equal(OFFLINE_AREA.maxZoom, 16);
  assert.deepEqual(OFFLINE_AREA.bounds, squareBounds([101.715, 3.0], 50));
});

test("packPercent rounds down and stays within 0 to 100", () => {
  assert.equal(packPercent(undefined), 0);
  assert.equal(packPercent(0), 0);
  assert.equal(packPercent(42.9), 42);
  assert.equal(packPercent(100), 100);
  assert.equal(packPercent(130), 100);
  assert.equal(packPercent(Number.NaN), 0);
});

test("a saved map is whole only when every file is there, and never while the count is still 0 of 0", () => {
  assert.equal(isWhole(0, 0), false);
  assert.equal(isWhole(10, 250), false);
  assert.equal(isWhole(250, 250), true);
});
