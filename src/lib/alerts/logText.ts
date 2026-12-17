// Wording for the Map's Log. Pure, so it can be tested.

export type LogKind = "silent" | "raised" | "heard" | "stopped";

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
  }
}

/** Added to the newest line of a silence that is still going on. */
export function liveSuffix(minutes: number, threshold: number): string {
  return minutes <= threshold ? ` · now ${minutes}/${threshold}` : ` · now ${minutes} min`;
}

/** Silent and alert lines newer than `seenId`, the newest line seen when the Log was last open. */
export function countUnread(entries: LogEntry[], seenId: number): number {
  return entries.filter((e) => e.id > seenId && (e.kind === "silent" || e.kind === "raised")).length;
}
