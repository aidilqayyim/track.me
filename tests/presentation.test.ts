import { test } from "node:test";
import assert from "node:assert/strict";
import { presentationFor } from "../src/lib/alerts/presentation.ts";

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
