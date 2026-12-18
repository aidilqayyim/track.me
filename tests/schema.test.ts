import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  INSERT_ALERT,
  INSERT_LOG,
  INSERT_MESSAGE,
  INSERT_POSITION,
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
