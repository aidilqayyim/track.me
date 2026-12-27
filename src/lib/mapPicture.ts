// The picture of the map that the other pages show blurred behind them. Pure, so Node's test
// runner can load it.

/** The picture is this much smaller than the screen, each way. A small one is drawn in the
 * background without holding up the app, and Android can't blur a large one: at most 25 px of blur,
 * on at most 2048 px of height. */
export const SHRINK = 4;

type View = { center: [number, number]; zoom: number; bearing: number; pitch: number };

/** The camera and size for a small picture of exactly what the map shows. */
export function pictureOf(view: View, screenWidth: number, screenHeight: number) {
  return {
    center: view.center,
    // Each zoom level halves the map, so a picture 4 times smaller shows the same area 2 levels out.
    zoom: view.zoom - Math.log2(SHRINK),
    bearing: view.bearing,
    pitch: view.pitch,
    width: Math.round(screenWidth / SHRINK),
    height: Math.round(screenHeight / SHRINK),
  };
}

type CacheFile = { name: string; modified: number };

export const isPicture = (name: string) => /^BitmapUtils.*\.png$/.test(name);

/** MapLibre saves each picture as a new file in the cache folder and never removes it. These are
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

/** MapLibre's log message that its credit line doesn't fit on the small picture. Not a fault: the
 * Map page shows the credit. */
export function isPictureCreditNote(message: string): boolean {
  return message.includes("Could not generate attribution for snapshot");
}
