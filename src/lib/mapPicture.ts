// The picture of the map that the other pages show blurred behind them. Pure, so Node's test
// runner can load it.

/** The picture is this much smaller than the screen, each way. A small one is drawn in the
 * background without holding up the app, and Android can't blur a large one: at most 25 px of blur,
 * on at most 2048 px of height. */
export const SHRINK = 4;

/** Where the map is looking. */
export type MapViewpoint = { center: [number, number]; zoom: number; bearing: number; pitch: number };

/** The camera and size for a small picture of exactly what the map shows. Mapbox wants the size in
 * pixels, and draws `density` (rounded down) pixels for each of the screen's units. */
export function pictureOf(view: MapViewpoint, screenWidth: number, screenHeight: number, density: number) {
  const ratio = Math.max(Math.trunc(density), 1);
  return {
    center: view.center,
    // Each zoom level halves the map, so a picture 4 times smaller shows the same area 2 levels out.
    // Never 0 or less: Mapbox's package takes 0 as "not given" and uses 16.
    zoom: Math.max(view.zoom - Math.log2(SHRINK), 0.01),
    bearing: view.bearing,
    pitch: view.pitch,
    width: Math.round(screenWidth / SHRINK) * ratio,
    height: Math.round(screenHeight / SHRINK) * ratio,
  };
}

/** Whether the camera is still where it was. */
export function sameView(a: MapViewpoint | null, b: MapViewpoint): boolean {
  if (!a) return false;
  const near = (x: number, y: number, by: number) => Math.abs(x - y) < by;
  return (
    near(a.center[0], b.center[0], 1e-6) &&
    near(a.center[1], b.center[1], 1e-6) &&
    near(a.zoom, b.zoom, 1e-3) &&
    near(a.bearing, b.bearing, 0.1) &&
    near(a.pitch, b.pitch, 0.1)
  );
}

type CacheFile = { name: string; modified: number };

export const isPicture = (name: string) => /^BitmapUtils.*\.png$/.test(name);

/** Mapbox saves each picture as a new file in the cache folder and never removes it. These are
 * the ones that can go: older than the one on screen. A newer one is about to be shown. */
export function oldPictures(files: CacheFile[], keepUri: string): string[] {
  const keep = files.find((f) => f.name === keepUri.slice(keepUri.lastIndexOf("/") + 1));
  if (!keep) return [];
  return files.filter((f) => isPicture(f.name) && f.modified < keep.modified).map((f) => f.name);
}

/** The last picture taken, among the files in the cache folder. */
export function newestPicture(files: CacheFile[]): string | null {
  const pictures = files.filter((f) => isPicture(f.name)).sort((a, b) => b.modified - a.modified);
  return pictures[0]?.name ?? null;
}
