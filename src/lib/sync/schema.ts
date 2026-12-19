// SQL for the local cache. Plain strings and parameter lists, so Node's test runner can
// check them against node:sqlite.
import type { NodePatch, PositionRow } from "@/lib/sync/rows";
import type { MessageRow } from "@/lib/sync/uploader";

/** Migration N sets PRAGMA user_version to N + 1. Phases 5 and 6 append their tables. */
export const MIGRATIONS = [
  `
  CREATE TABLE nodes (
    node_id TEXT PRIMARY KEY, node_num INTEGER NOT NULL,
    long_name TEXT, short_name TEXT, role TEXT, hw_model TEXT,
    battery_level INTEGER, last_heard_at TEXT,
    sync TEXT NOT NULL DEFAULT 'pending', changed INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE positions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    node_id TEXT NOT NULL, packet_id INTEGER NOT NULL,
    latitude REAL NOT NULL, longitude REAL NOT NULL,
    altitude_m REAL, ground_speed REAL, satellites INTEGER,
    recorded_at TEXT NOT NULL, received_at TEXT NOT NULL,
    hop_count INTEGER, snr REAL, rssi INTEGER,
    sync TEXT NOT NULL DEFAULT 'pending', error TEXT,
    UNIQUE (node_id, packet_id, recorded_at)
  );
  CREATE INDEX positions_sync ON positions (sync, id);
  CREATE INDEX nodes_sync ON nodes (sync);
  `,
  // Phase 5b-2: signal-loss alerts (upload queue), the Map's Log and saved app state.
  // resolve_sync: 'none' while open, 'pending' once resolved, 'done' when Supabase has it.
  `
  CREATE TABLE alerts (
    node_id TEXT NOT NULL, raised_at TEXT NOT NULL, resolved_at TEXT,
    threshold_minutes INTEGER NOT NULL, raised_by TEXT NOT NULL,
    sync TEXT NOT NULL DEFAULT 'pending', resolve_sync TEXT NOT NULL DEFAULT 'none', error TEXT,
    PRIMARY KEY (node_id, raised_at)
  );
  CREATE INDEX alerts_sync ON alerts (sync, resolve_sync);
  CREATE TABLE log_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, kind TEXT NOT NULL,
    node_id TEXT NOT NULL, minutes INTEGER NOT NULL, threshold INTEGER NOT NULL
  );
  CREATE INDEX log_entries_at ON log_entries (at);
  CREATE TABLE app_state (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `,
  // Phase 5b-4: messages sent or heard (only SOS messages for now), queued for upload.
  `
  CREATE TABLE messages (
    sender_node_id TEXT NOT NULL, packet_id INTEGER NOT NULL,
    to_node_id TEXT, channel_index INTEGER, message_type TEXT NOT NULL, text TEXT NOT NULL,
    status TEXT, sent_at TEXT NOT NULL, received_at TEXT,
    sync TEXT NOT NULL DEFAULT 'pending', error TEXT,
    PRIMARY KEY (sender_node_id, packet_id)
  );
  CREATE INDEX messages_sync ON messages (sync, sent_at);
  `,
  // Phase 6: chat. Own messages start with sync 'local' and upload only once the Heltec took
  // them. status_sync: 'pending' when the status changed after the row was uploaded.
  // hidden: "Delete from this phone" (the row still uploads; the app never deletes remotely).
  `
  ALTER TABLE messages ADD COLUMN status_sync TEXT NOT NULL DEFAULT 'none';
  ALTER TABLE messages ADD COLUMN ever_sent INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE messages ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0;
  CREATE INDEX messages_status_sync ON messages (sync, status_sync);
  `,
];

