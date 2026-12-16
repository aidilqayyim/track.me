// The offline map: a MapLibre offline pack of the online Liberty style for OFFLINE_AREA.
// MapLibre keeps the pack in its own database and serves it automatically when there's no internet,
// so the Map screen always asks for the same online style.
import { OfflineManager, type OfflinePack } from "@maplibre/maplibre-react-native";
import * as FileSystem from "expo-file-system/legacy";
import { MAP_STYLE_URL, OFFLINE_AREA } from "@/lib/offlineArea";

export type PackProgress = {
  /** 0 to 100, as MapLibre reports it. */
  percentage: number;
  complete: boolean;
  tiles: number;
  bytes: number;
};

const toProgress = (s: Awaited<ReturnType<OfflinePack["status"]>>): PackProgress => ({
  percentage: s.percentage,
  complete: s.state === "complete" || s.percentage >= 100,
  tiles: s.completedTileCount,
  bytes: s.completedResourceSize,
});

export async function findPack(): Promise<OfflinePack | null> {
  const packs = await OfflineManager.getPacks();
  return packs.find((p) => p.metadata?.name === OFFLINE_AREA.name) ?? null;
}

export async function packProgress(pack: OfflinePack): Promise<PackProgress> {
  return toProgress(await pack.status());
}

type Listeners = { onProgress(p: PackProgress): void; onError(message: string): void };

/** Starts the download, or resumes a pack that stopped part way (for example, lost internet). */
export async function downloadPack({ onProgress, onError }: Listeners): Promise<void> {
  await removeOldPmtilesMap();
  const existing = await findPack();
  if (existing) {
    await OfflineManager.addListener(
      existing.id,
      (_p, s) => onProgress(toProgress(s)),
      (_p, e) => onError(e.message),
    );
    await existing.resume();
    return;
  }
  await OfflineManager.createPack(
    {
      mapStyle: MAP_STYLE_URL,
      bounds: [...OFFLINE_AREA.bounds],
      minZoom: OFFLINE_AREA.minZoom,
      maxZoom: OFFLINE_AREA.maxZoom,
      metadata: { name: OFFLINE_AREA.name },
    },
    (_p, s) => onProgress(toProgress(s)),
    (_p, e) => onError(e.message),
  );
}

export async function deletePack(): Promise<void> {
  const pack = await findPack();
  if (pack) {
    OfflineManager.removeListener(pack.id);
    await OfflineManager.deletePack(pack.id);
  }
  await removeOldPmtilesMap();
}

export function stopListening(pack: OfflinePack | null): void {
  if (pack) OfflineManager.removeListener(pack.id);
}

/** The earlier Protomaps download (before 2026-12-16) is no longer used; free its space. */
async function removeOldPmtilesMap(): Promise<void> {
  if (!FileSystem.documentDirectory) return;
  await FileSystem.deleteAsync(`${FileSystem.documentDirectory}maps/`, { idempotent: true }).catch(() => {});
}
