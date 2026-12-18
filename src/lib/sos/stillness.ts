// The "Are you OK?" check (Phase 5b-5). Pure, so Node's test runner can load it.
// A hiker counts as not moving when the average of their first 5 minutes of GPS fixes in the
// window and the average of the last 5 minutes are less than 50 m apart. Single fixes wobble
// too much for this (docs/NO_MOVEMENT_THRESHOLD.md).

export const MOVE_THRESHOLD_M = 50;
export const AVERAGE_MS = 5 * 60_000;
export const COUNTDOWN_MS = 60_000;
export const DEFAULT_CHECK_MIN = 15;
// The window must hold two separate 5-minute averages: at 5 minutes they would be the same
// readings, always 0 m apart (user chose a 10-minute minimum, 2026-12-18).
export const MIN_CHECK_MIN = 10;
export const MAX_CHECK_MIN = 60;
export const PAUSE_MS = 60 * 60_000;

export type Fix = { atMs: number; lat: number; lon: number };

/** `resetMs`: when the current window started. `askedMs`: "Are you OK?" is showing. */
export type CheckState = { resetMs: number; askedMs?: number; pausedUntilMs?: number };
export type TickResult = { state: CheckState; action?: "ask" | "sendSos" };

export const clampMinutes = (m: number) => Math.min(MAX_CHECK_MIN, Math.max(MIN_CHECK_MIN, Math.round(m)));

function metres(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const r = Math.PI / 180;
  const x = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r);
  const y = (b.lat - a.lat) * r;
  return Math.hypot(x, y) * 6_371_000;
}

const average = (fs: Fix[]) => ({
  lat: fs.reduce((s, f) => s + f.lat, 0) / fs.length,
  lon: fs.reduce((s, f) => s + f.lon, 0) / fs.length,
});

/** True if not moved over the window ending now, false if moved, null if there aren't fixes at
 * both ends of the window (no GPS fix, or the Heltec isn't connected). */
export function isStill(fixes: Fix[], nowMs: number, windowMs: number): boolean | null {
  const start = nowMs - windowMs;
  const first = fixes.filter((f) => f.atMs >= start && f.atMs <= start + AVERAGE_MS);
  const last = fixes.filter((f) => f.atMs >= nowMs - AVERAGE_MS && f.atMs <= nowMs);
  if (first.length === 0 || last.length === 0) return null;
  return metres(average(first), average(last)) < MOVE_THRESHOLD_M;
}

export function pruneFixes(fixes: Fix[], nowMs: number, windowMs: number): Fix[] {
  return fixes.filter((f) => f.atMs >= nowMs - windowMs);
}

export const startCheck = (nowMs: number): CheckState => ({ resetMs: nowMs });
export const answerOk = (_s: CheckState, nowMs: number): CheckState => ({ resetMs: nowMs });
export const pause = (_s: CheckState, nowMs: number, ms: number): CheckState => ({
  resetMs: nowMs,
  pausedUntilMs: nowMs + ms,
});

export function tick(state: CheckState, nowMs: number, fixes: Fix[], windowMs: number, sosActive: boolean): TickResult {
  if (state.pausedUntilMs !== undefined) {
    if (nowMs < state.pausedUntilMs) return { state };
    state = { resetMs: state.pausedUntilMs };
  }
  if (sosActive) return { state: { resetMs: nowMs } };
  if (state.askedMs !== undefined) {
    return nowMs - state.askedMs >= COUNTDOWN_MS ? { state: { resetMs: nowMs }, action: "sendSos" } : { state };
  }
  if (nowMs - state.resetMs >= windowMs && isStill(fixes, nowMs, windowMs) === true) {
    return { state: { ...state, askedMs: nowMs }, action: "ask" };
  }
  return { state };
}
