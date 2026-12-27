import { test } from "node:test";
import assert from "node:assert/strict";
import type { NodePatch } from "../src/lib/sync/rows.ts";
import {
  classify,
  runUpload,
  type AlertRow,
  type LocalNode,
  type LocalPosition,
  type MessageRow,
  type MessageUpload,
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

  alerts: (AlertRow & { sync: string; resolve_sync: string; error?: string })[] = [];
  addAlert(nodeId: string, raisedAt: string, resolvedAt: string | null = null, sync = "pending") {
    this.alerts.push({
      node_id: nodeId,
      raised_at: raisedAt,
      resolved_at: resolvedAt,
      threshold_minutes: 10,
      raised_by: OWN,
      sync,
      resolve_sync: resolvedAt ? "pending" : "none",
    });
  }
  alert(nodeId: string) {
    return this.alerts.find((a) => a.node_id === nodeId)!;
  }
  private find(a: AlertRow) {
    return this.alerts.find((x) => x.node_id === a.node_id && x.raised_at === a.raised_at)!;
  }
  async pendingAlerts(limit: number) {
    return this.alerts
      .filter((a) => a.sync === "pending")
      .slice(0, limit)
      .map(({ sync, resolve_sync, error, ...a }) => a);
  }
  async markAlertDone(a: AlertRow) {
    const x = this.find(a);
    x.sync = "done";
    if (x.resolved_at !== null && x.resolved_at === a.resolved_at) x.resolve_sync = "done";
  }
  async parkAlert(a: AlertRow, error: string) {
    const x = this.find(a);
    x.sync = "parked";
    x.error = error;
  }
  async pendingResolves() {
    return this.alerts
      .filter((a) => a.sync === "done" && a.resolve_sync === "pending")
      .map(({ sync, resolve_sync, error, ...a }) => a);
  }
  async markResolveDone(a: AlertRow) {
    this.find(a).resolve_sync = "done";
  }
  async parkResolve(a: AlertRow, error: string) {
    const x = this.find(a);
    x.resolve_sync = "parked";
    x.error = error;
  }

  msgs = new MessageStore();
  async pendingMessages(limit: number) {
    return this.msgs.messages
      .filter((m) => m.sync === "pending")
      .slice(0, limit)
      .map(({ sync, error, ...m }) => m);
  }
  async markMessagesDone(rows: MessageRow[]) {
    for (const r of rows) {
      const m = this.msgs.messages.find((x) => x.sender_node_id === r.sender_node_id && x.packet_id === r.packet_id)!;
      m.sync = "done";
    }
  }
  async parkMessage(r: MessageRow, error: string) {
    const m = this.msgs.messages.find((x) => x.sender_node_id === r.sender_node_id && x.packet_id === r.packet_id)!;
    m.sync = "parked";
    m.error = error;
  }
  async pendingStatusUpdates() {
    return this.msgs.messages
      .filter((m) => m.sync === "done" && m.status_sync === "pending")
      .map(({ sync, error, status_sync, ...m }) => m);
  }
  async markStatusDone(r: MessageRow) {
    const m = this.msgs.message(r.packet_id);
    if (m.status === r.status) m.status_sync = "done";
  }
  async parkStatus(r: MessageRow, error: string) {
    const m = this.msgs.message(r.packet_id);
    m.status_sync = "parked";
    m.error = error;
  }
}

