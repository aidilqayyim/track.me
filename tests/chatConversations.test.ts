import { test } from "node:test";
import assert from "node:assert/strict";
import type { MessageRow } from "../src/lib/sync/uploader.ts";
import { buildConversations, convKeyOf, dayLabel } from "../src/lib/chat/conversations.ts";

const OWN = "!00000001";
let pid = 1;
const row = (o: Partial<MessageRow>): MessageRow => ({
  packet_id: pid++,
  sender_node_id: "!0000000b",
  to_node_id: null,
  channel_index: 0,
  message_type: "chat",
  text: "hi",
  status: null,
  sent_at: "2026-12-19T02:00:00.000Z",
  received_at: null,
  ...o,
});

test("with no messages there is only Everyone", () => {
  assert.deepEqual(buildConversations([], OWN, {}), [{ key: "everyone", last: null, unread: 0 }]);
});

test("convKeyOf: channel and SOS rows go to Everyone, direct ones to the other person", () => {
  assert.equal(convKeyOf(row({}), OWN), "everyone");
  assert.equal(convKeyOf(row({ message_type: "sos" }), OWN), "everyone");
  assert.equal(convKeyOf(row({ to_node_id: OWN, channel_index: null }), OWN), "!0000000b");
  assert.equal(convKeyOf(row({ sender_node_id: OWN, to_node_id: "!0000000c", channel_index: null }), OWN), "!0000000c");
});

test("a message from B and a reply to B are one conversation, newest first", () => {
  const rows = [
    row({ to_node_id: OWN, channel_index: null, sent_at: "2026-12-19T02:00:00.000Z" }),
    row({ sender_node_id: "!0000000c", to_node_id: OWN, channel_index: null, sent_at: "2026-12-19T02:05:00.000Z" }),
    row({ sender_node_id: OWN, to_node_id: "!0000000b", channel_index: null, sent_at: "2026-12-19T02:10:00.000Z", status: "sent" }),
  ];
  const c = buildConversations(rows, OWN, {});
  assert.deepEqual(
    c.map((x) => x.key),
    ["!0000000b", "!0000000c", "everyone"],
  );
  assert.equal(c[0].last?.sender_node_id, OWN);
});

test("Everyone moves to the top when its message is the newest", () => {
  const rows = [
    row({ to_node_id: OWN, channel_index: null, sent_at: "2026-12-19T02:00:00.000Z" }),
    row({ sent_at: "2026-12-19T02:05:00.000Z" }),
  ];
  assert.deepEqual(buildConversations(rows, OWN, {}).map((x) => x.key), ["everyone", "!0000000b"]);
});

test("Everyone sits below a person with a newer message", () => {
  const rows = [
    row({ sent_at: "2026-12-19T02:00:00.000Z" }),
    row({ to_node_id: OWN, channel_index: null, sent_at: "2026-12-19T02:05:00.000Z" }),
  ];
  assert.deepEqual(buildConversations(rows, OWN, {}).map((x) => x.key), ["!0000000b", "everyone"]);
});

test("unread counts only incoming rows after the last read time", () => {
  const rows = [
    row({ sent_at: "2026-12-19T02:00:00.000Z" }),
    row({ sent_at: "2026-12-19T02:10:00.000Z" }),
    row({ sender_node_id: OWN, sent_at: "2026-12-19T02:20:00.000Z", status: "sent" }),
  ];
  assert.equal(buildConversations(rows, OWN, { everyone: "2026-12-19T02:05:00.000Z" })[0].unread, 1);
  assert.equal(buildConversations(rows, OWN, {})[0].unread, 2);
});

test("an incoming SOS row raises Everyone's unread", () => {
  assert.equal(buildConversations([row({ message_type: "sos", text: "[SOS] x (!0000000b)" })], OWN, {})[0].unread, 1);
});

test("rows touching a deleted_ node are skipped", () => {
  const c = buildConversations([row({ sender_node_id: "deleted_!0000000c", to_node_id: OWN, channel_index: null })], OWN, {});
  assert.equal(c.length, 1);
});

test("dayLabel: Today, Yesterday, then day and month", () => {
  const now = new Date(2026, 11, 19, 15, 0).getTime();
  assert.equal(dayLabel(new Date(2026, 11, 19, 0, 5).toISOString(), now), "Today");
  assert.equal(dayLabel(new Date(2026, 11, 18, 23, 55).toISOString(), now), "Yesterday");
  assert.equal(dayLabel(new Date(2026, 11, 3, 12, 0).toISOString(), now), "3 Dec");
});
