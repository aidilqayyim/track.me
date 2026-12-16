// Upload queue (DATABASE_SQL.md section 7): nodes first, then positions in batches,
// row-by-row retry on a failed batch, and one action per error code.
// Imports types only, so Node's test runner can load it.
import type { NodePatch, PositionRow } from "@/lib/sync/rows";

export type RemoteError = { code?: string; status?: number; message: string };
export type RemoteResult = { error: RemoteError | null };
export type Verdict = "done" | "missingNode" | "park" | "retry";

export type LocalNode = NodePatch & { changed: number };
export type LocalPosition = PositionRow & { id: number };
export type PositionUpload = PositionRow & { uploaded_by: string };

export interface SyncStore {
  pendingNodes(): Promise<LocalNode[]>;
  getNode(nodeId: string): Promise<LocalNode | null>;
  markNodeDone(nodeId: string, changed: number): Promise<void>;
  pendingPositions(limit: number): Promise<LocalPosition[]>;
  markPositionsDone(ids: number[]): Promise<void>;
  parkPosition(id: number, error: string): Promise<void>;
}

export interface Remote {
  upsertNode(n: NodePatch): Promise<RemoteResult>;
  insertPositions(rows: PositionUpload[]): Promise<RemoteResult>;
}

export type RunResult = { ok: boolean; uploaded: number; parked: number; error?: string };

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

export async function runUpload(
  store: SyncStore,
  remote: Remote,
  ownNodeId: string | undefined,
  log: (m: string) => void = () => {},
): Promise<RunResult> {
  const result: RunResult = { ok: true, uploaded: 0, parked: 0 };
  if (!ownNodeId) return result;
  const stop = (e: RemoteError | null): RunResult => ({ ...result, ok: false, error: e?.message });

  // Step 1: nodes, through upsert_node.
  for (const node of await store.pendingNodes()) {
    const { error } = await remote.upsertNode(stripChanged(node));
    const v = classify(error);
    if (v === "retry") return stop(error);
    if (v === "done") await store.markNodeDone(node.nodeId, node.changed);
    else log(`Node ${node.nodeId} rejected: ${error?.message}`);
  }

  // Upserts the nodes a row refers to. Returns an error only when it is temporary.
  const upsertRefs = async (row: PositionUpload): Promise<RemoteError | null> => {
    for (const id of new Set([row.node_id, row.uploaded_by])) {
      const node = await store.getNode(id);
      if (!node) continue;
      const { error } = await remote.upsertNode(stripChanged(node));
      if (classify(error) === "retry") return error;
    }
    return null;
  };

  // Settles one row given its first error. Returns a temporary error to stop the run.
  const settleRow = async (p: LocalPosition, row: PositionUpload, first: RemoteError | null) => {
    let error = first;
    let v = classify(error);
    if (v === "missingNode") {
      const refErr = await upsertRefs(row);
      if (refErr) return refErr;
      error = (await remote.insertPositions([row])).error;
      v = classify(error);
      if (v === "missingNode") v = "park";
    }
    if (v === "retry") return error;
    if (v === "done") {
      await store.markPositionsDone([p.id]);
      result.uploaded++;
    } else {
      const text = error?.message ?? "rejected";
      await store.parkPosition(p.id, text);
      result.parked++;
      log(`Position ${row.node_id}/${row.packet_id} parked: ${text}`);
    }
    return null;
  };

  // Step 2: positions in batches.
  for (;;) {
    const batch = await store.pendingPositions(BATCH_SIZE);
    if (batch.length === 0) return result;
    const rows = batch.map((p) => toUpload(p, ownNodeId));
    const { error } = await remote.insertPositions(rows);
    const v = classify(error);
    if (v === "done") {
      await store.markPositionsDone(batch.map((p) => p.id));
      result.uploaded += batch.length;
      continue;
    }
    if (v === "retry") return stop(error);
    if (batch.length === 1) {
      const e = await settleRow(batch[0], rows[0], error);
      if (e) return stop(e);
      continue;
    }
    for (let i = 0; i < batch.length; i++) {
      const single = (await remote.insertPositions([rows[i]])).error;
      const e = await settleRow(batch[i], rows[i], single);
      if (e) return stop(e);
    }
  }
}