class MessageStore {
  messages: (MessageRow & { sync: string; error?: string; status_sync?: string })[] = [];
  addMessage(packetId: number, sender = "!0000000a") {
    this.messages.push({
      packet_id: packetId,
      sender_node_id: sender,
      to_node_id: null,
      channel_index: 0,
      message_type: "sos",
      text: "[SOS] A (!0000000a) needs help. Position unknown",
      status: null,
      sent_at: "2026-11-25T00:00:00.000Z",
      received_at: "2026-11-25T00:00:01.000Z",
      sync: "pending",
    });
  }
  message(packetId: number) {
    return this.messages.find((m) => m.packet_id === packetId)!;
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
  alertBatches: AlertRow[][] = [];
  alertResult: (rows: AlertRow[], call: number) => RemoteResult = () => OK;
  resolveResult: (a: AlertRow) => RemoteResult = () => OK;
  async insertAlerts(rows: AlertRow[]) {
    this.calls.push(`alerts ${rows.length}`);
    this.alertBatches.push(rows);
    return this.alertResult(rows, this.alertBatches.length);
  }
  async resolveAlert(a: AlertRow) {
    this.calls.push(`resolve ${a.node_id} ${a.resolved_at}`);
    return this.resolveResult(a);
  }
  messageBatches: MessageUpload[][] = [];
  messageResult: (rows: MessageUpload[], call: number) => RemoteResult = () => OK;
  async insertMessages(rows: MessageUpload[]) {
    this.calls.push(`messages ${rows.length}`);
    this.messageBatches.push(rows);
    return this.messageResult(rows, this.messageBatches.length);
  }
  statusResult: (m: MessageRow) => RemoteResult = () => OK;
  async updateMessageStatus(m: MessageRow) {
    this.calls.push(`status ${m.packet_id} ${m.status}`);
    return this.statusResult(m);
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

// Phase 5b-2: alerts.
const RAISED = "2026-12-17T08:10:30.000Z";
const RESOLVED = "2026-12-17T08:12:00.000Z";

test("alerts upload after positions, same keys in every row, no id", async () => {
  const store = new FakeStore();
  store.addNode(OWN);
  store.addPositions(1);
  store.addAlert("!0000000a", RAISED);
  store.addAlert("!0000000b", RAISED, RESOLVED);
  const remote = new FakeRemote();
  assert.deepEqual(await runUpload(store, remote, OWN), { ok: true, uploaded: 3, parked: 0 });
  assert.deepEqual(remote.calls, [`node ${OWN}`, "positions 1", "alerts 2"]);
  for (const row of remote.alertBatches[0]) {
    assert.deepEqual(Object.keys(row), ["node_id", "raised_at", "resolved_at", "threshold_minutes", "raised_by"]);
  }
  assert.equal(store.alert("!0000000a").sync, "done");
  assert.equal(store.alert("!0000000a").resolve_sync, "none");
  // Uploaded already resolved: no separate update needed.
  assert.equal(store.alert("!0000000b").resolve_sync, "done");
});

test("an alert resolved after its upload goes as a separate update", async () => {
  const store = new FakeStore();
  store.addAlert("!0000000a", RAISED, RESOLVED, "done");
  const remote = new FakeRemote();
  assert.deepEqual(await runUpload(store, remote, OWN), { ok: true, uploaded: 0, parked: 0 });
  assert.deepEqual(remote.calls, [`resolve !0000000a ${RESOLVED}`]);
  assert.equal(store.alert("!0000000a").resolve_sync, "done");
});

test("alert 23503 upserts its node and the base, then retries once", async () => {
  const store = new FakeStore();
  store.addNode("!0000000a", 1, false);
  store.addNode(OWN, 1, false);
  store.addAlert("!0000000a", RAISED);
  const remote = new FakeRemote();
  remote.alertResult = (_rows, call) => (call === 1 ? err("23503") : OK);
  assert.deepEqual(await runUpload(store, remote, OWN), { ok: true, uploaded: 1, parked: 0 });
  assert.deepEqual(remote.calls, ["alerts 1", "node !0000000a", `node ${OWN}`, "alerts 1"]);
  assert.equal(store.alert("!0000000a").sync, "done");
});

test("a rejected alert is parked; a failed batch retries alerts one by one", async () => {
  const store = new FakeStore();
  store.addAlert("!0000000a", RAISED);
  store.addAlert("!0000000b", RAISED);
  const remote = new FakeRemote();
  remote.alertResult = (rows) => (rows.length > 1 ? err("23514") : rows[0].node_id === "!0000000b" ? err("42501") : OK);
  assert.deepEqual(await runUpload(store, remote, OWN), { ok: true, uploaded: 1, parked: 1 });
  assert.equal(store.alert("!0000000a").sync, "done");
  assert.equal(store.alert("!0000000b").sync, "parked");
});

test("a temporary error on a resolve update stops the run and keeps it pending", async () => {
  const store = new FakeStore();
  store.addAlert("!0000000a", RAISED, RESOLVED, "done");
  const remote = new FakeRemote();
  remote.resolveResult = () => err(undefined, 503);
  const r = await runUpload(store, remote, OWN);
  assert.equal(r.ok, false);
  assert.equal(store.alert("!0000000a").resolve_sync, "pending");
});

test("messages upload after positions and before alerts, with uploaded_by and no id", async () => {
  const store = new FakeStore();
  store.addNode(OWN);
  store.addPositions(1);
  store.msgs.addMessage(7);
  store.msgs.addMessage(8, "!0000000b");
  store.addAlert("!0000000a", RAISED);
  const remote = new FakeRemote();
  assert.deepEqual(await runUpload(store, remote, OWN), { ok: true, uploaded: 4, parked: 0 });
  assert.deepEqual(remote.calls, [`node ${OWN}`, "positions 1", "messages 2", "alerts 1"]);
  for (const row of remote.messageBatches[0]) {
    assert.deepEqual(Object.keys(row), [
      "packet_id",
      "sender_node_id",
      "to_node_id",
      "channel_index",
      "message_type",
      "text",
      "status",
      "sent_at",
      "received_at",
      "uploaded_by",
    ]);
    assert.equal(row.uploaded_by, OWN);
  }
  assert.equal(store.msgs.message(7).sync, "done");
});

test("message 23503 upserts the sender and uploader, then retries once", async () => {
  const store = new FakeStore();
  store.addNode(OWN, 1, false);
  store.addNode("!0000000a", 1, false);
  store.msgs.addMessage(7);
  const remote = new FakeRemote();
  remote.messageResult = (_rows, call) => (call === 1 ? err("23503") : OK);
  assert.deepEqual(await runUpload(store, remote, OWN), { ok: true, uploaded: 1, parked: 0 });
  assert.deepEqual(remote.calls, ["messages 1", "node !0000000a", `node ${OWN}`, "messages 1"]);
});

test("a rejected message is parked; the rest of a failed batch still uploads", async () => {
  const store = new FakeStore();
  store.msgs.addMessage(7);
  store.msgs.addMessage(8);
  const remote = new FakeRemote();
  remote.messageResult = (rows) => (rows.some((r) => r.packet_id === 7) ? err("23514", 400) : OK);
  assert.deepEqual(await runUpload(store, remote, OWN), { ok: true, uploaded: 1, parked: 1 });
  assert.equal(store.msgs.message(7).sync, "parked");
  assert.equal(store.msgs.message(8).sync, "done");
});

/** An own chat message already uploaded, whose status changed afterwards. */
function uploadedWithNewStatus(store: FakeStore, packetId: number, status: MessageRow["status"]) {
  store.msgs.addMessage(packetId, OWN);
  const m = store.msgs.message(packetId);
  Object.assign(m, { message_type: "chat", text: "On my way", status, sync: "done", status_sync: "pending" });
}

test("status updates go after message inserts and before alerts", async () => {
  const store = new FakeStore();
  store.msgs.addMessage(7);
  uploadedWithNewStatus(store, 9, "delivered");
  store.addAlert("!0000000a", RAISED);
  const remote = new FakeRemote();
  const r = await runUpload(store, remote, OWN);
  assert.equal(r.ok, true);
  assert.deepEqual(remote.calls, ["messages 1", "status 9 delivered", "alerts 1"]);
  assert.equal(store.msgs.message(9).status_sync, "done");
});

test("a status update that fails with a network error stops the run and stays pending", async () => {
  const store = new FakeStore();
  uploadedWithNewStatus(store, 9, "failed");
  store.addAlert("!0000000a", RAISED);
  const remote = new FakeRemote();
  remote.statusResult = () => err(undefined, 503);
  const r = await runUpload(store, remote, OWN);
  assert.equal(r.ok, false);
  assert.equal(store.msgs.message(9).status_sync, "pending");
  assert.deepEqual(remote.calls, ["status 9 failed"]);
});

test("a rejected status update (42501) is parked and the run goes on", async () => {
  const store = new FakeStore();
  uploadedWithNewStatus(store, 9, "delivered");
  store.addAlert("!0000000a", RAISED);
  const remote = new FakeRemote();
  remote.statusResult = () => err("42501", 403);
  const r = await runUpload(store, remote, OWN);
  assert.equal(r.ok, true);
  assert.equal(store.msgs.message(9).status_sync, "parked");
  assert.deepEqual(remote.calls, ["status 9 delivered", "alerts 1"]);
});

test("no answer from the server is told apart from an error it sent back", async () => {
  const run = async (result: RemoteResult) => {
    const store = new FakeStore();
    store.addNode(OWN);
    return runUpload(store, { upsertNode: async () => result } as unknown as Remote, OWN);
  };
  const noAnswer = await run({ error: { code: "", status: 0, message: "fetch failed: Unable to resolve host" } });
  assert.equal(noAnswer.ok, false);
  assert.equal(noAnswer.unreachable, true);
  const thrown = await run({ error: { message: "Network request failed" } });
  assert.equal(thrown.unreachable, true);
  const serverError = await run({ error: { code: "", status: 503, message: "busy" } });
  assert.equal(serverError.unreachable, false);
  assert.equal(serverError.error, "busy");
});
