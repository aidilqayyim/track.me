import { test } from "node:test";
import assert from "node:assert/strict";
import { createSerial } from "../src/lib/sync/serial.ts";

const tick = () => new Promise((r) => setTimeout(r, 5));

test("writes never overlap and run in order", async () => {
  const serial = createSerial();
  const events: string[] = [];
  const task = (name: string) => async () => {
    events.push(`start ${name}`);
    await tick();
    events.push(`end ${name}`);
    return name;
  };
  const results = await Promise.all([serial(task("a")), serial(task("b")), serial(task("c"))]);
  assert.deepEqual(results, ["a", "b", "c"]);
  assert.deepEqual(events, ["start a", "end a", "start b", "end b", "start c", "end c"]);
});

test("a failed write rejects its caller but does not block the next", async () => {
  const serial = createSerial();
  const failed = serial(async () => {
    throw new Error("busy");
  });
  const next = serial(async () => "ok");
  await assert.rejects(failed, /busy/);
  assert.equal(await next, "ok");
});
