import { test } from "node:test";
import assert from "node:assert/strict";
import { SERVICE_TITLE, serviceText } from "../src/lib/backgroundText.ts";

test("the notification title says the app is running", () => {
  assert.equal(SERVICE_TITLE, "Track.Me is running");
});

test("serviceText names the device when connected", () => {
  assert.equal(serviceText("ready", "Heltec a0ac"), "Connected to Heltec a0ac");
  assert.equal(serviceText("ready"), "Connected to your device");
});

test("serviceText shows connecting and reconnecting", () => {
  assert.equal(serviceText("connecting", "Heltec a0ac"), "Connecting to Heltec a0ac…");
  assert.equal(serviceText("syncing", "Heltec a0ac"), "Connecting to Heltec a0ac…");
  assert.equal(serviceText("reconnecting", "Heltec a0ac"), "Reconnecting to Heltec a0ac…");
  assert.equal(serviceText("reconnecting"), "Reconnecting to your device…");
});

test("serviceText asks to open the app when not connected", () => {
  assert.equal(serviceText("error", "Heltec a0ac"), "Not connected. Tap to open Track.Me.");
  assert.equal(serviceText("idle"), "Not connected. Tap to open Track.Me.");
});

test("serviceText ignores a blank device name", () => {
  assert.equal(serviceText("ready", "  "), "Connected to your device");
});
