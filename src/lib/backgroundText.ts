// Text for the "keeps running" notification. Pure, so it can be tested.

/** Same values as DeviceStatus in DeviceContext. */
export type LinkState = "idle" | "connecting" | "syncing" | "ready" | "reconnecting" | "error";

export const SERVICE_TITLE = "Track.Me is running";

export function serviceText(state: LinkState, deviceName?: string): string {
  const name = deviceName?.trim() || "your device";
  switch (state) {
    case "ready":
      return `Connected to ${name}`;
    case "connecting":
    case "syncing":
      return `Connecting to ${name}…`;
    case "reconnecting":
      return `Reconnecting to ${name}…`;
    default:
      return "Not connected. Tap to open Track.Me.";
  }
}
