// Chat rows → the conversation list (Phase 6): "Everyone" and one per person,
// the newest message first.
// Pure, so Node's test runner can load it.
import type { MessageRow } from "@/lib/sync/uploader";

/** "everyone" for channel 0, otherwise the other person's node ID. */
export type ConvKey = string;
export const EVERYONE: ConvKey = "everyone";

export type Conversation = { key: ConvKey; last: MessageRow | null; unread: number };

export function convKeyOf(m: MessageRow, ownId: string): ConvKey {
  if (m.message_type === "sos" || m.to_node_id === null) return EVERYONE;
  return m.sender_node_id === ownId ? m.to_node_id : m.sender_node_id;
}

const touchesDeleted = (m: MessageRow) =>
  m.sender_node_id.startsWith("deleted_") || (m.to_node_id?.startsWith("deleted_") ?? false);

/** Rows in any order. `lastRead`: per conversation, the newest `sent_at` already seen. */
export function buildConversations(rows: MessageRow[], ownId: string, lastRead: Record<string, string>): Conversation[] {
  const byKey = new Map<ConvKey, Conversation>([[EVERYONE, { key: EVERYONE, last: null, unread: 0 }]]);
  for (const m of rows) {
    if (touchesDeleted(m)) continue;
    const key = convKeyOf(m, ownId);
    const c = byKey.get(key) ?? { key, last: null, unread: 0 };
    if (!c.last || m.sent_at >= c.last.sent_at) c.last = m;
    if (m.sender_node_id !== ownId && m.sent_at > (lastRead[key] ?? "")) c.unread++;
    byKey.set(key, c);
  }
  // "Everyone" with no messages goes last.
  const at = (c: Conversation) => c.last?.sent_at ?? "";
  return [...byKey.values()].sort((a, b) => (at(a) === at(b) ? 0 : at(b) > at(a) ? 1 : -1));
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayStart = (ms: number) => {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

/** The pill between days: "Today", "Yesterday", or "18 Dec", in the phone's local time. */
export function dayLabel(iso: string, nowMs: number): string {
  const ms = Date.parse(iso);
  const today = dayStart(nowMs);
  const day = dayStart(ms);
  if (day === today) return "Today";
  if (day === dayStart(today - 12 * 3600_000)) return "Yesterday";
  const d = new Date(ms);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}
