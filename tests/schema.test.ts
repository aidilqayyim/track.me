import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  INSERT_ALERT,
  INSERT_LOG,
  CHAT_ROWS_SINCE,
  GET_OWN_MESSAGE,
  HIDE_MESSAGE,
  INSERT_MESSAGE,
  INSERT_OWN_MESSAGE,
  INSERT_POSITION,
  MARK_HANDED,
  MARK_MESSAGE_DONE,
  MARK_STATUS_DONE,
  OWN_WAITING,
  PENDING_STATUS_UPDATES,
  REQUEUE_UNSENT,
  SET_ACK_STATUS,
  SET_OWN_STATUS,
  PENDING_MESSAGES,
  messageParams,
  MARK_ALERT_DONE,
  MIGRATIONS,
  PENDING_RESOLVES,
  RESOLVE_ALERT,
  SELECT_LOG_SINCE,
  WRITE_NODE,
  nodeParams,
  positionParams,
} from "../src/lib/sync/schema.ts";
import type { NodePatch, PositionRow } from "../src/lib/sync/rows.ts";

function fresh() {
  const db = new DatabaseSync(":memory:");
  for (const m of MIGRATIONS) db.exec(m);
  return db;
}
const write = (db: DatabaseSync, p: NodePatch) =>
  Number(db.prepare(WRITE_NODE).run(...nodeParams(p)).changes);
const row = (db: DatabaseSync) =>
  db.prepare("SELECT * FROM nodes WHERE node_id = '!0000000a'").get() as Record<string, unknown>;

const T1 = "2026-11-25T01:00:00.000Z";
const T2 = "2026-11-25T02:00:00.000Z";
const base: NodePatch = { nodeId: "!0000000a", nodeNum: 10 };

test("a new node is stored pending", () => {
  const db = fresh();
  assert.equal(write(db, { ...base, longName: "Ali", lastHeardAt: T1 }), 1);
  const r = row(db);
  assert.equal(r.long_name, "Ali");
  assert.equal(r.last_heard_at, T1);
  assert.equal(r.sync, "pending");
  assert.equal(r.changed, 1);
});

test("an unchanged repeat does nothing", () => {
  const db = fresh();
  write(db, { ...base, longName: "Ali", lastHeardAt: T1 });
  db.exec("UPDATE nodes SET sync = 'done'");
  assert.equal(write(db, { ...base, longName: "Ali", lastHeardAt: T1 }), 0);
  assert.equal(write(db, base), 0);
  assert.equal(row(db).sync, "done");
  assert.equal(row(db).changed, 1);
});

test("missing values keep the stored ones", () => {
  const db = fresh();
  write(db, { ...base, longName: "Ali", shortName: "ALI", role: "hiker", hwModel: "HELTEC_V4", batteryLevel: 80 });
  write(db, { ...base, batteryLevel: 70 });
  const r = row(db);
  assert.equal(r.long_name, "Ali");
  assert.equal(r.short_name, "ALI");
  assert.equal(r.role, "hiker");
  assert.equal(r.hw_model, "HELTEC_V4");
  assert.equal(r.battery_level, 70);
});

test("last_heard_at only moves forward", () => {
  const db = fresh();
  write(db, { ...base, lastHeardAt: T2 });
  db.exec("UPDATE nodes SET sync = 'done'");
  assert.equal(write(db, { ...base, lastHeardAt: T1 }), 0);
  assert.equal(row(db).last_heard_at, T2);
  assert.equal(row(db).sync, "done");
});

test("a real change marks the node pending and bumps changed", () => {
  const db = fresh();
  write(db, { ...base, lastHeardAt: T1 });
  db.exec("UPDATE nodes SET sync = 'done'");
  assert.equal(write(db, { ...base, lastHeardAt: T2 }), 1);
  assert.equal(row(db).last_heard_at, T2);
  assert.equal(row(db).sync, "pending");
  assert.equal(row(db).changed, 2);
});

