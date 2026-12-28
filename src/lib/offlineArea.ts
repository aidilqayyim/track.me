// The offline map area: a square around a centre point. No imports, so Node's test runner can load it.

/** Mapbox Outdoors (user, 2026-12-28, after also trying Streets): the map shown online, and the one
 * saved for offline use. */
export const MAP_STYLE_URL = "mapbox://styles/mapbox/outdoors-v12";

export type Bounds = [west: number, south: number, east: number, north: number];

const KM_PER_DEG_LAT = 111.32;

/** A square `km` wide (and tall) centred on [lon, lat]. */
export function squareBounds(center: [lon: number, lat: number], km: number): Bounds {
  const [lon, lat] = center;
  const halfLat = km / 2 / KM_PER_DEG_LAT;
  const halfLon = km / 2 / (KM_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180));
  return [lon - halfLon, lat - halfLat, lon + halfLon, lat + halfLat];
}

const center: [number, number] = [101.715, 3.0];

/**
 * 50 km around UPM (user's choice, 2026-12-16), up to zoom 16 (user, 2026-12-28). Mapbox allows 750
 * tile packs on a phone and this takes about 50. The name says the style: another style is another map.
 */
export const OFFLINE_AREA = {
  name: "upm-50km-outdoors",
  label: "50 km around UPM",
  center,
  km: 50,
  minZoom: 0,
  maxZoom: 16,
  bounds: squareBounds(center, 50),
} as const;

/** Every file is saved. While Mapbox is still counting them it says 0 of 0. */
export function isWhole(completed: number, required: number): boolean {
  return required > 0 && completed >= required;
}

/** A download percentage for display: whole number, 0 to 100. */
export function packPercent(p: number | undefined): number {
  if (p === undefined || !Number.isFinite(p)) return 0;
  return Math.min(100, Math.max(0, Math.floor(p)));
}
