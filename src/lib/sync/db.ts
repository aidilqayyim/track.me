// Local SQLite cache. Its tables mirror Supabase `nodes`, `positions` and `alerts`, and each
// row carries its upload state, so the cache is both the history and the upload queue.
// It also keeps the Map's Log and small bits of saved app state.
import { openDatabaseAsync, type SQLiteDatabase } from "expo-sqlite";
import type { LogEntry } from "@/lib/alerts/logText";
import type { CacheWrite, NodePatch } from "@/lib/sync/rows";
import type { Status } from "@/lib/chat/rules";
import {
  CHAT_ROWS_SINCE,
  GET_OWN_MESSAGE,
  HIDE_MESSAGE,
  OWN_WAITING,
  SET_ACK_STATUS,
  INSERT_OWN_MESSAGE,
  MARK_HANDED,
  MARK_MESSAGE_DONE,
  MARK_STATUS_DONE,
  PENDING_STATUS_UPDATES,
  REQUEUE_UNSENT,
  SET_OWN_STATUS,
  INSERT_ALERT,
  INSERT_LOG,
  INSERT_MESSAGE,
  INSERT_POSITION,
  PENDING_MESSAGES,
  messageParams,
  MARK_ALERT_DONE,
  MIGRATIONS,
  PENDING_ALERTS,
  PENDING_RESOLVES,
  RESOLVE_ALERT,
  SELECT_LOG_SINCE,
  WRITE_NODE,
  nodeParams,
  positionParams,
} from "@/lib/sync/schema";
import { createSerial } from "@/lib/sync/serial";
import type { AlertRow, LocalNode, LocalPosition, MessageRow, SyncStore } from "@/lib/sync/uploader";

/** A message as the chat reads it: the row plus whether it ever left the phone. */
export type LocalMessage = MessageRow & { ever_sent: number };

export type SyncCounts = { pending: number; done: number; parked: number };

export interface SyncDb extends SyncStore {
  /** True if the stored node changed. */
  writeNode(p: NodePatch): Promise<boolean>;
  /** True if anything new was stored. */
  writeCache(w: CacheWrite): Promise<boolean>;
  positionCounts(): Promise<SyncCounts>;
  raiseAlert(a: AlertRow): Promise<void>;
  resolveAlert(nodeId: string, raisedAt: string, resolvedAt: string): Promise<void>;
  openAlerts(): Promise<AlertRow[]>;
  /** True if the message is new (not a replay or repeat of a stored one). */
  addMessage(m: MessageRow): Promise<boolean>;
  addLog(e: Omit<LogEntry, "id">): Promise<void>;
  /** Newest first. */
  logSince(iso: string): Promise<LogEntry[]>;
  /** Phase 6: every visible message since a time (chat and SOS), oldest first. */
  chatRowsSince(iso: string): Promise<LocalMessage[]>;
  /** Stored on the phone only, until markHanded. */
  addOwnMessage(m: MessageRow): Promise<void>;
  /** The Heltec took it: sent, and queued for upload. */
  markHanded(sender: string, packetId: number): Promise<void>;
  /** Never changes a delivered message. */
  setOwnStatus(sender: string, packetId: number, status: Status): Promise<void>;
  /** A routing reply from the Heltec: sets the status and marks the message as sent out. */
  setAckStatus(sender: string, packetId: number, status: Status): Promise<void>;
  /** This phone's chat messages still waiting for the Heltec, oldest first. */
  ownWaiting(ownId: string, since: string): Promise<LocalMessage[]>;
  getOwnMessage(sender: string, packetId: number): Promise<LocalMessage | null>;
  /** Back to waiting, only if it never left the phone. */
  requeueUnsent(sender: string, packetId: number, sentAt: string): Promise<void>;
  /** "Delete from this phone": hidden, still uploaded. */
  hideMessage(sender: string, packetId: number): Promise<void>;
  getState(key: string): Promise<string | null>;
  setState(key: string, value: string): Promise<void>;
}

type Runner = Pick<SQLiteDatabase, "runAsync">;

type NodeDbRow = {
  node_id: string;
  node_num: number;
  long_name: string | null;
  short_name: string | null;
  role: string | null;
  hw_model: string | null;
  battery_level: number | null;
  last_heard_at: string | null;
  changed: number;
};