test("a position heard twice is stored once", () => {
  const db = fresh();
  const p: PositionRow = {
    node_id: "!0000000a",
    packet_id: 7,
    latitude: 3,
    longitude: 101.7,
    altitude_m: null,
    ground_speed: null,
    satellites: 9,
    recorded_at: T1,
    received_at: T1,
    hop_count: 0,
    snr: null,
    rssi: null,
  };
  const ins = db.prepare(INSERT_POSITION);
  assert.equal(Number(ins.run(...positionParams(p)).changes), 1);
  assert.equal(Number(ins.run(...positionParams({ ...p, received_at: T2 })).changes), 0);
  assert.equal(Number(ins.run(...positionParams({ ...p, recorded_at: T2 })).changes), 1);
  const r = db.prepare("SELECT sync, satellites FROM positions WHERE recorded_at = ?").get(T1) as Record<
    string,
    unknown
  >;
  assert.equal(r.sync, "pending");
  assert.equal(r.satellites, 9);
});

// Phase 5b-2: alerts and the Log.
const R1 = "2026-12-17T08:10:30.000Z";
const R2 = "2026-12-17T08:12:00.000Z";
const alertRow = (db: DatabaseSync) =>
  db.prepare("SELECT * FROM alerts WHERE node_id = '!0000000a'").get() as Record<string, unknown>;
const raise = (db: DatabaseSync) =>
  Number(db.prepare(INSERT_ALERT).run("!0000000a", R1, 10, "!00000001").changes);
const resolve = (db: DatabaseSync, at: string) =>
  Number(db.prepare(RESOLVE_ALERT).run(at, "!0000000a", R1).changes);
const markDone = (db: DatabaseSync, sentResolvedAt: string | null) =>
  db.prepare(MARK_ALERT_DONE).run(sentResolvedAt, "!0000000a", R1);

test("an alert raised twice is stored once, pending upload", () => {
  const db = fresh();
  assert.equal(raise(db), 1);
  assert.equal(raise(db), 0);
  const r = alertRow(db);
  assert.equal(r.sync, "pending");
  assert.equal(r.resolve_sync, "none");
  assert.equal(r.resolved_at, null);
});

test("an alert resolves once", () => {
  const db = fresh();
  raise(db);
  assert.equal(resolve(db, R2), 1);
  assert.equal(resolve(db, "2026-12-17T09:00:00.000Z"), 0);
  assert.equal(alertRow(db).resolved_at, R2);
});

test("uploaded already resolved: no separate resolve update", () => {
  const db = fresh();
  raise(db);
  resolve(db, R2);
  markDone(db, R2);
  assert.equal(alertRow(db).sync, "done");
  assert.equal(alertRow(db).resolve_sync, "done");
  assert.equal(db.prepare(PENDING_RESOLVES).all().length, 0);
});

test("resolved after upload: needs the separate resolve update", () => {
  const db = fresh();
  raise(db);
  markDone(db, null);
  assert.equal(db.prepare(PENDING_RESOLVES).all().length, 0);
  resolve(db, R2);
  const pending = db.prepare(PENDING_RESOLVES).all() as Record<string, unknown>[];
  assert.equal(pending.length, 1);
  assert.equal(pending[0].resolved_at, R2);
});

test("resolved while its open upload was in flight: still needs the resolve update", () => {
  const db = fresh();
  raise(db);
  resolve(db, R2); // resolved after the uploader read the open row
  markDone(db, null);
  assert.equal(alertRow(db).resolve_sync, "pending");
  assert.equal(db.prepare(PENDING_RESOLVES).all().length, 1);
});

test("the Log lists entries since a time, newest first", () => {
  const db = fresh();
  const add = db.prepare(INSERT_LOG);
  add.run("2026-12-17T07:00:00.000Z", "silent", "!0000000a", 1, 10);
  add.run(R1, "raised", "!0000000a", 10, 10);
  add.run(R2, "heard", "!0000000a", 12, 10);
  const rows = db.prepare(SELECT_LOG_SINCE).all("2026-12-17T08:00:00.000Z") as Record<string, unknown>[];
  assert.deepEqual(rows.map((r) => r.kind), ["heard", "raised"]);
  assert.deepEqual(Object.keys(rows[0]).sort(), ["at", "id", "kind", "minutes", "nodeId", "threshold"]);
});

