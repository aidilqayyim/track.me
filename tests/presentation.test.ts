import { test } from "node:test";
import assert from "node:assert/strict";
import { RING_GAP_MS, boxNotice, presentationFor, shouldRing } from "../src/lib/alerts/presentation.ts";

test("on screen, the notification is only listed: the in-app box and siren take over", () => {
  assert.deepEqual(presentationFor("active"), {
    shouldShowBanner: false,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  });
});

test("locked or in the background, the notification pops up and rings", () => {
  for (const state of ["background", "inactive", "unknown"]) {
    assert.deepEqual(presentationFor(state), {
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    });
  }
});

test("a box opened with the app on screen gets no notification: the box and siren are enough", () => {
  assert.equal(boxNotice("open", true, true, true), null);
});

test("a box opened while locked or in the background rings by notification", () => {
  assert.equal(boxNotice("open", false, false, true), "show");
});

test("locking the phone or leaving the app with a box open rings by notification", () => {
  assert.equal(boxNotice("change", true, false, true), "show");
});

test("coming back on screen with a box open clears the notification before the siren starts", () => {
  assert.equal(boxNotice("change", false, true, true), "clear");
});

test("no box open, or no change between on and off screen: nothing", () => {
  assert.equal(boxNotice("change", true, false, false), null);
  assert.equal(boxNotice("change", false, true, false), null);
  assert.equal(boxNotice("change", false, false, true), null);
  assert.equal(boxNotice("change", true, true, true), null);
});

test("only one alarm rings at a time: notifications posted within 5 s of an alarm go quietly", () => {
  const T = 1_000_000;
  assert.equal(RING_GAP_MS, 5000);
  assert.equal(shouldRing(null, T), true);
  assert.equal(shouldRing(T, T), false);
  assert.equal(shouldRing(T, T + 4999), false);
  assert.equal(shouldRing(T, T + 5000), true);
});
