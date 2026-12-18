// Wording for the Map's Log. Pure, so it can be tested.

export type LogKind =
  | "silent"
  | "raised"
  | "heard"
  | "stopped"
  // SOS on the base (5b-4).
  | "sos"
  | "coming"
  | "safe"
  // SOS on the hiker's own phone.
  | "sos-sent"
  | "sos-reached"
  | "sos-coming"
  | "sos-safe"
  // "Are you OK?" (5b-5): the base's line for an SOS the check sent, and the hiker's own lines.
  | "sos-noresponse"
  | "ok-answered"
  | "ok-noresponse";

/** Lines that light the unread dot on the Log button. */
const UNREAD_KINDS: ReadonlySet<LogKind> = new Set<LogKind>([
  "silent",
  "raised",
  "sos",
  "sos-reached",
  "sos-coming",
  "sos-noresponse",
]);

/** One saved Log line. `minutes` is the milestone, the threshold, or how long it was silent. */
export type LogEntry = {
  id: number;
  at: string;
  kind: LogKind;
  nodeId: string;
  minutes: number;
  threshold: number;
};

export function logLine(e: LogEntry, name: string): string {
  switch (e.kind) {
    case "silent":
      return `${name} silent ${e.minutes}/${e.threshold} min`;
    case "raised":
      return `${name} silent ${e.threshold}/${e.threshold} min · alert raised`;
    case "heard":
      return `${name} heard again after ${e.minutes} min`;
    case "stopped":
      return `${name} checked in · stopped watching`;
    case "sos":
      return `${name} sent SOS`;
    case "coming":
      return `I'm coming sent to ${name}`;
    case "safe":
      return `${name} is safe`;
    case "sos-sent":
      return "You sent SOS";
    case "sos-reached":
      return "SOS reached base station";
    case "sos-coming":
      return "Base responded · help is coming";
    case "sos-safe":
      return "You marked yourself safe";
    case "sos-noresponse":
      return `${name} sent SOS · no response from hiker`;
    case "ok-answered":
      return "Are you OK? · answered";
    case "ok-noresponse":
      return "No response · SOS sent";
  }
}

/** Added to the newest line of a silence that is still going on. */
export function liveSuffix(minutes: number, threshold: number): string {
  return minutes <= threshold ? ` · now ${minutes}/${threshold}` : ` · now ${minutes} min`;
}

/** Silent, alert and SOS lines newer than `seenId`, the newest line seen when the Log was last open. */
export function countUnread(entries: LogEntry[], seenId: number): number {
  return entries.filter((e) => e.id > seenId && UNREAD_KINDS.has(e.kind)).length;
}

