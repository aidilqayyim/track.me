// Emergency (SOS) state on both phones (Phase 5b-4). Pure, so Node's test runner can load it.
// The hiker resends every 30 s until "I'm safe"; the base keeps one open SOS per hiker.

export const RESEND_MS = 30_000;

/** Hiker side: "sending" until the base's receipt, then "received", then "coming". */
export type HikerPhase = "sending" | "received" | "coming";
export type HikerSos = {
  startedMs: number;
  lastSentMs: number;
  phase: HikerPhase;
  sends: number;
  /** Sent by the "Are you OK?" check (5b-5): every resend says "no response". */
  noResponse?: boolean;
};

const RANK: Record<HikerPhase, number> = { sending: 0, received: 1, coming: 2 };

export function startSos(nowMs: number, noResponse = false): HikerSos {
  return { startedMs: nowMs, lastSentMs: nowMs, phase: "sending", sends: 1, ...(noResponse ? { noResponse } : {}) };
}

export function dueToResend(s: HikerSos | null, nowMs: number): boolean {
  return s !== null && nowMs - s.lastSentMs >= RESEND_MS;
}

export function noteSent(s: HikerSos, nowMs: number): HikerSos {
  return { ...s, lastSentMs: nowMs, sends: s.sends + 1 };
}

/** The base's reply. The status only moves forward. */
export function onBaseReply(s: HikerSos | null, kind: "received" | "coming"): HikerSos | null {
  if (!s || RANK[kind] <= RANK[s.phase]) return s;
  return { ...s, phase: kind };
}

/** Base side. */
export type BaseSos = {
  nodeId: string;
  firstMs: number;
  lastMs: number;
  lat?: number;
  lon?: number;
  /** The base has tapped "I'm coming". */
  coming: boolean;
  sends: number;
  /** Sent by the hiker's "Are you OK?" check, not by the hiker. */
  noResponse?: boolean;
};
export type BaseSosState = {
  open: Record<string, BaseSos>;
  /** When each hiker last said it was safe, so a late copy of an old SOS doesn't reopen it. */
  safeAt: Record<string, number>;
};

export function onSosHeard(
  state: BaseSosState,
  nodeId: string,
  atMs: number,
  fix?: { lat: number; lon: number },
  noResponse = false,
): { state: BaseSosState; isNew: boolean } {
  const safe = state.safeAt[nodeId];
  if (safe !== undefined && atMs <= safe) return { state, isNew: false };
  const prev = state.open[nodeId];
  const entry: BaseSos = prev
    ? { ...prev, lastMs: Math.max(prev.lastMs, atMs), sends: prev.sends + 1 }
    : { nodeId, firstMs: atMs, lastMs: atMs, coming: false, sends: 1 };
  if (fix) {
    entry.lat = fix.lat;
    entry.lon = fix.lon;
  }
  const ordered: BaseSos = {
    nodeId: entry.nodeId,
    firstMs: entry.firstMs,
    lastMs: entry.lastMs,
    ...(entry.lat !== undefined ? { lat: entry.lat, lon: entry.lon } : {}),
    coming: entry.coming,
    sends: entry.sends,
    ...(prev?.noResponse || noResponse ? { noResponse: true } : {}),
  };
  return { state: { ...state, open: { ...state.open, [nodeId]: ordered } }, isNew: !prev };
}

export function onSafeHeard(state: BaseSosState, nodeId: string, atMs: number): { state: BaseSosState; wasOpen: boolean } {
  const wasOpen = nodeId in state.open;
  const { [nodeId]: _closed, ...open } = state.open;
  return { state: { open, safeAt: { ...state.safeAt, [nodeId]: atMs } }, wasOpen };
}

export function markComing(state: BaseSosState, nodeId: string): BaseSosState {
  const e = state.open[nodeId];
  if (!e || e.coming) return state;
  return { ...state, open: { ...state.open, [nodeId]: { ...e, coming: true } } };
}

/** The base's automatic answer to each SOS it hears. */
export function replyFor(e: BaseSos): "received" | "coming" {
  return e.coming ? "coming" : "received";
}
