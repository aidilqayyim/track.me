// Mapbox draws the map and saves the offline one. It needs the public token from .env, and nothing
// may use it before the token is set.
import { setAccessToken } from "@rnmapbox/maps";
import { useEffect, useState } from "react";

const TOKEN = process.env.EXPO_PUBLIC_MAPBOX_TOKEN;
if (!TOKEN) console.error("EXPO_PUBLIC_MAPBOX_TOKEN is missing from .env, so the map can't load");

/** Wait for this before using Mapbox. */
export const mapboxReady: Promise<unknown> = setAccessToken(TOKEN ?? null).catch((e) => console.warn("[map] token", e));

export function useMapboxReady(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let here = true;
    void mapboxReady.then(() => here && setReady(true));
    return () => {
      here = false;
    };
  }, []);
  return ready;
}
