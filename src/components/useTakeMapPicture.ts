// Takes the picture of the map that the other pages show blurred behind them (MapBackdrop).
// It is taken as soon as the map settles, so it's ready before the user leaves the map. MapLibre
// draws it off-screen: a picture of the live map would freeze the screen for over half a second.
import { StaticMapImageManager, type MapRef } from "@maplibre/maplibre-react-native";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, type RefObject } from "react";
import { useWindowDimensions } from "react-native";
import { useMapPicture } from "@/context/MapPictureContext";
import { pictureOf } from "@/lib/mapPicture";
import { MAP_STYLE_URL } from "@/lib/offlineArea";

const SETTLE_MS = 600;
// MapLibre never answers when a picture fails (no internet outside the saved area), so stop waiting.
const GIVE_UP_MS = 8000;

/** Returns what to call when the map has loaded or moved. `hasMap` is false on the blank map. */
export function useTakeMapPicture(mapRef: RefObject<MapRef | null>, hasMap: boolean): () => void {
  const { setUri } = useMapPicture();
  const { width, height } = useWindowDimensions();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** The map has moved since the last picture. */
  const stale = useRef(true);
  const startedAt = useRef(0);
  /** Only the newest picture counts. */
  const turn = useRef(0);

  const take = useCallback(async () => {
    clearTimeout(timer.current);
    const mine = ++turn.current;
    startedAt.current = Date.now();
    try {
      const view = await mapRef.current?.getViewState();
      if (!view) return;
      const uri = await StaticMapImageManager.createImage({
        ...pictureOf({ ...view, center: [view.center[0], view.center[1]] }, width, height),
        mapStyle: MAP_STYLE_URL,
        output: "file",
      });
      if (mine !== turn.current) return;
      stale.current = false;
      setUri(uri);
    } catch {
      // Keep the last picture; the next move or visit tries again.
    }
  }, [mapRef, width, height, setUri]);

  const moved = useCallback(() => {
    clearTimeout(timer.current);
    if (!hasMap) return;
    stale.current = true;
    startedAt.current = 0;
    timer.current = setTimeout(take, SETTLE_MS);
  }, [hasMap, take]);

  // The blank map: no new pictures. The last one stays behind the pages (user, 2026-12-28).
  useEffect(() => {
    if (hasMap) return;
    clearTimeout(timer.current);
    turn.current++;
    stale.current = true;
  }, [hasMap]);

  // Left before it was taken: take it now, and it fades in behind the new page.
  useFocusEffect(
    useCallback(
      () => () => {
        if (hasMap && stale.current && Date.now() - startedAt.current > GIVE_UP_MS) void take();
      },
      [hasMap, take],
    ),
  );

  useEffect(() => () => clearTimeout(timer.current), []);
  return moved;
}