const MSG = {
  packet_id: 4242,
  sender_node_id: "!a35af074",
  to_node_id: null,
  channel_index: 0,
  message_type: "sos" as const,
  text: "[SOS] Hiker A (!a35af074) needs help. Position unknown",
  status: "sent" as const,
  sent_at: T1,
  received_at: null,
};

test("a message heard twice is stored once, pending upload", () => {
  const db = fresh();
  assert.equal(Number(db.prepare(INSERT_MESSAGE).run(...messageParams(MSG)).changes), 1);
  assert.equal(Number(db.prepare(INSERT_MESSAGE).run(...messageParams(MSG)).changes), 0);
  const rows = db.prepare(PENDING_MESSAGES).all(10) as Record<string, unknown>[];
  assert.equal(rows.length, 1);
  assert.deepEqual({ ...rows[0] }, { ...MSG });
});

test("the same packet ID from another sender is a different message", () => {
  const db = fresh();
  db.prepare(INSERT_MESSAGE).run(...messageParams(MSG));
  assert.equal(Number(db.prepare(INSERT_MESSAGE).run(...messageParams({ ...MSG, sender_node_id: "!f66fa0ac" })).changes), 1);
});

// Phase 6: chat rows on the phone.
const OWN_ID = "!00000001";
const CHAT = {
  packet_id: 777,
  sender_node_id: OWN_ID,
  to_node_id: "!0000000b",
  channel_index: null,
  message_type: "chat" as const,
  text: "On my way",
  status: "pending" as const,
  sent_at: T1,
  received_at: null,
};
const key = [OWN_ID, 777] as const;
const pendingUploads = (db: DatabaseSync) => db.prepare(PENDING_MESSAGES).all(10) as Record<string, unknown>[];
const statusUpdates = (db: DatabaseSync) => db.prepare(PENDING_STATUS_UPDATES).all() as Record<string, unknown>[];
const chatRow = (db: DatabaseSync) =>
  db.prepare("SELECT * FROM messages WHERE sender_node_id = ? AND packet_id = ?").get(...key) as Record<string, unknown>;

test("an own message stays local until the Heltec takes it", () => {
  const db = fresh();
  db.prepare(INSERT_OWN_MESSAGE).run(...messageParams(CHAT));
  assert.equal(pendingUploads(db).length, 0);
  db.prepare(MARK_HANDED).run(...key);
  const rows = pendingUploads(db);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, "sent");
  assert.equal(chatRow(db).ever_sent, 1);
});

test("setOwnStatus after upload leaves a status update pending", () => {
  const db = fresh();
  db.prepare(INSERT_OWN_MESSAGE).run(...messageParams(CHAT));
  db.prepare(MARK_HANDED).run(...key);
  db.prepare(MARK_MESSAGE_DONE).run("sent", ...key);
  db.prepare(MARK_STATUS_DONE).run("sent", ...key);
  assert.equal(statusUpdates(db).length, 0);
  db.prepare(SET_OWN_STATUS).run("delivered", ...key);
  const rows = statusUpdates(db);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, "delivered");
});

test("an own message always sends its status as a separate update after insert", () => {
  // Another phone may have uploaded its copy (status null) first; the ignored insert then
  // never set ours (DATABASE_SQL.md section 7).
  const db = fresh();
  db.prepare(INSERT_OWN_MESSAGE).run(...messageParams(CHAT));
  db.prepare(MARK_HANDED).run(...key);
  db.prepare(SET_OWN_STATUS).run("delivered", ...key);
  db.prepare(MARK_MESSAGE_DONE).run("delivered", ...key);
  assert.equal(statusUpdates(db).length, 1);
});

test("a received message (status null) needs no status update", () => {
  const db = fresh();
  db.prepare(INSERT_MESSAGE).run(...messageParams({ ...CHAT, sender_node_id: "!0000000b", to_node_id: OWN_ID, status: null }));
  db.prepare(MARK_MESSAGE_DONE).run(null, "!0000000b", 777);
  assert.equal(statusUpdates(db).length, 0);
});

