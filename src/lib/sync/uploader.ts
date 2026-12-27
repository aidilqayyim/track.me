// Upload queue (DATABASE_SQL.md section 7): nodes first, then positions, messages and alerts, in
// batches with row-by-row retry on a failed batch and one action per error code. Alert
// resolves and message status changes that happen after the upload go as their own update.
// Imports types only, so Node's test runner can load it.
import type { NodePatch, PositionRow } from "@/lib/sync/rows";

export type RemoteError = { code?: string; status?: number; message: string };
export type RemoteResult = { error: RemoteError | null };
export type Verdict = "done" | "missingNode" | "park" | "retry";

export type LocalNode = NodePatch & { changed: number };
export type LocalPosition = PositionRow & { id: number };
export type PositionUpload = PositionRow & { uploaded_by: string };

/** An `alerts` row as uploaded. Key order is fixed, so every row in a batch has the same keys. */
export type AlertRow = {
  node_id: string;
  raised_at: string;
  resolved_at: string | null;
  threshold_minutes: number;
  raised_by: string;
};

/** A `messages` row as stored on the phone. Key order is fixed. */
export type MessageRow = {
  packet_id: number;
  sender_node_id: string;
  to_node_id: string | null;
  channel_index: number | null;
  message_type: "chat" | "alert" | "sos";
  text: string;
  status: "pending" | "sent" | "delivered" | "failed" | null;
  sent_at: string;
  received_at: string | null;
};
export type MessageUpload = MessageRow & { uploaded_by: string };

export interface SyncStore {
  pendingNodes(): Promise<LocalNode[]>;
  getNode(nodeId: string): Promise<LocalNode | null>;
  markNodeDone(nodeId: string, changed: number): Promise<void>;
  pendingPositions(limit: number): Promise<LocalPosition[]>;
  markPositionsDone(ids: number[]): Promise<void>;
  parkPosition(id: number, error: string): Promise<void>;
  pendingAlerts(limit: number): Promise<AlertRow[]>;
  /** Given the row as uploaded: if it carried the current resolve time, no update is needed. */
  markAlertDone(a: AlertRow): Promise<void>;
  parkAlert(a: AlertRow, error: string): Promise<void>;
  /** Uploaded alerts resolved later, whose resolve time still has to be sent. */
  pendingResolves(): Promise<AlertRow[]>;
  markResolveDone(a: AlertRow): Promise<void>;
  parkResolve(a: AlertRow, error: string): Promise<void>;
  pendingMessages(limit: number): Promise<MessageRow[]>;
  markMessagesDone(rows: MessageRow[]): Promise<void>;
  parkMessage(m: MessageRow, error: string): Promise<void>;
  /** Uploaded messages whose status changed afterwards (Phase 6). */
  pendingStatusUpdates(): Promise<MessageRow[]>;
  /** Given the row as sent: a newer status keeps it pending. */
  markStatusDone(m: MessageRow): Promise<void>;
  parkStatus(m: MessageRow, error: string): Promise<void>;
}

export interface Remote {
  upsertNode(n: NodePatch): Promise<RemoteResult>;
  insertPositions(rows: PositionUpload[]): Promise<RemoteResult>;
  insertAlerts(rows: AlertRow[]): Promise<RemoteResult>;
  resolveAlert(a: AlertRow): Promise<RemoteResult>;
  insertMessages(rows: MessageUpload[]): Promise<RemoteResult>;
  /** Its own update: an ignored duplicate never overwrites status (section 7). */
  updateMessageStatus(m: MessageRow): Promise<RemoteResult>;
}

export type RunResult = {
  ok: boolean;
  uploaded: number;
  parked: number;
  error?: string;
  /** Stopped because no answer came back (no internet, or the server is away), not by an error it sent. */
  unreachable?: boolean;
};

export const BATCH_SIZE = 100;

