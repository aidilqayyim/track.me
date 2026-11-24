import { test } from "node:test";
import assert from "node:assert/strict";
import { backoffDelayMs } from "../src/lib/backoff.ts";

test("backoffDelayMs doubles from 2 s and caps at 30 s", () => {
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5, 6].map(backoffDelayMs),
    [2000, 4000, 8000, 16000, 30000, 30000, 30000],
  );
});
