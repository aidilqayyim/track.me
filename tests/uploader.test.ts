import { test } from "node:test";
import assert from "node:assert/strict";
import type { NodePatch } from "../src/lib/sync/rows.ts";
import {
  classify,
  runUpload,
  type LocalNode,
  type LocalPosition,
  type PositionUpload,
  type Remote,
  type RemoteResult,
  type SyncStore,
} from "../src/lib/sync/uploader.ts";

const OWN = "!00000001";
const OK: RemoteResult = { error: null };
const err = (code: string | undefined, status?: number): RemoteResult => ({
  error: { code, status, message: `error ${code ?? status}` },
});

function makePosition(id: number, nodeId = "!0000000a"): LocalPosition {
  return {
    id,
    node_id: nodeId,
    packet_id: id,
    latitude: 3,
    longitude: 101.7,
    altitude_m: null,
    ground_speed: null,
    satellites: null,
    recorded_at: "2026-11-25T00:00:00.000Z",
    received_at: "2026-11-25T00:00:01.000Z",
    hop_count: null,
    snr: null,
    rssi: null,
  };
}

class FakeStore implements SyncStore {
  nodes = new Map<string, LocalNode & { pending: boolean }>();
  positions: (LocalPosition & { sync: string; error?: string })[] = [];
  doneCalls: [string, number][] = [];

  addNode(nodeId: string, changed = 1, pending = true) {
    this.nodes.set(nodeId, { nodeId, nodeNum: parseInt(nodeId.slice(1), 16), changed, pending });
  }
  addPositions(n: number, nodeId?: string) {
    for (let i = 1; i <= n; i++) this.positions.push({ ...makePosition(i, nodeId), sync: "pending" });
  }
  sync(id: number) {
    return this.positions.find((p) => p.id === id)!.sync;
  }
  async pendingNodes() {
    return [...this.nodes.values()].filter((n) => n.pending).map(({ pending, ...n }) => n);
  }
  async getNode(nodeId: string) {
    const n = this.nodes.get(nodeId);
    if (!n) return null;
    const { pending, ...rest } = n;
    return rest;
  }
  async markNodeDone(nodeId: string, changed: number) {
    this.doneCalls.push([nodeId, changed]);
    const n = this.nodes.get(nodeId);
    if (n && n.changed === changed) n.pending = false;
  }
  async pendingPositions(limit: number) {
    return this.positions
      .filter((p) => p.sync === "pending")
      .slice(0, limit)
      .map(({ sync, error, ...p }) => p);
  }
  async markPositionsDone(ids: number[]) {
    for (const p of this.positions) if (ids.includes(p.id)) p.sync = "done";
  }
  async parkPosition(id: number, error: string) {
    const p = this.positions.find((x) => x.id === id)!;
    p.sync = "parked";
    p.error = error;
  }
}

class FakeRemote implements Remote {
  calls: string[] = [];
  batches: PositionUpload[][] = [];
  nodeResult: (n: NodePatch) => RemoteResult;
  insertResult: (rows: PositionUpload[], call: number) => RemoteResult;
  constructor(
    nodeResult: (n: NodePatch) => RemoteResult = () => OK,
    insertResult: (rows: PositionUpload[], call: number) => RemoteResult = () => OK,
  ) {
    this.nodeResult = nodeResult;
    this.insertResult = insertResult;
  }
  async upsertNode(n: NodePatch) {
    this.calls.push(`node ${n.nodeId}`);
    return this.nodeResult(n);
  }
  async insertPositions(rows: PositionUpload[]) {
    this.calls.push(`positions ${rows.length}`);
    this.batches.push(rows);
    return this.insertResult(rows, this.batches.length);
  }
}

test("classify", () => {
  assert.equal(classify(null), "done");
  assert.equal(classify(err("23505").error), "done");
  assert.equal(classify(err("23503").error), "missingNode");
  for (const c of ["23514", "22P02", "22001", "42501"]) assert.equal(classify(err(c).error), "park");
  assert.equal(classify(err("PGRST204", 400).error), "park");
  assert.equal(classify(err("", 0).error), "retry");
  assert.equal(classify(err(undefined, 503).error), "retry");
  assert.equal(classify({ message: "TypeError: Network request failed" }), "retry");
});

test("a bad or rotated key is temporary, not a reason to park", () => {
  assert.equal(classify(err("PGRST301", 401).error), "retry");
  assert.equal(classify(err("PGRST302", 401).error), "retry");
  assert.equal(classify(err(undefined, 401).error), "retry");
  assert.equal(classify(err("42501", 401).error), "park"); // RLS still parks
});

test("no own node id uploads nothing", async () => {
  const store = new FakeStore();
  store.addNode("!0000000a");
  store.addPositions(2);
  const remote = new FakeRemote();
  assert.deepEqual(await runUpload(store, remote, undefined), { ok: true, uploaded: 0, parked: 0 });
  assert.deepEqual(remote.calls, []);
});

