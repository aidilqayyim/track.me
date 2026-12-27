import { test } from "node:test";
import assert from "node:assert/strict";
import { TABS, activeTab, barVisible, lineMove, pageMove, pageRanges } from "../src/lib/nav/tabs.ts";

test("the usual order: Messages, Nodes, Map, Connect, Settings", () => {
  assert.deepEqual(
    TABS.map((t) => t.label),
    ["Messages", "Nodes", "Map", "Connect", "Settings"],
  );
  assert.deepEqual(
    TABS.map((t) => t.path),
    ["/messages", "/nodes", "/", "/pairing", "/settings"],
  );
});

test("each page marks its own tab, and an open chat belongs to Messages", () => {
  for (const t of TABS) assert.equal(activeTab(t.path), t.path);
  assert.equal(activeTab("/messages/everyone"), "/messages");
  assert.equal(activeTab("/messages/!0000000b"), "/messages");
});

test("an unknown page falls back to the map", () => {
  assert.equal(activeTab("/somewhere"), "/");
});

test("the bar shows on every page, but not in an open chat or while typing", () => {
  for (const t of TABS) {
    assert.equal(barVisible(t.path, false), true);
    assert.equal(barVisible(t.path, true), false);
  }
  assert.equal(barVisible("/messages/everyone", false), false);
});

test("the line fades in from the map, fades out to the map, and slides between the other tabs", () => {
  const others = TABS.map((t) => t.path).filter((p) => p !== "/");
  for (const p of others) {
    assert.equal(lineMove("/", p), "fade-in", `map to ${p}`);
    assert.equal(lineMove(p, "/"), "fade-out", `${p} to map`);
    for (const q of others) assert.equal(lineMove(p, q), p === q ? "none" : "slide", `${p} to ${q}`);
  }
  assert.equal(lineMove("/", "/"), "none");
});

test("pages fade to and from the map, and slide between the other tabs", () => {
  const others = ["messages", "nodes", "pairing", "settings"];
  for (const p of others) {
    assert.equal(pageMove("index", p), "fade", `map to ${p}`);
    assert.equal(pageMove(p, "index"), "fade", `${p} to map`);
    for (const q of others) if (p !== q) assert.equal(pageMove(p, q), "slide", `${p} to ${q}`);
  }
});

test("a fading page stays in place: only the open one is visible", () => {
  assert.deepEqual(pageRanges("fade", 360), { opacity: [0, 1, 0], x: [0, 0, 0] });
});

test("a sliding page stays fully visible and waits one screen to its side", () => {
  assert.deepEqual(pageRanges("slide", 360), { opacity: [1, 1, 1], x: [-360, 0, 360] });
});

test("a page inside Settings counts as Settings, and keeps the bar", () => {
  assert.equal(activeTab("/settings/about"), "/settings");
  assert.equal(activeTab("/settings/help/map"), "/settings");
  assert.equal(barVisible("/settings/help/map", false), true);
});
