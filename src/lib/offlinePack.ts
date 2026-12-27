// The offline map: a MapLibre offline pack of the online Liberty style for OFFLINE_AREA.
// MapLibre keeps the pack in its own database and serves it automatically when there's no internet,
// so the Map screen always asks for the same online style.
import { OfflineManager, type OfflinePack } from "@maplibre/maplibre-react-native";
import * as FileSystem from "expo-file-system/legacy";
import { useEffect, useSyncExternalStore } from "react";
import { MAP_STYLE_URL, OFFLINE_AREA } from "@/lib/offlineArea";

export type PackProgress = {
  /** 0 to 100, as MapLibre reports it. */
  percentage: number;
  complete: boolean;
  /** Downloading now. */
  active: boolean;
  tiles: number;
  bytes: number;
};

const toProgress = (s: Awaited<ReturnType<OfflinePack["status"]>>): PackProgress => ({
  percentage: s.percentage,
  complete: s.state === "complete" || s.percentage >= 100,
  active: s.state === "active",
  tiles: s.completedTileCount,
  bytes: s.completedResourceSize,
});

// Whether the whole map is saved, for the "No internet" bar. null: not looked up yet.
let saved: boolean | null = null;
const savedListeners = new Set<() => void>();

function setSaved(value: boolean): void {
  if (saved === value) return;
  saved = value;
  for (const l of savedListeners) l();
}

const subscribeSaved = (l: () => void) => {
  savedListeners.add(l);
  return () => {
    savedListeners.delete(l);
  };
};

export function useOfflineMapSaved(): boolean | null {
  useEffect(() => {
    // Both note what they find.
    void findPack()
      .then((pack) => (pack ? packProgress(pack) : null))
      .catch((e) => console.warn("[offline map] look up", e));
  }, []);
  return useSyncExternalStore(subscribeSaved, () => saved);
}

export async function findPack(): Promise<OfflinePack | null> {
  const packs = await OfflineManager.getPacks();
  const pack = packs.find((p) => p.metadata?.name === OFFLINE_AREA.name) ?? null;
  if (!pack) setSaved(false);
  return pack;
}

export async function packProgress(pack: OfflinePack): Promise<PackProgress> {
  const progress = toProgress(await pack.status());
  setSaved(progress.complete);
  return progress;
}

type Listeners = { onProgress(p: PackProgress): void; onError(message: string): void };

/** Starts the download, or resumes a pack that stopped part way (for example, lost internet). */
export async function downloadPack({ onProgress: report, onError }: Listeners): Promise<void> {
  const onProgress = (p: PackProgress) => {
    if (p.complete) setSaved(true);
    report(p);
  };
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
    setSaved(false);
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
