// When the map last failed to download (no internet, or a Wi-Fi that wants a sign-in). Mapbox's
// own messages for this are taken here instead of printing as red errors; the grey "No internet"
// bar reads the time.
import { Logger } from "@rnmapbox/maps";
import { useSyncExternalStore } from "react";
import { isMapNetworkError } from "@/lib/mapNetwork";

let lastFailMs: number | null = null;
const listeners = new Set<() => void>();
let installed = false;

export function installMapLogFilter() {
  if (installed) return;
  installed = true;
  Logger.setLogCallback((log) => {
    if (!isMapNetworkError(log.message)) return false;
    const now = Date.now();
    // Many tiles fail at once: tell the bar at most every 5 s.
    if (lastFailMs === null || now - lastFailMs > 5_000) {
      lastFailMs = now;
      for (const l of listeners) l();
    }
    return true;
  });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export function useMapFailAt(): number | null {
  return useSyncExternalStore(subscribe, () => lastFailMs);
}
