// The map with no internet: Mapbox's download failures become a notice on the Map instead of
// red errors in the terminal. Pure, so Node's test runner can load it.

/** How long the notice stays after the last failed download. */
export const MAP_OFFLINE_SHOW_MS = 60_000;

// The package puts its own words first: "Map load failed: Failed to load tile: …".
const DOWNLOAD_FAILED = /(^|: )Failed to load (style|import|source|tile|glyph range|glyphs|icon set|sprite)\b/;
// The server answered, so there is internet: a wrong token, for example, must stay a visible error.
const ANSWERED = /HTTP status code \d/;

/** A Mapbox log message saying it couldn't download part of the map. */
export function isMapNetworkError(message: string): boolean {
  return DOWNLOAD_FAILED.test(message) && !ANSWERED.test(message);
}

/** The notice while the phone is offline, or the map failed to download in the last minute.
 * `saved`: whether the whole offline map is on the phone; null while that isn't known yet. */
export function mapOfflineText(online: boolean, lastFailMs: number | null, nowMs: number, saved: boolean | null): string | null {
  const failedRecently = lastFailMs !== null && nowMs - lastFailMs <= MAP_OFFLINE_SHOW_MS;
  if (online && !failedRecently) return null;
  if (saved === null) return "No internet";
  return saved ? "No internet · showing the saved offline map" : "No internet · no offline map saved";
}
