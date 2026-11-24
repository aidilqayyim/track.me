// Offline map areas: download once from the public Supabase Storage bucket "maps",
// then load the local style (PMTiles + fonts + sprites on the phone).
import * as FileSystem from "expo-file-system/legacy";
import { rewriteStyleUrls } from "@/lib/mapStyle";

export type Area = "upm";
type Manifest = { version: number; files: { path: string; bytes: number }[] };

const STYLE_SRC = "style.json"; // as uploaded (relative paths)
const STYLE_LOCAL = "style.local.json"; // rewritten, written last = download complete
const PARALLEL_DOWNLOADS = 6;

function remoteBase(area: Area): string {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  if (!url) throw new Error("EXPO_PUBLIC_SUPABASE_URL is not set in .env");
  return `${url.replace(/\/$/, "")}/storage/v1/object/public/maps/${area}/`;
}

function localBase(area: Area): string {
  if (!FileSystem.documentDirectory) throw new Error("No document directory");
  return `${FileSystem.documentDirectory}maps/${area}/`;
}

const encodePath = (p: string) => p.split("/").map(encodeURIComponent).join("/");

export async function fetchManifest(area: Area): Promise<Manifest> {
  // Supabase serves public files through a CDN cache; a unique query skips a stale manifest.
  const res = await fetch(`${remoteBase(area)}manifest.json?t=${Date.now()}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Map not found in Supabase Storage (HTTP ${res.status})`);
  return (await res.json()) as Manifest;
}

/** The offline style for an area, or null if it hasn't been downloaded completely. */
export async function loadOfflineStyle(area: Area): Promise<object | null> {
  try {
    const path = localBase(area) + STYLE_LOCAL;
    if (!(await FileSystem.getInfoAsync(path)).exists) return null;
    return JSON.parse(await FileSystem.readAsStringAsync(path)) as object;
  } catch {
    return null;
  }
}

export async function downloadArea(
  area: Area,
  onProgress: (doneBytes: number, totalBytes: number) => void,
): Promise<void> {
  const manifest = await fetchManifest(area);
  const total = manifest.files.reduce((sum, f) => sum + f.bytes, 0);
  const base = localBase(area);
  await FileSystem.deleteAsync(base, { idempotent: true });
  await FileSystem.makeDirectoryAsync(base, { intermediates: true });

  // Make every folder first, then download several files at once (most are small font files).
  const dirs = new Set(manifest.files.map((f) => (base + f.path).slice(0, (base + f.path).lastIndexOf("/") + 1)));
  for (const dir of dirs) await FileSystem.makeDirectoryAsync(dir, { intermediates: true });

  let done = 0;
  let next = 0;
  const worker = async () => {
    while (next < manifest.files.length) {
      const f = manifest.files[next++];
      // ?v= ties each file to this manifest version, so the CDN can't hand back an older copy.
      const url = `${remoteBase(area)}${encodePath(f.path)}?v=${manifest.version}`;
      const result = await FileSystem.downloadAsync(url, base + f.path);
      if (result.status !== 200) throw new Error(`Download failed: ${f.path} (HTTP ${result.status})`);
      done += f.bytes;
      onProgress(done, total);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL_DOWNLOADS }, worker));

  const src = JSON.parse(await FileSystem.readAsStringAsync(base + STYLE_SRC)) as object;
  await FileSystem.writeAsStringAsync(base + STYLE_LOCAL, JSON.stringify(rewriteStyleUrls(src, base)));
}

export async function deleteArea(area: Area): Promise<void> {
  await FileSystem.deleteAsync(localBase(area), { idempotent: true });
}
