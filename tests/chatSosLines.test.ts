import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSos } from "../src/lib/sos/text.ts";
import type { MessageRow } from "../src/lib/sync/uploader.ts";
import { sosLineText, sosLines, sosNotice, type SosNoticeState } from "../src/lib/chat/sosLines.ts";

let pid = 1;
let minute = 0;
const sos = (text: string, sender = "!0000000b"): MessageRow => ({
  packet_id: pid++,
  sender_node_id: sender,
  to_node_id: null,
  channel_index: 0,
  message_type: "sos",
  text,
  status: null,
  sent_at: new Date(Date.UTC(2026, 11, 19, 2, minute++)).toISOString(),
  received_at: null,
});
const H = "Hiker 2 (!0000000b)";
const SOS = `[SOS] ${H} needs help at 3.00000, 101.70000`;
const RECEIVED = `[RECEIVED] Base got the SOS from ${H}`;
const COMING = `[COMING] Base is coming to ${H}`;
const SAFE = `[SAFE] ${H} is safe`;
const BASE = "!00000001";

test("one episode shows four lines and counts the SOS sends", () => {
  const rows = [sos(SOS), sos(RECEIVED, BASE), sos(SOS), sos(RECEIVED, BASE), sos(SOS), sos(RECEIVED, BASE), sos(COMING, BASE), sos(SAFE)];
  const lines = sosLines(rows);
  assert.deepEqual(
    lines.map((l) => l.kind),
    ["sos", "received", "coming", "safe"],
  );
  assert.equal(lines[0].sends, 3);
  assert.equal(lines[0].nodeId, "!0000000b");
  assert.equal(lines[0].at, rows[0].sent_at);
});

test("an SOS after SAFE starts a new episode", () => {
  const lines = sosLines([sos(SOS), sos(SAFE), sos(SOS)]);
  assert.deepEqual(
    lines.map((l) => l.kind),
    ["sos", "safe", "sos"],
  );
  assert.equal(lines[2].sends, 1);
});

test("a reply with no open episode adds no line", () => {
  assert.deepEqual(sosLines([sos(RECEIVED, BASE), sos(SAFE)]), []);
});

test("a no-response SOS is marked", () => {
  assert.equal(sosLines([sos(`[SOS] ${H} no response. Position unknown`)])[0].noResponse, true);
});

test("sosLineText uses the exact wording", () => {
  const base = { nodeId: "!0000000b", at: "", noResponse: false };
  assert.equal(sosLineText({ ...base, kind: "sos", sends: 3 }, "Hiker 2", "3:41 pm"), "⚠ Hiker 2 sent SOS · 3 sends · 3:41 pm");
  assert.equal(sosLineText({ ...base, kind: "sos", sends: 1 }, "Hiker 2", "3:41 pm"), "⚠ Hiker 2 sent SOS · 3:41 pm");
  assert.equal(
    sosLineText({ ...base, kind: "sos", sends: 1, noResponse: true }, "Hiker 2", "3:41 pm"),
    "⚠ Hiker 2 · no response, SOS sent · 3:41 pm",
  );
  assert.equal(sosLineText({ ...base, kind: "received", sends: 0 }, "Hiker 2", "3:42 pm"), "Base got the SOS from Hiker 2 · 3:42 pm");
  assert.equal(sosLineText({ ...base, kind: "coming", sends: 0 }, "Hiker 2", "3:43 pm"), "Base is coming to Hiker 2 · 3:43 pm");
  assert.equal(sosLineText({ ...base, kind: "safe", sends: 0 }, "Hiker 2", "3:50 pm"), "Hiker 2 is safe · 3:50 pm");
});

test("sosNotice: start once, nothing on repeats, then safe", () => {
  let s: SosNoticeState = {};
  let r = sosNotice(s, parseSos(SOS)!, 1000, "!00000001");
  assert.equal(r.notify, "start");
  s = r.state;
  r = sosNotice(s, parseSos(SOS)!, 31_000, "!00000001");
  assert.equal(r.notify, null);
  s = r.state;
  r = sosNotice(s, parseSos(SAFE)!, 60_000, "!00000001");
  assert.equal(r.notify, "safe");
  s = r.state;
  r = sosNotice(s, parseSos(SOS)!, 31_000, "!00000001");
  assert.equal(r.notify, null, "a replayed older SOS after SAFE");
});

test("sosNotice ignores our own SOS and base replies", () => {
  assert.equal(sosNotice({}, parseSos(SOS)!, 1000, "!0000000b").notify, null);
  assert.equal(sosNotice({}, parseSos(RECEIVED)!, 1000, "!00000001").notify, null);
  assert.equal(sosNotice({}, parseSos(COMING)!, 1000, "!00000001").notify, null);
});

test("sosLineText speaks to the hiker about their own SOS", () => {
  const base = { nodeId: "!0000000b", at: "", noResponse: false };
  assert.equal(sosLineText({ ...base, kind: "sos", sends: 2 }, "You", "3:41 pm", true), "⚠ You sent SOS · 2 sends · 3:41 pm");
  assert.equal(
    sosLineText({ ...base, kind: "sos", sends: 1, noResponse: true }, "You", "3:41 pm", true),
    "⚠ No response, SOS sent for you · 3:41 pm",
  );
  assert.equal(sosLineText({ ...base, kind: "received", sends: 0 }, "You", "3:42 pm", true), "Base got your SOS · 3:42 pm");
  assert.equal(sosLineText({ ...base, kind: "coming", sends: 0 }, "You", "3:43 pm", true), "Base is coming to you · 3:43 pm");
  assert.equal(sosLineText({ ...base, kind: "safe", sends: 0 }, "You", "3:50 pm", true), "You are safe · 3:50 pm");
});