// Merges like upsert_node: a missing value keeps the stored one, last_heard_at only moves
// forward, and the row is touched (and marked pending) only when something really changes.
export const WRITE_NODE = `
INSERT INTO nodes (node_id, node_num, long_name, short_name, role, hw_model, battery_level, last_heard_at)
VALUES (?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT (node_id) DO UPDATE SET
  node_num      = excluded.node_num,
  long_name     = coalesce(excluded.long_name,     nodes.long_name),
  short_name    = coalesce(excluded.short_name,    nodes.short_name),
  role          = coalesce(excluded.role,          nodes.role),
  hw_model      = coalesce(excluded.hw_model,      nodes.hw_model),
  battery_level = coalesce(excluded.battery_level, nodes.battery_level),
  last_heard_at = CASE
    WHEN excluded.last_heard_at IS NULL THEN nodes.last_heard_at
    WHEN nodes.last_heard_at IS NULL OR excluded.last_heard_at > nodes.last_heard_at THEN excluded.last_heard_at
    ELSE nodes.last_heard_at END,
  sync    = 'pending',
  changed = nodes.changed + 1
WHERE excluded.node_num IS NOT nodes.node_num
   OR (excluded.long_name     IS NOT NULL AND excluded.long_name     IS NOT nodes.long_name)
   OR (excluded.short_name    IS NOT NULL AND excluded.short_name    IS NOT nodes.short_name)
   OR (excluded.role          IS NOT NULL AND excluded.role          IS NOT nodes.role)
   OR (excluded.hw_model      IS NOT NULL AND excluded.hw_model      IS NOT nodes.hw_model)
   OR (excluded.battery_level IS NOT NULL AND excluded.battery_level IS NOT nodes.battery_level)
   OR (excluded.last_heard_at IS NOT NULL
       AND (nodes.last_heard_at IS NULL OR excluded.last_heard_at > nodes.last_heard_at))
`;

export const INSERT_POSITION = `
INSERT OR IGNORE INTO positions
  (node_id, packet_id, latitude, longitude, altitude_m, ground_speed, satellites,
   recorded_at, received_at, hop_count, snr, rssi)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`;

export type SqlValue = string | number | null;

export const nodeParams = (p: NodePatch): SqlValue[] => [
  p.nodeId,
  p.nodeNum,
  p.longName ?? null,
  p.shortName ?? null,
  p.role ?? null,
  p.hwModel ?? null,
  p.batteryLevel ?? null,
  p.lastHeardAt ?? null,
];

export const positionParams = (p: PositionRow): SqlValue[] => [
  p.node_id,
  p.packet_id,
  p.latitude,
  p.longitude,
  p.altitude_m,
  p.ground_speed,
  p.satellites,
  p.recorded_at,
  p.received_at,
  p.hop_count,
  p.snr,
  p.rssi,
];

// Alerts: raised once per (node, raise time), resolved once, uploaded like positions.
export const INSERT_ALERT = `
INSERT OR IGNORE INTO alerts (node_id, raised_at, threshold_minutes, raised_by) VALUES (?, ?, ?, ?)
`;

export const RESOLVE_ALERT = `
UPDATE alerts SET resolved_at = ?, resolve_sync = 'pending'
WHERE node_id = ? AND raised_at = ? AND resolved_at IS NULL
`;

/** Params: the resolved_at that was uploaded (or null), node_id, raised_at. An upload that
 * carried the current resolve time needs no separate update; one that didn't still does. */
export const MARK_ALERT_DONE = `
UPDATE alerts SET sync = 'done',
  resolve_sync = CASE WHEN resolved_at IS NOT NULL AND resolved_at IS ? THEN 'done' ELSE resolve_sync END
WHERE node_id = ? AND raised_at = ?
`;

const ALERT_COLUMNS = "node_id, raised_at, resolved_at, threshold_minutes, raised_by";

export const PENDING_ALERTS = `SELECT ${ALERT_COLUMNS} FROM alerts WHERE sync = 'pending' ORDER BY raised_at LIMIT ?`;

export const PENDING_RESOLVES = `
SELECT ${ALERT_COLUMNS} FROM alerts WHERE sync = 'done' AND resolve_sync = 'pending' ORDER BY raised_at
`;

export const INSERT_LOG = `
INSERT INTO log_entries (at, kind, node_id, minutes, threshold) VALUES (?, ?, ?, ?, ?)
`;

export const SELECT_LOG_SINCE = `
SELECT id, at, kind, node_id AS nodeId, minutes, threshold FROM log_entries
WHERE at >= ? ORDER BY at DESC, id DESC LIMIT 200
`;

// Messages: stored once per (sender, packet ID), so a replayed or repeated packet is ignored.
const MESSAGE_COLUMNS =
  "packet_id, sender_node_id, to_node_id, channel_index, message_type, text, status, sent_at, received_at";

export const INSERT_MESSAGE = `INSERT OR IGNORE INTO messages (${MESSAGE_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`;

export const PENDING_MESSAGES = `SELECT ${MESSAGE_COLUMNS} FROM messages WHERE sync = 'pending' ORDER BY sent_at LIMIT ?`;

export const messageParams = (m: MessageRow): SqlValue[] => [
  m.packet_id,
  m.sender_node_id,
  m.to_node_id,
  m.channel_index,
  m.message_type,
  m.text,
  m.status,
  m.sent_at,
  m.received_at,
];

