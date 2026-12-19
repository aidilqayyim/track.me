// Heard text → chat row (Phase 6). SOS texts are left to the SOS code. Pure, so Node's test
// runner can load it.
import type { MessageRow } from "@/lib/sync/uploader";
import { BROADCAST, type HeardText } from "../mesh/textMessage.ts";
import { parseSos } from "../sos/text.ts";

/** The row to store for a heard text, or null if the chat doesn't show it. */
export function incomingRow(
  t: HeardText,
  own: { id: string; num: number },
  pairedAtMs: number,
  nowMs: number,
): MessageRow | null {
  if (parseSos(t.text)) return null;
  if (t.fromId === own.id) return null;
  const toAll = t.to >>> 0 === BROADCAST;
  if (toAll ? t.channel !== 0 : t.to >>> 0 !== own.num >>> 0) return null;
  const atMs = t.rxTime ? t.rxTime * 1000 : nowMs;
  if (atMs < pairedAtMs) return null;
  const at = new Date(atMs).toISOString();
  return {
    packet_id: t.packetId,
    sender_node_id: t.fromId,
    to_node_id: toAll ? null : own.id,
    channel_index: toAll ? 0 : null,
    message_type: "chat",
    text: t.text,
    status: null,
    sent_at: at,
    received_at: at,
  };
}
