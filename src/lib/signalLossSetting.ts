// The base's signal-loss alert time (set in Settings since 2026-12-18). Pure, so it can be tested.
import type { SavedPairing } from "./pairingStore";

export const DEFAULT_THRESHOLD = 10;
export const MIN_THRESHOLD = 1;
export const MAX_THRESHOLD = 120;

/** Whole minutes from 1 to 120, or null. */
export function parseThreshold(text: string): number | null {
  const t = text.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n >= MIN_THRESHOLD && n <= MAX_THRESHOLD ? n : null;
}

/** Changes only the minutes. The pairing time stays, so the trip (Log, chat, silence counts) goes on. */
export function withThreshold(p: SavedPairing, minutes: number): SavedPairing {
  return { ...p, thresholdMinutes: minutes };
}