function toLocalNode(r: NodeDbRow): LocalNode {
  const n: LocalNode = { nodeId: r.node_id, nodeNum: r.node_num, changed: r.changed };
  if (r.long_name !== null) n.longName = r.long_name;
  if (r.short_name !== null) n.shortName = r.short_name;
  if (r.role === "hiker" || r.role === "base") n.role = r.role;
  if (r.hw_model !== null) n.hwModel = r.hw_model;
  if (r.battery_level !== null) n.batteryLevel = r.battery_level;
  if (r.last_heard_at !== null) n.lastHeardAt = r.last_heard_at;
  return n;
}

async function runWriteNode(db: Runner, p: NodePatch): Promise<boolean> {
  return (await db.runAsync(WRITE_NODE, nodeParams(p))).changes > 0;
}

const placeholders = (n: number) => Array(n).fill("?").join(", ");

export async function openSyncDb(): Promise<SyncDb> {
  const db = await openDatabaseAsync("trackme.db");
  await db.execAsync("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
  const v = (await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version"))?.user_version ?? 0;
  for (let i = v; i < MIGRATIONS.length; i++) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(MIGRATIONS[i]);
      await db.execAsync(`PRAGMA user_version = ${i + 1}`);
    });
  }

  // Every write goes through one queue on one connection, so cache writes and the
  // uploader's marks can never collide (a collision could drop a heard position).
  const write = createSerial();

  return {
    writeNode: (p) => write(() => runWriteNode(db, p)),

    writeCache: (w) =>
      write(async () => {
        if (!w.node && !w.position) return false;
        let changed = false;
        await db.withTransactionAsync(async () => {
          if (w.node && (await runWriteNode(db, w.node))) changed = true;
          if (w.position && (await db.runAsync(INSERT_POSITION, positionParams(w.position))).changes > 0) {
            changed = true;
          }
        });
        return changed;
      }),

    async positionCounts() {
      const rows = await db.getAllAsync<{ sync: string; n: number }>(
        "SELECT sync, count(*) AS n FROM positions GROUP BY sync",
      );
      const counts: SyncCounts = { pending: 0, done: 0, parked: 0 };
      for (const r of rows) {
        if (r.sync === "pending" || r.sync === "done" || r.sync === "parked") counts[r.sync] = r.n;
      }
      return counts;
    },

    async pendingNodes() {
      const rows = await db.getAllAsync<NodeDbRow>("SELECT * FROM nodes WHERE sync = 'pending'");
      return rows.map(toLocalNode);
    },

    async getNode(nodeId) {
      const r = await db.getFirstAsync<NodeDbRow>("SELECT * FROM nodes WHERE node_id = ?", [nodeId]);
      return r ? toLocalNode(r) : null;
    },

    async markNodeDone(nodeId, changed) {
      await write(() =>
        db.runAsync("UPDATE nodes SET sync = 'done' WHERE node_id = ? AND changed = ?", [nodeId, changed]),
      );
    },

    async pendingPositions(limit) {
      return db.getAllAsync<LocalPosition>(
        `SELECT id, node_id, packet_id, latitude, longitude, altitude_m, ground_speed, satellites,
                recorded_at, received_at, hop_count, snr, rssi
           FROM positions WHERE sync = 'pending' ORDER BY id LIMIT ?`,
        [limit],
      );
    },

    async markPositionsDone(ids) {
      if (ids.length === 0) return;
      await write(() =>
        db.runAsync(`UPDATE positions SET sync = 'done' WHERE id IN (${placeholders(ids.length)})`, ids),
      );
    },

    async parkPosition(id, error) {
      await write(() => db.runAsync("UPDATE positions SET sync = 'parked', error = ? WHERE id = ?", [error, id]));
    },

    async raiseAlert(a) {
      await write(() => db.runAsync(INSERT_ALERT, [a.node_id, a.raised_at, a.threshold_minutes, a.raised_by]));
    },

    async resolveAlert(nodeId, raisedAt, resolvedAt) {
      await write(() => db.runAsync(RESOLVE_ALERT, [resolvedAt, nodeId, raisedAt]));
    },

    async openAlerts() {
      return db.getAllAsync<AlertRow>(
        `SELECT node_id, raised_at, resolved_at, threshold_minutes, raised_by
           FROM alerts WHERE resolved_at IS NULL ORDER BY raised_at`,
      );
    },

    async pendingAlerts(limit) {
      return db.getAllAsync<AlertRow>(PENDING_ALERTS, [limit]);
    },

    async markAlertDone(a) {
      await write(() => db.runAsync(MARK_ALERT_DONE, [a.resolved_at, a.node_id, a.raised_at]));
    },

    async parkAlert(a, error) {
      await write(() =>
        db.runAsync("UPDATE alerts SET sync = 'parked', error = ? WHERE node_id = ? AND raised_at = ?", [
          error,
          a.node_id,
          a.raised_at,
        ]),
      );
    },

    async pendingResolves() {
      return db.getAllAsync<AlertRow>(PENDING_RESOLVES);
    },

    async markResolveDone(a) {
      await write(() =>
        db.runAsync("UPDATE alerts SET resolve_sync = 'done' WHERE node_id = ? AND raised_at = ?", [
          a.node_id,
          a.raised_at,
        ]),
      );
    },

    async parkResolve(a, error) {
      await write(() =>
        db.runAsync("UPDATE alerts SET resolve_sync = 'parked', error = ? WHERE node_id = ? AND raised_at = ?", [
          error,
          a.node_id,
          a.raised_at,
        ]),
      );
    },

    addMessage: (m) => write(async () => (await db.runAsync(INSERT_MESSAGE, messageParams(m))).changes > 0),

    async pendingMessages(limit) {
      return db.getAllAsync<MessageRow>(PENDING_MESSAGES, [limit]);
    },

    async markMessagesDone(rows) {
      await write(async () => {
        for (const m of rows) await db.runAsync(MARK_MESSAGE_DONE, [m.status, m.sender_node_id, m.packet_id]);
      });
    },

    async pendingStatusUpdates() {
      return db.getAllAsync<MessageRow>(PENDING_STATUS_UPDATES);
    },

    async markStatusDone(m) {
      await write(() => db.runAsync(MARK_STATUS_DONE, [m.status, m.sender_node_id, m.packet_id]));
    },

    async parkStatus(m, error) {
      await write(() =>
        db.runAsync("UPDATE messages SET status_sync = 'parked', error = ? WHERE sender_node_id = ? AND packet_id = ?", [
          error,
          m.sender_node_id,
          m.packet_id,
        ]),
      );
    },

    chatRowsSince: (iso) => db.getAllAsync<LocalMessage>(CHAT_ROWS_SINCE, [iso]),

    async addOwnMessage(m) {
      await write(() => db.runAsync(INSERT_OWN_MESSAGE, messageParams(m)));
    },

    async markHanded(sender, packetId) {
      await write(() => db.runAsync(MARK_HANDED, [sender, packetId]));
    },

    async setOwnStatus(sender, packetId, status) {
      await write(() => db.runAsync(SET_OWN_STATUS, [status, sender, packetId]));
    },

    async setAckStatus(sender, packetId, status) {
      await write(() => db.runAsync(SET_ACK_STATUS, [status, sender, packetId]));
    },

    ownWaiting: (ownId, since) => db.getAllAsync<LocalMessage>(OWN_WAITING, [ownId, since]),

    getOwnMessage: (sender, packetId) => db.getFirstAsync<LocalMessage>(GET_OWN_MESSAGE, [sender, packetId]),

    async requeueUnsent(sender, packetId, sentAt) {
      await write(() => db.runAsync(REQUEUE_UNSENT, [sentAt, sender, packetId]));
    },

    async hideMessage(sender, packetId) {
      await write(() => db.runAsync(HIDE_MESSAGE, [sender, packetId]));
    },

    async parkMessage(m, error) {
      await write(() =>
        db.runAsync("UPDATE messages SET sync = 'parked', error = ? WHERE sender_node_id = ? AND packet_id = ?", [
          error,
          m.sender_node_id,
          m.packet_id,
        ]),
      );
    },

    async addLog(e) {
      await write(() => db.runAsync(INSERT_LOG, [e.at, e.kind, e.nodeId, e.minutes, e.threshold]));
    },

    async logSince(iso) {
      return db.getAllAsync<LogEntry>(SELECT_LOG_SINCE, [iso]);
    },

    async getState(key) {
      const r = await db.getFirstAsync<{ value: string }>("SELECT value FROM app_state WHERE key = ?", [key]);
      return r?.value ?? null;
    },

    async setState(key, value) {
      await write(() =>
        db.runAsync(
          "INSERT INTO app_state (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
          [key, value],
        ),
      );
    },
  };
}
