import { test } from "node:test";
import assert from "node:assert/strict";
import { connectionBarText } from "../src/lib/barText.ts";

test("the device bar shows the connection state, as before", () => {
  // The Connect page shows these steps itself (user, 2026-12-28).
  assert.equal(connectionBarText("connecting", undefined, false), null);
  assert.equal(connectionBarText("connecting", undefined, true), null);
  assert.equal(connectionBarText("syncing", undefined, false), null);
  assert.equal(connectionBarText("syncing", undefined, true), null);
  assert.deepEqual(connectionBarText("reconnecting", undefined, false), { text: "Reconnecting…", tone: "warn" });
  assert.deepEqual(connectionBarText("error", "Device not found", false), { text: "Device not found", tone: "danger" });
  assert.deepEqual(connectionBarText("error", undefined, false), { text: "Device error", tone: "danger" });
  assert.equal(connectionBarText("ready", undefined, false), null);
  assert.equal(connectionBarText("idle", undefined, false), null);
});

test("on the base it also says alerts are paused", () => {
  assert.deepEqual(connectionBarText("reconnecting", undefined, true), { text: "Reconnecting… · alerts paused", tone: "warn" });
  assert.deepEqual(connectionBarText("error", "Device not found", true), {
    text: "Device not found · alerts paused",
    tone: "danger",
  });
  assert.deepEqual(connectionBarText("idle", undefined, true), {
    text: "Not connected to your device · alerts paused",
    tone: "warn",
  });
  assert.equal(connectionBarText("ready", undefined, true), null);
});
