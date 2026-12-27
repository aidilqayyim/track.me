import { test } from "node:test";
import assert from "node:assert/strict";
import { MAP_OFFLINE_SHOW_MS, isMapNetworkError, mapOfflineText } from "../src/lib/mapNetwork.ts";

test("download failures from MapLibre count as the map being offline", () => {
  assert.equal(
    isMapNetworkError(
      "Failed to load source openmaptiles: java.security.cert.CertPathValidatorException: Trust anchor for certification path not found.",
    ),
    true,
  );
  assert.equal(isMapNetworkError("Failed to load glyph range 0-255 for font stack Noto Sans Regular:( timeout)"), true);
  assert.equal(isMapNetworkError("Failed to load tile 14/13000/8000=>13000: Unable to resolve host"), true);
  assert.equal(isMapNetworkError("Request failed due to a temporary error: Unable to resolve host \"tiles.openfreemap.org\""), true);
});

test("MapLibre's thread and category prefix doesn't hide a download failure", () => {
  assert.equal(
    isMapNetworkError(
      "{com.trackme.app}[Style]: Failed to load source openmaptiles: java.security.cert.CertPathValidatorException: Trust anchor for certification path not found.",
    ),
    true,
  );
  assert.equal(
    isMapNetworkError(
      "{TextureViewRend}[Style]: Failed to load glyph range 0-255 for font stack Noto Sans Regular:( java.security.cert.CertPathValidatorException: Trust anchor for certification path not found.)",
    ),
    true,
  );
});

test("other MapLibre messages still show as before", () => {
  assert.equal(isMapNetworkError("Failed to parse style: unexpected token"), false);
  assert.equal(isMapNetworkError("Layer node-dots: missing source"), false);
});

test("the notice shows while offline, and for a minute after the map fails to download", () => {
  const now = 1_000_000;
  const text = "No internet · showing the saved offline map";
  assert.equal(MAP_OFFLINE_SHOW_MS, 60_000);
  assert.equal(mapOfflineText(false, null, now, true), text);
  assert.equal(mapOfflineText(true, now - 30_000, now, true), text);
  assert.equal(mapOfflineText(true, now - 61_000, now, true), null);
  assert.equal(mapOfflineText(true, null, now, true), null);
});

test("the notice only says there's a saved map when there is one", () => {
  assert.equal(mapOfflineText(false, null, 0, false), "No internet · no offline map saved");
  // Not known yet, just after the app starts.
  assert.equal(mapOfflineText(false, null, 0, null), "No internet");
});