test("a delivered ack before markHanded still uploads the message", () => {
  const db = fresh();
  db.prepare(INSERT_OWN_MESSAGE).run(...messageParams(CHAT));
  db.prepare(SET_ACK_STATUS).run("delivered", ...key);
  db.prepare(MARK_HANDED).run(...key);
  const r = chatRow(db);
  assert.equal(r.status, "delivered");
  assert.equal(r.ever_sent, 1);
  assert.equal(pendingUploads(db).length, 1);
});

test("a quick failure before markHanded stays failed and can be resent as new", () => {
  const db = fresh();
  db.prepare(INSERT_OWN_MESSAGE).run(...messageParams(CHAT));
  db.prepare(SET_ACK_STATUS).run("failed", ...key);
  db.prepare(MARK_HANDED).run(...key);
  const r = chatRow(db);
  assert.equal(r.status, "failed");
  assert.equal(r.ever_sent, 1);
});

test("CHAT_ROWS_SINCE keeps the newest 2000 rows, oldest first", () => {
  const db = fresh();
  const add = db.prepare(INSERT_MESSAGE);
  for (let i = 0; i < 2005; i++) {
    add.run(...messageParams({ ...MSG, packet_id: i + 1, sent_at: new Date(Date.parse(T1) + i * 1000).toISOString() }));
  }
  const rows = db.prepare(CHAT_ROWS_SINCE).all(T1) as Record<string, unknown>[];
  assert.equal(rows.length, 2000);
  assert.equal(rows[0].packet_id, 6);
  assert.equal(rows[1999].packet_id, 2005);
});

test("OWN_WAITING lists this phone's waiting chat messages, oldest first, with no limit", () => {
  const db = fresh();
  db.prepare(INSERT_OWN_MESSAGE).run(...messageParams({ ...CHAT, packet_id: 2, sent_at: T2 }));
  db.prepare(INSERT_OWN_MESSAGE).run(...messageParams({ ...CHAT, packet_id: 1, sent_at: T1 }));
  db.prepare(INSERT_OWN_MESSAGE).run(...messageParams({ ...CHAT, packet_id: 3 }));
  db.prepare(MARK_HANDED).run(OWN_ID, 3);
  db.prepare(INSERT_MESSAGE).run(...messageParams({ ...CHAT, packet_id: 4, sender_node_id: "!0000000b", status: "pending" }));
  const rows = db.prepare(OWN_WAITING).all(OWN_ID, T1) as Record<string, unknown>[];
  assert.deepEqual(rows.map((r) => r.packet_id), [1, 2]);
});

test("GET_OWN_MESSAGE finds one own row by packet ID", () => {
  const db = fresh();
  db.prepare(INSERT_OWN_MESSAGE).run(...messageParams(CHAT));
  const r = db.prepare(GET_OWN_MESSAGE).get(...key) as Record<string, unknown>;
  assert.equal(r.to_node_id, "!0000000b");
  assert.equal(r.status, "pending");
  assert.equal(db.prepare(GET_OWN_MESSAGE).get(OWN_ID, 999), undefined);
});

test("markMessagesDone with a stale status leaves a status update pending", () => {
  const db = fresh();
  db.prepare(INSERT_OWN_MESSAGE).run(...messageParams(CHAT));
  db.prepare(MARK_HANDED).run(...key);
  db.prepare(SET_OWN_STATUS).run("delivered", ...key); // while the upload carrying "sent" was in flight
  db.prepare(MARK_MESSAGE_DONE).run("sent", ...key);
  assert.equal(statusUpdates(db).length, 1);
});

test("a status update that went out is done; a newer status keeps it pending", () => {
  const db = fresh();
  db.prepare(INSERT_OWN_MESSAGE).run(...messageParams(CHAT));
  db.prepare(MARK_HANDED).run(...key);
  db.prepare(MARK_MESSAGE_DONE).run("sent", ...key);
  db.prepare(SET_OWN_STATUS).run("failed", ...key);
  db.prepare(MARK_STATUS_DONE).run("sent", ...key);
  assert.equal(statusUpdates(db).length, 1);
  db.prepare(MARK_STATUS_DONE).run("failed", ...key);
  assert.equal(statusUpdates(db).length, 0);
});

