import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TABS } from "../src/lib/nav/tabs.ts";

// The navigator slides by the order of its screens, so that order has to match the bar.
test("the pages are declared in the same order as the tabs in the bar", () => {
  const layout = readFileSync(new URL("../src/app/_layout.tsx", import.meta.url), "utf8");
  const pages = [...layout.matchAll(/<Tabs\.Screen name="(\w+)"/g)].map((m) => (m[1] === "index" ? "/" : `/${m[1]}`));
  assert.deepEqual(
    pages,
    TABS.map((t) => t.path),
  );
});
