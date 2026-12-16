import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  INSERT_POSITION,
  MIGRATIONS,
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