test("nodes go first, then positions with uploaded_by", async () => {
  const store = new FakeStore();
  store.addNode("!0000000a");
  store.addNode(OWN);
  store.addPositions(3);
  const remote = new FakeRemote();
  assert.deepEqual(await runUpload(store, remote, OWN), { ok: true, uploaded: 3, parked: 0 });
  assert.deepEqual(remote.calls, ["node !0000000a", `node ${OWN}`, "positions 3"]);
  const keys = Object.keys(remote.batches[0][0]).sort();
  for (const row of remote.batches[0]) {
    assert.equal(row.uploaded_by, OWN);
    assert.equal("id" in row, false);
    assert.deepEqual(Object.keys(row).sort(), keys);
  }
  assert.deepEqual(await store.pendingNodes(), []);
  assert.deepEqual(await store.pendingPositions(100), []);
});

test("batches of 100", async () => {
  const store = new FakeStore();
  store.addPositions(250);
  const remote = new FakeRemote();
  await runUpload(store, remote, OWN);
  assert.deepEqual(
    remote.batches.map((b) => b.length),
    [100, 100, 50],
  );
});

test("markNodeDone gets the changed value read before the call", async () => {
  const store = new FakeStore();
  store.addNode("!0000000a", 4);
  const remote = new FakeRemote((n) => {
    store.nodes.get(n.nodeId)!.changed = 5; // changed while the call was in flight
    return OK;
  });
  await runUpload(store, remote, OWN);
  assert.deepEqual(store.doneCalls, [["!0000000a", 4]]);
  assert.equal((await store.pendingNodes()).length, 1);
});

test("network failure mid-run parks nothing", async () => {
  const store = new FakeStore();
  store.addPositions(3);
  const remote = new FakeRemote(undefined, () => err("", 0));
  const r = await runUpload(store, remote, OWN);
  assert.equal(r.ok, false);
  assert.equal(r.parked, 0);
  assert.deepEqual(remote.calls, ["positions 3"]);
  assert.equal((await store.pendingPositions(100)).length, 3);
});

test("node 5xx stops the run before positions", async () => {
  const store = new FakeStore();
  store.addNode("!0000000a");
  store.addPositions(1);
  const remote = new FakeRemote(() => err(undefined, 503));
  const r = await runUpload(store, remote, OWN);
  assert.equal(r.ok, false);
  assert.deepEqual(remote.calls, ["node !0000000a"]);
});

test("failed batch retries rows one by one", async () => {
  const store = new FakeStore();
  store.addPositions(3);
  const single: Record<number, RemoteResult> = { 1: OK, 2: err("23505"), 3: err("23514") };
  const remote = new FakeRemote(undefined, (rows) =>
    rows.length > 1 ? err("23514") : single[rows[0].packet_id],
  );
  assert.deepEqual(await runUpload(store, remote, OWN), { ok: true, uploaded: 2, parked: 1 });
  assert.equal(store.sync(1), "done");
  assert.equal(store.sync(2), "done");
  assert.equal(store.sync(3), "parked");
  assert.equal(store.positions[2].error, "error 23514");
});

test("23503 re-upserts the row's nodes and retries once", async () => {
  const store = new FakeStore();
  store.addNode("!0000000a", 1, false);
  store.addNode(OWN, 1, false);
  store.addPositions(1);
  const remote = new FakeRemote(undefined, (_rows, call) => (call === 1 ? err("23503") : OK));
  assert.deepEqual(await runUpload(store, remote, OWN), { ok: true, uploaded: 1, parked: 0 });
  assert.deepEqual(remote.calls, ["positions 1", "node !0000000a", `node ${OWN}`, "positions 1"]);
  assert.equal(store.sync(1), "done");

  const store2 = new FakeStore();
  store2.addNode("!0000000a", 1, false);
  store2.addNode(OWN, 1, false);
  store2.addPositions(1);
  const remote2 = new FakeRemote(undefined, () => err("23503"));
  assert.deepEqual(await runUpload(store2, remote2, OWN), { ok: true, uploaded: 0, parked: 1 });
  assert.equal(store2.sync(1), "parked");
});

test("permanently rejected node: positions park, run finishes", async () => {
  const store = new FakeStore();
  store.addNode("!00000bad");
  store.addPositions(1, "!00000bad");
  const remote = new FakeRemote(
    (n) => (n.nodeId === "!00000bad" ? err("23514") : OK),
    () => err("23503"),
  );
  const r = await runUpload(store, remote, OWN);
  assert.equal(r.ok, true);
  assert.equal(r.parked, 1);
  assert.equal(store.sync(1), "parked");
  assert.equal((await store.pendingNodes()).length, 1);
});

test("a temporary error during row-by-row stops the run", async () => {
  const store = new FakeStore();
  store.addPositions(3);
  const remote = new FakeRemote(undefined, (rows) => (rows.length > 1 ? err("23514") : err("", 0)));
  const r = await runUpload(store, remote, OWN);
  assert.equal(r.ok, false);
  assert.equal(r.parked, 0);
  assert.equal((await store.pendingPositions(100)).length, 3);
});
