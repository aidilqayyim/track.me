import assert from "node:assert/strict";
import { test } from "node:test";
import { create } from "@bufbuild/protobuf";
import { Config } from "@meshtastic/protobufs";
import { needsRole, presetText, signalLevel } from "../src/lib/mesh/connectView.ts";

const lora = (modemPreset: number, usePreset = true) =>
  create(Config.Config_LoRaConfigSchema, { usePreset, modemPreset });

test("signal bars: 3 strong, 2 fair, 1 weak, 0 unknown", () => {
  assert.equal(signalLevel(-50), 3);
  assert.equal(signalLevel(-65), 2);
  assert.equal(signalLevel(-84), 2);
  assert.equal(signalLevel(-85), 1);
  assert.equal(signalLevel(-110), 1);
  assert.equal(signalLevel(null), 0);
  // Android's "no reading".
  assert.equal(signalLevel(127), 0);
});

test("the radio preset in words", () => {
  const P = Config.Config_LoRaConfig_ModemPreset;
  assert.equal(presetText(lora(P.LONG_FAST)), "Long Range - Fast");
  assert.equal(presetText(lora(P.MEDIUM_SLOW)), "Medium Range - Slow");
  assert.equal(presetText(lora(P.VERY_LONG_SLOW)), "Very Long Range - Slow");
  assert.equal(presetText(lora(P.LONG_FAST, false)), "Custom");
  assert.equal(presetText(undefined), undefined);
});

test("a role is asked for a connected device that isn't saved", () => {
  assert.equal(needsRole("ready", "!0000f074", null), true);
  assert.equal(needsRole("ready", "!0000f074", { nodeId: "!0000a0ac" }), true);
});

test("a saved device is never asked again when it reconnects", () => {
  assert.equal(needsRole("ready", "!0000f074", { nodeId: "!0000f074" }), false);
});

test("no role is asked before the device has finished connecting", () => {
  for (const s of ["idle", "connecting", "syncing", "reconnecting", "error"]) {
    assert.equal(needsRole(s, "!0000f074", null), false);
  }
  assert.equal(needsRole("ready", undefined, null), false);
});
