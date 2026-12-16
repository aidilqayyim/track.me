// The offline map area: a square around a centre point. No imports, so Node's test runner can load it.

/** OpenFreeMap's Liberty style: the map shown online, and the one saved for offline use. */
export const MAP_STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";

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
 * 50 km around UPM (user's choice, 2026-12-16). OpenFreeMap's data stops at zoom 14 and the map
 * enlarges it beyond that, so zoom 14 is the most worth downloading (about 650 tiles).
 */
export const OFFLINE_AREA = {
  name: "upm-50km",
  label: "50 km around UPM",
  center,
  km: 50,
  minZoom: 0,
  maxZoom: 14,
  bounds: squareBounds(center, 50),
} as const;

/** A download percentage for display: whole number, 0 to 100. */
export function packPercent(p: number | undefined): number {
  if (p === undefined || !Number.isFinite(p)) return 0;
  return Math.min(100, Math.max(0, Math.floor(p)));
}
