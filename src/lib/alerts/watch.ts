// Signal-loss watch on the base (Phase 5b-2). Pure, so Node's test runner can load it.
// Silence is the time since a node's last position. A Log line every minute up to the threshold
// (default 10); the last one raises the alert. A new position ends the silence.

/** A broadcast a few seconds late isn't a miss. */
export const GRACE_MS = 30_000;
/** After the base's own Heltec reconnects, wait for it to replay what it heard meanwhile. */
export const RESUME_DELAY_MS = 60_000;

const MIN = 60_000;

export type WatchNode = {
  lastPositionMs: number;
  /** Milestones (minutes) already logged in the current silence. */
  logged: number[];
  /** When this silence raised its alert. */
  alertRaisedMs?: number;
};

/** By node ID, e.g. "!a35af074". */
export type WatchState = Record<string, WatchNode>;

export type WatchEvent =
  | { kind: "silent"; nodeId: string; minutes: number; threshold: number; atMs: number }
  | { kind: "raised"; nodeId: string; threshold: number; atMs: number; lastPositionMs: number }
  | { kind: "heard"; nodeId: string; silentMinutes: number; atMs: number; alertRaisedMs?: number };

export type WatchResult = { state: WatchState; events: WatchEvent[] };

export function milestones(threshold: number): number[] {
  return Array.from({ length: Math.max(1, Math.floor(threshold)) }, (_, i) => i + 1);
}

/** A position from the node, received at `atMs`. */
export function notePosition(state: WatchState, nodeId: string, atMs: number): WatchResult {
  const prev = state[nodeId];
  if (prev && atMs <= prev.lastPositionMs) return { state, events: [] };
  const events: WatchEvent[] = [];
  if (prev && prev.logged.length > 0) {
    events.push({
      kind: "heard",
      nodeId,
      silentMinutes: Math.floor((atMs - prev.lastPositionMs) / MIN),
      atMs,
      ...(prev.alertRaisedMs !== undefined ? { alertRaisedMs: prev.alertRaisedMs } : {}),
    });
  }
  return { state: { ...state, [nodeId]: { lastPositionMs: atMs, logged: [] } }, events };
}

/** Logs the milestones each silent node has passed. After a pause, only the highest. */
export function checkSilence(state: WatchState, nowMs: number, threshold: number): WatchResult {
  const events: WatchEvent[] = [];
  let next = state;
  for (const [nodeId, node] of Object.entries(state)) {
    const silentMs = nowMs - node.lastPositionMs;
    const passed = milestones(threshold).filter((m) => silentMs >= m * MIN + GRACE_MS);
    const fresh = passed.filter((m) => !node.logged.includes(m));
    if (fresh.length === 0) continue;
    const top = fresh[fresh.length - 1];
    const updated: WatchNode = { ...node, logged: [...new Set([...node.logged, ...passed])].sort((a, b) => a - b) };
    if (top === threshold) {
      updated.alertRaisedMs = nowMs;
      events.push({ kind: "raised", nodeId, threshold, atMs: nowMs, lastPositionMs: node.lastPositionMs });
    } else {
      events.push({ kind: "silent", nodeId, minutes: top, threshold, atMs: nowMs });
    }
    next = { ...next, [nodeId]: updated };
  }
  return { state: next, events };
}

/** "Stop watching" on the base: the node is dropped until it sends a position again, and is
 * then watched from scratch. */
export function unwatch(state: WatchState, nodeId: string): WatchState {
  if (!(nodeId in state)) return state;
  const { [nodeId]: _gone, ...rest } = state;
  return rest;
}

/** An alert's resolve time: when the node was heard, but never before the alert was raised. */
export function resolvedAtFor(raisedMs: number, heardMs: number): number {
  return Math.max(raisedMs, heardMs);
}

/** Silence is checked only once the base's own Heltec has been connected for a minute. */
export function canCheck(readySinceMs: number | null, nowMs: number): boolean {
  return readySinceMs !== null && nowMs - readySinceMs >= RESUME_DELAY_MS;
}

export function silentMinutes(node: WatchNode | undefined, nowMs: number): number {
  return node ? Math.floor((nowMs - node.lastPositionMs) / MIN) : 0;
}

/** How the Map draws a node: "silent" from 1/threshold ("Reconnecting…"), "lost" once its alert is raised. */
export type Stage = "ok" | "silent" | "lost";

export function stageOf(node: WatchNode | undefined): Stage {
  if (!node || node.logged.length === 0) return "ok";
  return node.alertRaisedMs !== undefined ? "lost" : "silent";
}
