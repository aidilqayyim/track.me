import { test } from "node:test";
import assert from "node:assert/strict";
import { idsToClearOnShow, presentationFor } from "../src/lib/alerts/presentation.ts";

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

test("coming on screen with boxes open clears their notifications, so only the in-app siren plays", () => {
  assert.deepEqual(idsToClearOnShow(false, true, ["!a35af074", "!0000000b"]), ["!a35af074", "!0000000b"]);
});

test("nothing is cleared while staying on screen, going to the background, or with no box open", () => {
  assert.deepEqual(idsToClearOnShow(true, true, ["!a35af074"]), []);
  assert.deepEqual(idsToClearOnShow(true, false, ["!a35af074"]), []);
  assert.deepEqual(idsToClearOnShow(false, true, []), []);
});
