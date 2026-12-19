import { test } from "node:test";
import assert from "node:assert/strict";
import { BROADCAST, type HeardText } from "../src/lib/mesh/textMessage.ts";
import { incomingRow } from "../src/lib/chat/incoming.ts";

const OWN = { id: "!00000001", num: 1 };
const PAIRED = Date.parse("2026-12-19T01:00:00.000Z");
const RX = Date.parse("2026-12-19T02:00:00.000Z") / 1000;
const NOW = Date.parse("2026-12-19T03:00:00.000Z");
const heard = (o: Partial<HeardText> = {}): HeardText => ({
  fromId: "!0000000b",
  packetId: 42,
  to: BROADCAST,
  channel: 0,
  text: "On my way",
  rxTime: RX,
  ...o,
});

test("an Everyone text becomes a channel 0 row", () => {
  assert.deepEqual(incomingRow(heard(), OWN, PAIRED, NOW), {
    packet_id: 42,
    sender_node_id: "!0000000b",
    to_node_id: null,
    channel_index: 0,
    message_type: "chat",
    text: "On my way",
    status: null,
    sent_at: "2026-12-19T02:00:00.000Z",
    received_at: "2026-12-19T02:00:00.000Z",
  });
});

test("a direct message to us becomes a row addressed to us", () => {
  const r = incomingRow(heard({ to: 1 }), OWN, PAIRED, NOW);
  assert.equal(r?.to_node_id, "!00000001");
  assert.equal(r?.channel_index, null);
});

test("a direct message to another node is ignored", () => {
  assert.equal(incomingRow(heard({ to: 0x0c }), OWN, PAIRED, NOW), null);
});

test("our own message echoed back is ignored", () => {
  assert.equal(incomingRow(heard({ fromId: "!00000001" }), OWN, PAIRED, NOW), null);
});

test("a message from before pairing is ignored", () => {
  assert.equal(incomingRow(heard({ rxTime: PAIRED / 1000 - 1 }), OWN, PAIRED, NOW), null);
});

test("SOS messages are left to the SOS code", () => {
  assert.equal(incomingRow(heard({ text: "[SOS] Hiker 2 (!0000000b) needs help. Position unknown" }), OWN, PAIRED, NOW), null);
});

test("a broadcast on another channel is ignored", () => {
  assert.equal(incomingRow(heard({ channel: 1 }), OWN, PAIRED, NOW), null);
});

test("with no receive time the phone's time is used", () => {
  const r = incomingRow(heard({ rxTime: undefined }), OWN, PAIRED, NOW);
  assert.equal(r?.sent_at, "2026-12-19T03:00:00.000Z");
});
