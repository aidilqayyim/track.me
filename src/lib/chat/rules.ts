// Chat rules (Phase 6): what can be sent, when a waiting message is too old, what an ack means,
// and the quick replies. Pure, so Node's test runner can load it.
import type { Role } from "@/lib/pairingStore";
import { BROADCAST } from "../mesh/textMessage.ts";
import { MAX_TEXT_BYTES, byteLength } from "../sos/text.ts";

/** Wait between two sends from this phone. */
export const SEND_GAP_MS = 5000;
/** A message still waiting for the Heltec this long after it was written fails instead. */
export const EXPIRE_MS = 600_000;
/** The byte counter shows from here. */
export const COUNTER_FROM = 180;

/** Tags the SOS code owns: a chat line must never start with one. */
const SOS_TAGS = ["[SOS] ", "[RECEIVED] ", "[COMING] ", "[SAFE] "];

export type TextCheck = { bytes: number; canSend: boolean; showCounter: boolean; hint?: string };

export function checkText(text: string): TextCheck {
  const bytes = byteLength(text);
  const out: TextCheck = { bytes, canSend: text.trim() !== "" && bytes <= MAX_TEXT_BYTES, showCounter: bytes >= COUNTER_FROM };
  const tag = SOS_TAGS.find((t) => text.startsWith(t));
  if (tag) {
    out.canSend = false;
    out.hint = `Can't start with ${tag.trim()}`;
  }
  return out;
}

/** The text length at which the message box went from one line to its taller layout, or null while
 * it's on one line. The taller layout gives the text more width, so text that wrapped can fit on one
 * line there: it only goes back once the text is shorter than where it wrapped, or it would flip
 * back and forth. */
export function wrapLength(prev: number | null, text: string, lines: number): number | null {
  if (text === "") return null;
  if (lines > 1 || text.includes("\n")) return prev ?? text.length;
  return prev !== null && text.length >= prev ? prev : null;
}

export function isStale(sentAtIso: string, nowMs: number): boolean {
  return nowMs - Date.parse(sentAtIso) >= EXPIRE_MS;
}

export type Status = "pending" | "sent" | "delivered" | "failed";

/** The status a routing reply gives one of our messages, or null for no change. */
export function statusFromAck(current: Status | null, to: number, ack: { from: number; errorReason: number }): Status | null {
  if (current === "delivered") return null;
  if (ack.errorReason !== 0) return "failed";
  if (to >>> 0 === BROADCAST) return "delivered";
  if (ack.from >>> 0 === to >>> 0) return "delivered";
  return null;
}

export const QUICK_REPLIES: Record<Role, string[]> = {
  hiker: ["OK, all good", "On my way", "Wait for me", "Taking a break", "Reached the checkpoint", "Need water", "Lost the trail"],
  base: ["All OK?", "Where are you?", "Come back to base", "Stay where you are", "Help is coming", "Weather turning, head back"],
};

export const newPacketId = () => Math.floor(Math.random() * 0xfffffffe) + 1;