test("setOwnStatus never downgrades delivered", () => {
  const db = fresh();
  db.prepare(INSERT_OWN_MESSAGE).run(...messageParams(CHAT));
  db.prepare(MARK_HANDED).run(...key);
  db.prepare(SET_OWN_STATUS).run("delivered", ...key);
  db.prepare(SET_OWN_STATUS).run("failed", ...key);
  assert.equal(chatRow(db).status, "delivered");
});

test("requeueUnsent only touches messages that never left the phone", () => {
  const db = fresh();
  db.prepare(INSERT_OWN_MESSAGE).run(...messageParams(CHAT));
  db.prepare(SET_OWN_STATUS).run("failed", ...key);
  db.prepare(REQUEUE_UNSENT).run(T2, ...key);
  assert.equal(chatRow(db).status, "pending");
  assert.equal(chatRow(db).sent_at, T2);

  db.prepare(INSERT_OWN_MESSAGE).run(...messageParams({ ...CHAT, packet_id: 778 }));
  db.prepare(MARK_HANDED).run(OWN_ID, 778);
  db.prepare(SET_OWN_STATUS).run("failed", OWN_ID, 778);
  db.prepare(REQUEUE_UNSENT).run(T2, OWN_ID, 778);
  const r = db.prepare("SELECT status, sent_at FROM messages WHERE packet_id = 778").get() as Record<string, unknown>;
  assert.equal(r.status, "failed");
  assert.equal(r.sent_at, T1);
});

test("hidden rows drop out of CHAT_ROWS_SINCE but still upload", () => {
  const db = fresh();
  db.prepare(INSERT_OWN_MESSAGE).run(...messageParams(CHAT));
  db.prepare(MARK_HANDED).run(...key);
  db.prepare(INSERT_MESSAGE).run(...messageParams(MSG));
  assert.equal((db.prepare(CHAT_ROWS_SINCE).all(T1) as unknown[]).length, 2);
  db.prepare(HIDE_MESSAGE).run(...key);
  const rows = db.prepare(CHAT_ROWS_SINCE).all(T1) as Record<string, unknown>[];
  assert.deepEqual(rows.map((r) => r.packet_id), [4242]);
  assert.equal(rows[0].ever_sent, 0);
  assert.equal(pendingUploads(db).length, 2);
});

test("CHAT_ROWS_SINCE leaves out rows before the time, oldest first", () => {
  const db = fresh();
  db.prepare(INSERT_MESSAGE).run(...messageParams({ ...MSG, packet_id: 1, sent_at: T2 }));
  db.prepare(INSERT_MESSAGE).run(...messageParams({ ...MSG, packet_id: 2, sent_at: T1 }));
  db.prepare(INSERT_MESSAGE).run(...messageParams({ ...MSG, packet_id: 3, sent_at: "2026-11-25T00:00:00.000Z" }));
  const rows = db.prepare(CHAT_ROWS_SINCE).all(T1) as Record<string, unknown>[];
  assert.deepEqual(rows.map((r) => r.packet_id), [2, 1]);
});

test("migration 4 keeps existing SOS rows", () => {
  const db = new DatabaseSync(":memory:");
  for (const m of MIGRATIONS.slice(0, 3)) db.exec(m);
  db.prepare(
    "INSERT INTO messages (packet_id, sender_node_id, to_node_id, channel_index, message_type, text, status, sent_at, received_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
  ).run(...messageParams(MSG));
  for (const m of MIGRATIONS.slice(3)) db.exec(m);
  const r = db.prepare("SELECT status_sync, ever_sent, hidden, sync FROM messages").get() as Record<string, unknown>;
  assert.deepEqual({ ...r }, { status_sync: "none", ever_sent: 0, hidden: 0, sync: "pending" });
});
