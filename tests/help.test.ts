import assert from "node:assert/strict";
import test from "node:test";
import { HELP_TOPICS, findTopics, matches } from "../src/lib/help.ts";

const ids = (search: string) => findTopics(search).map((t) => t.id);

test("search words match in any order, whatever the case and spaces", () => {
  assert.equal(matches("", ["Sync"]), true);
  assert.equal(matches("  OFFLINE ", ["Offline map"]), true);
  assert.equal(matches("map offline", ["Offline map"]), true);
  assert.equal(matches("map radio", ["Offline map"]), false);
});

test("an empty search lists every help topic", () => {
  assert.equal(findTopics(" ").length, HELP_TOPICS.length);
});

test("help is found by a word in its title or in its text", () => {
  assert.ok(ids("offline map").includes("offline-map"));
  // Only in the text: the button that ends an SOS.
  assert.ok(ids("i'm safe").includes("emergency"));
  assert.deepEqual(ids("zebra"), []);
});

test("every topic has its own id and something to read", () => {
  assert.equal(new Set(HELP_TOPICS.map((t) => t.id)).size, HELP_TOPICS.length);
  for (const t of HELP_TOPICS) {
    assert.ok(t.sections.length > 0, t.id);
    for (const s of t.sections) assert.ok((s.steps ?? s.text ?? []).length > 0, t.id);
  }
});

test("a warning has its own colour and is still found by the search", () => {
  const warnings = HELP_TOPICS.flatMap((t) =>
    t.sections.flatMap((s) => (s.text ?? []).filter((p) => typeof p !== "string" && p.tone === "warn").map((p) => ({ id: t.id, p }))),
  );
  assert.ok(warnings.some((w) => w.id === "background"));
  assert.ok(ids("don't swipe").includes("background"));
});
