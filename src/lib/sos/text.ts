// SOS messages (Phase 5b-4): plain text on channel 0 with a tag, readable in the official
// Meshtastic app too. The hiker's node ID in brackets says which hiker each one is about.
// Pure, so Node's test runner can load it.

export type SosKind = "sos" | "received" | "coming" | "safe";
export type SosSubject = { name: string; nodeId: string };
export type Fix = { lat: number; lon: number };
export type ParsedSos = { kind: SosKind; nodeId: string; lat?: number; lon?: number; noResponse?: true };
/** `noResponse`: sent by the "Are you OK?" check, not by the hiker (5b-5). */
export type SosOptions = { noResponse?: boolean };

/** The app's cap on message text (the database allows 237). */
export const MAX_TEXT_BYTES = 200;

const TAG: Record<SosKind, string> = { sos: "SOS", received: "RECEIVED", coming: "COMING", safe: "SAFE" };
const KIND_OF: Record<string, SosKind> = { SOS: "sos", RECEIVED: "received", COMING: "coming", SAFE: "safe" };

export const byteLength = (s: string) => new TextEncoder().encode(s).length;

function build(kind: SosKind, who: string, fix?: Fix, opts?: SosOptions): string {
  switch (kind) {
    case "sos": {
      const what = opts?.noResponse ? "no response" : "needs help";
      return fix
        ? `[SOS] ${who} ${what} at ${fix.lat.toFixed(5)}, ${fix.lon.toFixed(5)}`
        : `[SOS] ${who} ${what}. Position unknown`;
    }
    case "received":
      return `[RECEIVED] Base got the SOS from ${who}`;
    case "coming":
      return `[COMING] Base is coming to ${who}`;
    case "safe":
      return `[SAFE] ${who} is safe`;
  }
}

export function sosText(kind: SosKind, subject: SosSubject, fix?: Fix, opts?: SosOptions): string {
  let name = Array.from(subject.name.trim() || subject.nodeId);
  for (;;) {
    const text = build(kind, `${name.join("")} (${subject.nodeId})`, fix, opts);
    if (byteLength(text) <= MAX_TEXT_BYTES || name.length === 0) return text;
    name = name.slice(0, -1);
  }
}

export function parseSos(text: string): ParsedSos | null {
  const tag = /^\[([A-Z]+)\] /.exec(text);
  const kind = tag ? KIND_OF[tag[1]] : undefined;
  if (!kind || TAG[kind] !== tag![1]) return null;
  // The last "(!xxxxxxxx)" is the node ID, whatever the name contains.
  const ids = [...text.matchAll(/\((![0-9a-f]{8})\)/g)];
  if (ids.length === 0) return null;
  const out: ParsedSos = { kind, nodeId: ids[ids.length - 1][1] };
  if (kind === "sos") {
    const at = / at (-?\d+(?:\.\d+)?), (-?\d+(?:\.\d+)?)$/.exec(text);
    if (at) {
      out.lat = Number(at[1]);
      out.lon = Number(at[2]);
    }
    if (/\) no response( at |\. Position unknown$)/.test(text)) out.noResponse = true;
  }
  return out;
}