export function classify(error: RemoteError | null): Verdict {
  if (!error) return "done";
  const code = error.code ?? "";
  if (code === "23505") return "done";
  if (code === "23503") return "missingNode";
  if (code === "23514" || code === "42501" || code.startsWith("22")) return "park";
  // Network down, server error, or a key/auth problem (wrong or rotated key): nothing is
  // wrong with the row itself, so retry later instead of parking every pending row.
  const status = error.status ?? 0;
  if (status >= 500 || status === 401 || code === "" || code.startsWith("PGRST3")) return "retry";
  return "park";
}

// Fixed key order, so every row in a batch has the same keys. Never includes `id`.
function toUpload(p: LocalPosition, uploadedBy: string): PositionUpload {
  return {
    node_id: p.node_id,
    packet_id: p.packet_id,
    latitude: p.latitude,
    longitude: p.longitude,
    altitude_m: p.altitude_m,
    ground_speed: p.ground_speed,
    satellites: p.satellites,
    recorded_at: p.recorded_at,
    received_at: p.received_at,
    uploaded_by: uploadedBy,
    hop_count: p.hop_count,
    snr: p.snr,
    rssi: p.rssi,
  };
}

const stripChanged = ({ changed, ...n }: LocalNode): NodePatch => n;

const toAlertUpload = (a: AlertRow): AlertRow => ({
  node_id: a.node_id,
  raised_at: a.raised_at,
  resolved_at: a.resolved_at,
  threshold_minutes: a.threshold_minutes,
  raised_by: a.raised_by,
});

const toMessageUpload = (m: MessageRow, uploadedBy: string): MessageUpload => ({
  packet_id: m.packet_id,
  sender_node_id: m.sender_node_id,
  to_node_id: m.to_node_id,
  channel_index: m.channel_index,
  message_type: m.message_type,
  text: m.text,
  status: m.status,
  sent_at: m.sent_at,
  received_at: m.received_at,
  uploaded_by: uploadedBy,
});

/** One kind of row: how to read, send and settle it. */
type Queue<L, U> = {
  next(limit: number): Promise<L[]>;
  toUpload(item: L): U;
  insert(rows: U[]): Promise<RemoteResult>;
  markDone(items: L[], rows: U[]): Promise<void>;
  park(item: L, error: string): Promise<void>;
  /** Node IDs the row refers to, upserted again on 23503. */
  refs(row: U): string[];
  label(row: U): string;
};

