import { test } from "node:test";
import assert from "node:assert/strict";
import { rewriteStyleUrls } from "../src/lib/mapStyle.ts";

const BASE = "file:///data/user/0/com.trackme.app/files/maps/upm/";

const style = {
  version: 8,
  glyphs: "fonts/{fontstack}/{range}.pbf",
  sprite: "sprites/light",
  sources: {
    protomaps: { type: "vector", url: "pmtiles://upm.pmtiles", attribution: "© OpenStreetMap" },
    online: { type: "vector", url: "https://example.com/tiles.json" },
  },
  layers: [{ id: "bg", type: "background" }],
};

test("rewriteStyleUrls points pmtiles, glyphs and sprite at the local folder", () => {
  const out = rewriteStyleUrls(style, BASE) as typeof style;
  assert.equal(out.sources.protomaps.url, "pmtiles://" + BASE + "upm.pmtiles");
  assert.equal(out.glyphs, BASE + "fonts/{fontstack}/{range}.pbf");
  assert.equal(out.sprite, BASE + "sprites/light");
});

test("rewriteStyleUrls leaves absolute URLs and other fields alone", () => {
  const out = rewriteStyleUrls(style, BASE) as typeof style;
  assert.equal(out.sources.online.url, "https://example.com/tiles.json");
  assert.equal(out.sources.protomaps.attribution, "© OpenStreetMap");
  assert.deepEqual(out.layers, style.layers);
  assert.equal(style.glyphs, "fonts/{fontstack}/{range}.pbf", "input not mutated");
});
