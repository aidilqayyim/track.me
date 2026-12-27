// Wording for the device bar at the top of every tab. Pure, so it can be tested.
// On the base, the signal-loss watch can't hear anyone while its own device is disconnected,
// so the bar also says alerts are paused.

export type BarTone = "warn" | "danger";
export type BarText = { text: string; tone: BarTone };

const STATE: Record<string, string> = {
  connecting: "Connecting…",
  syncing: "Syncing device…",
  reconnecting: "Reconnecting…",
};

/** The connection state in words, for the bar and the Connect page. */
export function connectionStateText(status: string): string {
  return STATE[status] ?? status;
}

export function connectionBarText(status: string, error: string | undefined, isBase: boolean): BarText | null {
  // Connecting shows on the Connect page only (user, 2026-12-28). A lost link stays "reconnecting".
  if (status === "ready" || status === "connecting" || status === "syncing") return null;
  const paused = isBase ? " · alerts paused" : "";
  if (status === "error") return { text: `${error ?? "Device error"}${paused}`, tone: "danger" };
  if (status === "idle") return isBase ? { text: "Not connected to your device · alerts paused", tone: "warn" } : null;
  return { text: `${connectionStateText(status)}${paused}`, tone: "warn" };
}
