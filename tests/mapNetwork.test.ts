import { test } from "node:test";
import assert from "node:assert/strict";
import { MAP_OFFLINE_SHOW_MS, isMapNetworkError, mapOfflineText } from "../src/lib/mapNetwork.ts";

test("download failures from Mapbox count as the map being offline", () => {
  const host = 'Unable to resolve host "api.mapbox.com": No address associated with hostname';
  for (const m of [
    `Failed to load style 'mapbox://styles/mapbox/outdoors-v12': ${host}`,
    `Failed to load source composite: ${host}`,
    `Failed to load tile 14/12821/8055=>14 for source composite: ${host}`,
    `Failed to load glyph range 0-255 for font stack DIN Pro Medium,Arial Unicode MS Regular: ${host}`,
    "Failed to load tile: java.security.cert.CertPathValidatorException: Trust anchor for certification path not found.",
  ]) {
    assert.equal(isMapNetworkError(m), true, m);
    assert.equal(isMapNetworkError(`Map load failed: ${m}`), true, m);
  }
});

test("a server that answers isn't the map being offline, so a wrong token still shows as an error", () => {
  assert.equal(isMapNetworkError("Map load failed: Failed to load style 'x': HTTP status code 401. Not Authorized"), false);
  assert.equal(isMapNetworkError("Map load failed: Failed to load tile: HTTP status code 403"), false);
});

test("other Mapbox messages still show as before", () => {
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
