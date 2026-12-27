// The map with no internet: MapLibre's download failures become a notice on the Map instead of
// red errors in the terminal. Pure, so Node's test runner can load it.

/** How long the notice stays after the last failed download. */
export const MAP_OFFLINE_SHOW_MS = 60_000;

// MapLibre puts its thread and category first, e.g. "{com.trackme.app}[Style]: Failed to load …".
const DOWNLOAD_FAILED =
  /(^|: )(Failed to load (source|glyph range|tile|sprite|style)\b|Request failed due to a (temporary|permanent) error)/;

/** A MapLibre log message saying it couldn't download part of the map. */
export function isMapNetworkError(message: string): boolean {
  return DOWNLOAD_FAILED.test(message);
}

/** The notice while the phone is offline, or the map failed to download in the last minute.
 * `saved`: whether the whole offline map is on the phone; null while that isn't known yet. */
export function mapOfflineText(online: boolean, lastFailMs: number | null, nowMs: number, saved: boolean | null): string | null {
  const failedRecently = lastFailMs !== null && nowMs - lastFailMs <= MAP_OFFLINE_SHOW_MS;
  if (online && !failedRecently) return null;
  if (saved === null) return "No internet";
  return saved ? "No internet · showing the saved offline map" : "No internet · no offline map saved";
}
