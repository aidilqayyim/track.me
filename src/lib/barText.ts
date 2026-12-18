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

export function connectionBarText(status: string, error: string | undefined, isBase: boolean): BarText | null {
  if (status === "ready") return null;
  const paused = isBase ? " · alerts paused" : "";
  if (status === "error") return { text: `${error ?? "Device error"}${paused}`, tone: "danger" };
  if (status === "idle") return isBase ? { text: "Not connected to your device · alerts paused", tone: "warn" } : null;
  return { text: `${STATE[status] ?? status}${paused}`, tone: "warn" };
}