export async function runUpload(
  store: SyncStore,
  remote: Remote,
  ownNodeId: string | undefined,
  log: (m: string) => void = () => {},
): Promise<RunResult> {
  const result: RunResult = { ok: true, uploaded: 0, parked: 0 };
  if (!ownNodeId) return result;
  const stop = (e: RemoteError | null): RunResult => ({
    ...result,
    ok: false,
    error: e?.message,
    unreachable: !e?.code && !e?.status,
  });

  // Step 1: nodes, through upsert_node.
  for (const node of await store.pendingNodes()) {
    const { error } = await remote.upsertNode(stripChanged(node));
    const v = classify(error);
    if (v === "retry") return stop(error);
    if (v === "done") await store.markNodeDone(node.nodeId, node.changed);
    else log(`Node ${node.nodeId} rejected: ${error?.message}`);
  }

  // Upserts the nodes a row refers to. Returns an error only when it is temporary.
  const upsertRefs = async (ids: string[]): Promise<RemoteError | null> => {
    for (const id of new Set(ids)) {
      const node = await store.getNode(id);
      if (!node) continue;
      const { error } = await remote.upsertNode(stripChanged(node));
      if (classify(error) === "retry") return error;
    }
    return null;
  };

  // Sends every pending row of one kind. Returns a temporary error to stop the run.
  const drain = async <L, U>(q: Queue<L, U>): Promise<RemoteError | null> => {
    // Settles one row given its first error.
    const settleRow = async (item: L, row: U, first: RemoteError | null) => {
      let error = first;
      let v = classify(error);
      if (v === "missingNode") {
        const refErr = await upsertRefs(q.refs(row));
        if (refErr) return refErr;
        error = (await q.insert([row])).error;
        v = classify(error);
        if (v === "missingNode") v = "park";
      }
      if (v === "retry") return error;
      if (v === "done") {
        await q.markDone([item], [row]);
        result.uploaded++;
      } else {
        const text = error?.message ?? "rejected";
        await q.park(item, text);
        result.parked++;
        log(`${q.label(row)} parked: ${text}`);
      }
      return null;
    };

    for (;;) {
      const batch = await q.next(BATCH_SIZE);
      if (batch.length === 0) return null;
      const rows = batch.map(q.toUpload);
      const { error } = await q.insert(rows);
      const v = classify(error);
      if (v === "done") {
        await q.markDone(batch, rows);
        result.uploaded += batch.length;
        continue;
      }
      if (v === "retry") return error;
      if (batch.length === 1) {
        const e = await settleRow(batch[0], rows[0], error);
        if (e) return e;
        continue;
      }
      for (let i = 0; i < batch.length; i++) {
        const single = (await q.insert([rows[i]])).error;
        const e = await settleRow(batch[i], rows[i], single);
        if (e) return e;
      }
    }
  };

  // Step 2: positions.
  const positionsErr = await drain<LocalPosition, PositionUpload>({
    next: (limit) => store.pendingPositions(limit),
    toUpload: (p) => toUpload(p, ownNodeId),
    insert: (rows) => remote.insertPositions(rows),
    markDone: (items) => store.markPositionsDone(items.map((p) => p.id)),
    park: (p, error) => store.parkPosition(p.id, error),
    refs: (row) => [row.node_id, row.uploaded_by],
    label: (row) => `Position ${row.node_id}/${row.packet_id}`,
  });
  if (positionsErr) return stop(positionsErr);

  // Step 3: messages.
  const messagesErr = await drain<MessageRow, MessageUpload>({
    next: (limit) => store.pendingMessages(limit),
    toUpload: (m) => toMessageUpload(m, ownNodeId),
    insert: (rows) => remote.insertMessages(rows),
    markDone: (items) => store.markMessagesDone(items),
    park: (m, error) => store.parkMessage(m, error),
    refs: (row) => [row.sender_node_id, ...(row.to_node_id ? [row.to_node_id] : []), row.uploaded_by],
    label: (row) => `Message ${row.sender_node_id}/${row.packet_id}`,
  });
  if (messagesErr) return stop(messagesErr);

  // Step 3b: status changes of messages uploaded before they changed (Phase 6).
  for (const m of await store.pendingStatusUpdates()) {
    const { error } = await remote.updateMessageStatus(m);
    const v = classify(error);
    if (v === "retry") return stop(error);
    if (v === "done") await store.markStatusDone(m);
    else {
      await store.parkStatus(m, error?.message ?? "rejected");
      log(`Status ${m.sender_node_id}/${m.packet_id} parked: ${error?.message}`);
    }
  }

  // Step 4: alerts, then resolves of alerts uploaded while still open.
  const alertsErr = await drain<AlertRow, AlertRow>({
    next: (limit) => store.pendingAlerts(limit),
    toUpload: toAlertUpload,
    insert: (rows) => remote.insertAlerts(rows),
    markDone: async (_items, rows) => {
      for (const row of rows) await store.markAlertDone(row);
    },
    park: (a, error) => store.parkAlert(a, error),
    refs: (row) => [row.node_id, row.raised_by],
    label: (row) => `Alert ${row.node_id}/${row.raised_at}`,
  });
  if (alertsErr) return stop(alertsErr);

  for (const a of await store.pendingResolves()) {
    const { error } = await remote.resolveAlert(a);
    const v = classify(error);
    if (v === "retry") return stop(error);
    if (v === "done") await store.markResolveDone(a);
    else {
      await store.parkResolve(a, error?.message ?? "rejected");
      log(`Resolve ${a.node_id}/${a.raised_at} parked: ${error?.message}`);
    }
  }
  return result;
}
