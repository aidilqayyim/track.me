// Takes the picture of the map that the other pages show blurred behind them (MapBackdrop).
// It is taken as soon as the map settles, so it's ready before the user leaves the map. Mapbox
// draws it off-screen: a picture of the live map would freeze the screen for over half a second.
import { snapshotManager, type MapState, type MapView } from "@rnmapbox/maps";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, type RefObject } from "react";
import { PixelRatio, useWindowDimensions } from "react-native";
import { useMapPicture } from "@/context/MapPictureContext";
import { pictureOf, sameView, type MapViewpoint } from "@/lib/mapPicture";
import { MAP_STYLE_URL } from "@/lib/offlineArea";

const SETTLE_MS = 600;
// A picture may never come (no internet outside the saved area), so stop waiting.
const GIVE_UP_MS = 8000;

/** Returns what to call when the map is idle. `hasMap` is false on the blank map. */
export function useTakeMapPicture(mapRef: RefObject<MapView | null>, hasMap: boolean): (state: MapState) => void {
  const { setUri } = useMapPicture();
  const { width, height } = useWindowDimensions();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** Where the map was when it last settled. */
  const settled = useRef<MapViewpoint | null>(null);
  /** What the last picture shows. */
  const pictured = useRef<MapViewpoint | null>(null);
  const startedAt = useRef(0);
  /** Only the newest picture counts. */
  const turn = useRef(0);

  const take = useCallback(
    async (view: MapViewpoint) => {
      clearTimeout(timer.current);
      const mine = ++turn.current;
      startedAt.current = Date.now();
      try {
        const { center, zoom, bearing, pitch, ...size } = pictureOf(view, width, height, PixelRatio.get());
        const uri = await snapshotManager.takeSnap({
          ...size,
          centerCoordinate: center,
          zoomLevel: zoom,
          heading: bearing,
          pitch,
          styleURL: MAP_STYLE_URL,
          writeToDisk: true,
          // It would only be a blur on this small picture. The Map page shows the logo and credits.
          withLogo: false,
        });
        if (mine !== turn.current) return;
        pictured.current = view;
        setUri(uri);
      } catch {
        // Keep the last picture; the next move or visit tries again.
      }
    },
    [width, height, setUri],
  );

  // Idle also comes after the dots are updated, so only a new view gets a new picture.
  const idle = useCallback(
    ({ properties: p }: MapState) => {
      if (!hasMap) return;
      const view: MapViewpoint = { center: [p.center[0]!, p.center[1]!], zoom: p.zoom, bearing: p.heading, pitch: p.pitch };
      if (sameView(settled.current, view)) return;
      settled.current = view;
      clearTimeout(timer.current);
      startedAt.current = 0;
      timer.current = setTimeout(() => void take(view), SETTLE_MS);
    },
    [hasMap, take],
  );

  // The blank map: no new pictures. The last one stays behind the pages (user, 2026-12-28).
  useEffect(() => {
    if (hasMap) return;
    clearTimeout(timer.current);
    turn.current++;
    settled.current = null;
    pictured.current = null;
  }, [hasMap]);

  // Left before it was taken: take it now, and it fades in behind the new page. The map may have
  // been left while still moving, so ask it where it is.
  const leave = useCallback(async () => {
    const map = mapRef.current;
    if (!hasMap || !map) return;
    try {
      const [center, zoom] = await Promise.all([map.getCenter(), map.getZoom()]);
      const { bearing, pitch } = settled.current ?? { bearing: 0, pitch: 0 };
      const view: MapViewpoint = { center: [center[0]!, center[1]!], zoom, bearing, pitch };
      if (sameView(pictured.current, view)) return;
      if (sameView(settled.current, view) && Date.now() - startedAt.current <= GIVE_UP_MS) return;
      await take(view);
    } catch {
      // The map isn't there any more: keep the last picture.
    }
  }, [mapRef, hasMap, take]);
  useFocusEffect(useCallback(() => () => void leave(), [leave]));

  useEffect(() => () => clearTimeout(timer.current), []);
  return idle;
}
