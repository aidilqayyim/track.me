// SOS messages as red lines in "Everyone", and the hiker-phone notice when another hiker's SOS
// starts or ends (Phase 6). Reads SOS rows only; the SOS code itself is untouched. Pure, so
// Node's test runner can load it.
import type { MessageRow } from "@/lib/sync/uploader";
import { parseSos, type ParsedSos } from "../sos/text.ts";

export type SosLine = {
  kind: "sos" | "received" | "coming" | "safe";
  nodeId: string;
  /** `sent_at` of the row that started this line. */
  at: string;
  /** SOS lines: how many [SOS] sends the episode had so far. 0 for the others. */
  sends: number;
  noResponse: boolean;
};

type Episode = { sos: SosLine; received: boolean; coming: boolean };

/** One line per stage of each hiker's episode, in time order. Rows in any order. */
export function sosLines(rows: MessageRow[]): SosLine[] {
  const sorted = rows.filter((r) => r.message_type === "sos").sort((a, b) => (a.sent_at < b.sent_at ? -1 : 1));
  const open = new Map<string, Episode>();
  const out: SosLine[] = [];
  for (const r of sorted) {
    const p = parseSos(r.text);
    if (!p) continue;
    const ep = open.get(p.nodeId);
    const line = (kind: SosLine["kind"]): SosLine => ({ kind, nodeId: p.nodeId, at: r.sent_at, sends: 0, noResponse: false });
    if (p.kind === "sos") {
      if (ep) {
        ep.sos.sends++;
      } else {
        const l = { ...line("sos"), sends: 1, noResponse: p.noResponse === true };
        open.set(p.nodeId, { sos: l, received: false, coming: false });
        out.push(l);
      }
    } else if (ep && p.kind === "received" && !ep.received) {
      ep.received = true;
      out.push(line("received"));
    } else if (ep && p.kind === "coming" && !ep.coming) {
      ep.coming = true;
      out.push(line("coming"));
    } else if (ep && p.kind === "safe") {
      open.delete(p.nodeId);
      out.push(line("safe"));
    }
  }
  return out;
}

/** `own`: the line is about this phone's own SOS, so it speaks to "you". */
export function sosLineText(l: SosLine, name: string, clock: string, own = false): string {
  if (own) {
    switch (l.kind) {
      case "sos": {
        const head = l.noResponse ? "⚠ No response, SOS sent for you" : "⚠ You sent SOS";
        return `${head}${l.sends > 1 ? ` · ${l.sends} sends` : ""} · ${clock}`;
      }
      case "received":
        return `Base got your SOS · ${clock}`;
      case "coming":
        return `Base is coming to you · ${clock}`;
      case "safe":
        return `You are safe · ${clock}`;
    }
  }
  switch (l.kind) {
    case "sos": {
      const head = l.noResponse ? `⚠ ${name} · no response, SOS sent` : `⚠ ${name} sent SOS`;
      return `${head}${l.sends > 1 ? ` · ${l.sends} sends` : ""} · ${clock}`;
    }
    case "received":
      return `Base got the SOS from ${name} · ${clock}`;
    case "coming":
      return `Base is coming to ${name} · ${clock}`;
    case "safe":
      return `${name} is safe · ${clock}`;
  }
}

export type SosNoticeState = Record<string, { open: boolean; atMs: number }>;

/** Hiker phones: whether a heard SOS message starts or ends another hiker's episode. */
export function sosNotice(
  s: SosNoticeState,
  p: ParsedSos,
  atMs: number,
  ownId: string,
): { state: SosNoticeState; notify: "start" | "safe" | null } {
  if (p.nodeId === ownId || (p.kind !== "sos" && p.kind !== "safe")) return { state: s, notify: null };
  const cur = s[p.nodeId];
  if (cur && atMs <= cur.atMs) return { state: s, notify: null };
  if (p.kind === "sos") {
    return { state: { ...s, [p.nodeId]: { open: true, atMs } }, notify: cur?.open ? null : "start" };
  }
  if (!cur?.open) return { state: s, notify: null };
  return { state: { ...s, [p.nodeId]: { open: false, atMs } }, notify: "safe" };
}
