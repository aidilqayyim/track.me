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
