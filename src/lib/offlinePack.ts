// The offline map: Mapbox's own download of the map style for OFFLINE_AREA. Mapbox serves it
// automatically when there's no internet, so the Map screen always asks for the same style.
import { offlineManager } from "@rnmapbox/maps";
import * as FileSystem from "expo-file-system/legacy";
import { useEffect, useSyncExternalStore } from "react";
import { NativeEventEmitter, NativeModules } from "react-native";
import { mapboxReady } from "@/lib/mapbox";
import { MAP_STYLE_URL, OFFLINE_AREA, isWhole } from "@/lib/offlineArea";

type OfflinePack = NonNullable<Awaited<ReturnType<typeof offlineManager.getPack>>>;

export type PackProgress = {
  /** 0 to 100. */
  percentage: number;
  complete: boolean;
  /** Downloading now. */
  active: boolean;
  bytes: number;
};

type Counts = { percentage: number | null; completedResourceCount?: number; requiredResourceCount?: number; completedResourceSize?: number };

const toProgress = (s: Counts): PackProgress => {
  const complete = isWhole(s.completedResourceCount ?? 0, s.requiredResourceCount ?? 0);
  return { percentage: s.percentage ?? 0, complete, active: !complete && downloading, bytes: s.completedResourceSize ?? 0 };
};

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
  await mapboxReady;
  const packs = await offlineManager.getPacks();
  const pack = packs.find((p) => p.name === OFFLINE_AREA.name) ?? null;
  if (!pack) setSaved(false);
  return pack;
}

export async function packProgress(pack: OfflinePack): Promise<PackProgress> {
  // It has no status when the download stopped before anything was saved.
  const status = await pack.status().catch(() => null);
  const progress = toProgress(status ?? { percentage: 0 });
  setSaved(progress.complete);
  return progress;
}

type Listeners = { onProgress(p: PackProgress): void; onError(message: string): void };

/** A download is running. It ends with the app, so this needs no saving. */
let downloading = false;
/** The page showing the download, while it's open. */
let page: Listeners | null = null;
let listening = false;

// Mapbox's events, read directly: the package's own listeners stop at the first "complete", which it
// also sends while it's still counting the files (0 of 0).
function listen(): void {
  if (listening) return;
  listening = true;
  const names = NativeModules.RNMBXModule.OfflineCallbackName as { Progress: string; Error: string };
  const events = new NativeEventEmitter(NativeModules.RNMBXOfflineModule);
  events.addListener(names.Progress, (e) => {
    const { payload } = e as { payload: Counts & { name: string } };
    if (payload.name !== OFFLINE_AREA.name) return;
    const progress = toProgress(payload);
    if (progress.complete) {
      downloading = false;
      setSaved(true);
    }
    page?.onProgress(progress);
  });
  events.addListener(names.Error, (e) => {
    const { payload } = e as { payload: { name: string; message: string } };
    if (payload.name !== OFFLINE_AREA.name) return;
    downloading = false;
    page?.onError(payload.message);
  });
}

/** Starts the download, resumes one that stopped part way (for example, lost internet), or follows
 * the one that is running. */
export async function downloadPack(listeners: Listeners): Promise<void> {
  page = listeners;
  if (downloading) return;
  downloading = true;
  try {
    listen();
    await removeOldMaps();
    const existing = await findPack();
    if (existing) {
      await existing.resume();
      return;
    }
    const [west, south, east, north] = OFFLINE_AREA.bounds;
    await offlineManager.createPack(
      {
        name: OFFLINE_AREA.name,
        styleURL: MAP_STYLE_URL,
        bounds: [
          [east, north],
          [west, south],
        ],
        minZoom: OFFLINE_AREA.minZoom,
        maxZoom: OFFLINE_AREA.maxZoom,
      },
      () => {},
    );
  } catch (e) {
    downloading = false;
    throw e;
  }
}

export async function deletePack(): Promise<void> {
  if (await findPack()) {
    await offlineManager.deletePack(OFFLINE_AREA.name);
    setSaved(false);
  }
  await removeOldMaps();
}

/** The page is closed. The download itself carries on. */
export function stopListening(): void {
  page = null;
}

/** Maps saved by earlier versions, no longer used: Protomaps files (before 2026-12-16) and
 * MapLibre's database (before 2026-12-28). Free their space. */
async function removeOldMaps(): Promise<void> {
  const dir = FileSystem.documentDirectory;
  if (!dir) return;
  await Promise.all(
    ["maps/", "mbgl-offline.db", "mbgl-offline.db-journal"].map((name) =>
      FileSystem.deleteAsync(dir + name, { idempotent: true }).catch(() => {}),
    ),
  );
}