// Phase 6: chat. Param order is given on each; `sender, packet` always means
// (sender_node_id, packet_id).

/** Params: messageParams. Stays on the phone until MARK_HANDED. */
export const INSERT_OWN_MESSAGE = `INSERT OR IGNORE INTO messages (${MESSAGE_COLUMNS}, sync) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'local')`;

/** Params: sender, packet. The Heltec took it: queued for upload, and "sent" unless a routing
 * reply already gave it a status (SET_ACK_STATUS can land first). */
export const MARK_HANDED = `
UPDATE messages SET status = CASE WHEN status = 'pending' THEN 'sent' ELSE status END, ever_sent = 1,
  sync = CASE WHEN sync = 'local' THEN 'pending' ELSE sync END
WHERE sender_node_id = ? AND packet_id = ?
`;

/** Params: status, sender, packet. Never changes a delivered message. A row already uploaded
 * needs a separate status update. */
export const SET_OWN_STATUS = `
UPDATE messages SET status = ?,
  status_sync = CASE WHEN sync = 'done' THEN 'pending' ELSE status_sync END
WHERE sender_node_id = ? AND packet_id = ? AND status IS NOT 'delivered'
`;

/** Params: sent_at, sender, packet. Only a message that never left the phone. */
export const REQUEUE_UNSENT = `
UPDATE messages SET status = 'pending', sent_at = ?
WHERE sender_node_id = ? AND packet_id = ? AND ever_sent = 0
`;

/** Params: sender, packet. */
export const HIDE_MESSAGE = "UPDATE messages SET hidden = 1 WHERE sender_node_id = ? AND packet_id = ?";

/** Params: since (ISO). The newest 2000 visible messages, chat and SOS, oldest first. */
export const CHAT_ROWS_SINCE = `
SELECT * FROM (
  SELECT ${MESSAGE_COLUMNS}, ever_sent, rowid AS row_order FROM messages
  WHERE hidden = 0 AND sent_at >= ? ORDER BY sent_at DESC, rowid DESC LIMIT 2000
) ORDER BY sent_at, row_order
`;

/** Params: the uploaded status, sender, packet. An own chat message always sends its status as
 * its own update: another phone may have uploaded its copy (status null) first, and then the
 * ignored insert never set ours (DATABASE_SQL.md section 7). Other rows: only if the status
 * changed while the upload was in flight. */
export const MARK_MESSAGE_DONE = `
UPDATE messages SET sync = 'done',
  status_sync = CASE
    WHEN message_type = 'chat' AND status IS NOT NULL THEN 'pending'
    WHEN status IS ? THEN status_sync
    ELSE 'pending' END
WHERE sender_node_id = ? AND packet_id = ?
`;

export const PENDING_STATUS_UPDATES = `
SELECT ${MESSAGE_COLUMNS} FROM messages WHERE sync = 'done' AND status_sync = 'pending' ORDER BY sent_at
`;

/** Params: the status that was sent, sender, packet. A newer status keeps it pending. */
export const MARK_STATUS_DONE = `
UPDATE messages SET status_sync = CASE WHEN status IS ? THEN 'done' ELSE status_sync END
WHERE sender_node_id = ? AND packet_id = ?
`;

/** Params: status, sender, packet. A routing reply from the Heltec: it proves the Heltec took
 * the message, so it is also marked sent-out and queued for upload (whichever comes first, this
 * or MARK_HANDED). Never changes a delivered message. */
export const SET_ACK_STATUS = `
UPDATE messages SET status = ?, ever_sent = 1,
  sync = CASE WHEN sync = 'local' THEN 'pending' ELSE sync END,
  status_sync = CASE WHEN sync = 'done' THEN 'pending' ELSE status_sync END
WHERE sender_node_id = ? AND packet_id = ? AND status IS NOT 'delivered'
`;

/** Params: own node ID, since (ISO). This phone's chat messages still waiting for the Heltec. */
export const OWN_WAITING = `
SELECT ${MESSAGE_COLUMNS}, ever_sent FROM messages
WHERE sender_node_id = ? AND message_type = 'chat' AND status = 'pending' AND sent_at >= ?
ORDER BY sent_at, rowid
`;

/** Params: sender, packet. One own message, for a routing reply. */
export const GET_OWN_MESSAGE = `SELECT ${MESSAGE_COLUMNS}, ever_sent FROM messages WHERE sender_node_id = ? AND packet_id = ?`;
