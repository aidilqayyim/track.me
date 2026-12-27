import { test } from "node:test";
import assert from "node:assert/strict";
import { BROADCAST } from "../src/lib/mesh/textMessage.ts";
import { QUICK_REPLIES, checkText, isStale, newPacketId, statusFromAck, wrapLength } from "../src/lib/chat/rules.ts";

test("checkText: a short text can be sent with no counter", () => {
  assert.deepEqual(checkText("hi"), { bytes: 2, canSend: true, showCounter: false });
});

test("checkText: a blank text can't be sent", () => {
  assert.equal(checkText("   ").canSend, false);
  assert.equal(checkText("   ").hint, undefined);
});

test("checkText: the counter shows from 180 bytes and the cap is 200", () => {
  const at180 = checkText("a".repeat(180));
  assert.equal(at180.showCounter, true);
  assert.equal(at180.canSend, true);
  assert.equal(checkText("a".repeat(179)).showCounter, false);
  assert.equal(checkText("a".repeat(200)).canSend, true);
  assert.equal(checkText("a".repeat(201)).canSend, false);
});

test("50 emoji fit, 51 don't", () => {
  const fifty = checkText("😀".repeat(50));
  assert.equal(fifty.bytes, 200);
  assert.equal(fifty.canSend, true);
  assert.equal(checkText("😀".repeat(51)).canSend, false);
});

test("checkText: a text starting with an SOS tag is refused with a hint", () => {
  const r = checkText("[SOS] help (!0000000a)");
  assert.equal(r.canSend, false);
  assert.equal(r.hint, "Can't start with [SOS]");
  assert.equal(checkText("[SAFE] fine").hint, "Can't start with [SAFE]");
  assert.equal(checkText("[RECEIVED] x").canSend, false);
  assert.equal(checkText("[COMING] x").canSend, false);
});

test("checkText: lowercase or mid-text tags are fine", () => {
  assert.equal(checkText("[sos] lowercase").canSend, true);
  assert.equal(checkText("not [SOS] at start").canSend, true);
});

const T0 = Date.parse("2026-12-19T03:00:00.000Z");

test("isStale: 9 min 59 s is still fresh", () => {
  assert.equal(isStale(new Date(T0).toISOString(), T0 + 599_000), false);
});

test("exactly 10 minutes is stale", () => {
  assert.equal(isStale(new Date(T0).toISOString(), T0 + 600_000), true);
});

test("statusFromAck: a direct message is delivered when the destination acks", () => {
  assert.equal(statusFromAck("sent", 0x0a, { from: 0x0a, errorReason: 0 }), "delivered");
});

test("statusFromAck: an implicit ack (from our own node) on a direct message changes nothing", () => {
  assert.equal(statusFromAck("sent", 0x0a, { from: 0x01, errorReason: 0 }), null);
});

test("statusFromAck: a broadcast is delivered on any ack", () => {
  assert.equal(statusFromAck("sent", BROADCAST, { from: 0x01, errorReason: 0 }), "delivered");
});

test("statusFromAck: an error fails the message", () => {
  assert.equal(statusFromAck("sent", 0x0a, { from: 0x01, errorReason: 5 }), "failed");
  assert.equal(statusFromAck("pending", BROADCAST, { from: 0x01, errorReason: 8 }), "failed");
});

test("statusFromAck: delivered never changes", () => {
  assert.equal(statusFromAck("delivered", 0x0a, { from: 0x01, errorReason: 5 }), null);
  assert.equal(statusFromAck("delivered", 0x0a, { from: 0x0a, errorReason: 0 }), null);
});

test("quick replies match the spec", () => {
  assert.deepEqual(QUICK_REPLIES.hiker, [
    "OK, all good",
    "On my way",
    "Wait for me",
    "Taking a break",
    "Reached the checkpoint",
    "Need water",
    "Lost the trail",
  ]);
  assert.deepEqual(QUICK_REPLIES.base, [
    "All OK?",
    "Where are you?",
    "Come back to base",
    "Stay where you are",
    "Help is coming",
    "Weather turning, head back",
  ]);
});

test("newPacketId stays in 1..0xfffffffe", () => {
  for (let i = 0; i < 1000; i++) {
    const id = newPacketId();
    assert.ok(Number.isInteger(id) && id >= 1 && id <= 0xfffffffe);
  }
});

test("wrapLength: one line keeps the button beside the text", () => {
  assert.equal(wrapLength(null, "hello", 1), null);
});

test("wrapLength: a second line gives the button its own row", () => {
  assert.equal(wrapLength(null, "a".repeat(30), 2), 30);
  assert.equal(wrapLength(null, "a\nb", 1), 3);
});

test("wrapLength: stays when the text fits one line only because it got wider", () => {
  assert.equal(wrapLength(30, "a".repeat(30), 1), 30);
  assert.equal(wrapLength(30, "a".repeat(33), 1), 30);
});

test("wrapLength: goes back once the text is shorter than where it wrapped", () => {
  assert.equal(wrapLength(30, "a".repeat(29), 1), null);
  assert.equal(wrapLength(30, "a\nb", 2), 30);
});

test("wrapLength: goes back after quick deleting, when the line count arrives late", () => {
  const late = wrapLength(30, "a".repeat(23), 2);
  assert.equal(wrapLength(late, "a".repeat(23), 1), null);
});

test("wrapLength: goes back when the box is emptied, whatever the last line count was", () => {
  assert.equal(wrapLength(30, "", 3), null);
});
