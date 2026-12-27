// The map as it was left, heavily blurred, behind every page but the map (user, 2026-12-27).
// It is a still picture, blurred once when it loads, so it costs far less than live glass.
import * as FileSystem from "expo-file-system/legacy";
import { useEffect, useRef, useState } from "react";
import { Animated, StyleSheet, View } from "react-native";
import { EASE, MOVE_MS } from "@/components/ui/motion";
import { colors } from "@/components/ui/theme";
import { useMapPicture } from "@/context/MapPictureContext";
import { SHRINK, isPicture, newestPicture, oldPictures } from "@/lib/mapPicture";

// On the small picture, before it is stretched over the screen.
const BLUR = 6;

async function savedPictures(dir: string) {
  const names = (await FileSystem.readDirectoryAsync(dir)).filter(isPicture);
  return Promise.all(
    names.map(async (name) => {
      const info = await FileSystem.getInfoAsync(dir + name);
      return { name, modified: info.exists ? info.modificationTime : 0 };
    }),
  );
}

async function removeOldPictures(keepUri: string) {
  const dir = FileSystem.cacheDirectory;
  if (!dir) return;
  const names = oldPictures(await savedPictures(dir), keepUri);
  await Promise.all(names.map((name) => FileSystem.deleteAsync(dir + name, { idempotent: true })));
}

/** The last picture from before the app was closed or reloaded. */
async function lastPicture(): Promise<string | null> {
  const dir = FileSystem.cacheDirectory;
  const name = dir && newestPicture(await savedPictures(dir));
  return name ? dir + name : null;
}

export function MapBackdrop() {
  const { uri, setUri, setShown } = useMapPicture();
  // Until the map has been drawn and a new picture taken, show the last one (user, 2026-12-28).
  useEffect(() => {
    lastPicture()
      .then((saved) => setUri((now) => now ?? saved))
      .catch(() => {});
  }, [setUri]);
  // The newest picture last. The one before it stays underneath until the new one has faded in.
  const [layers, setLayers] = useState<string[]>([]);
  useEffect(() => {
    setLayers((prev) => (uri ? [...prev.filter((u) => u !== uri).slice(-1), uri] : []));
    if (!uri) setShown(false);
  }, [uri, setShown]);

  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={styles.page}>
      {layers.map((u) => (
        <Picture
          key={u}
          uri={u}
          onShown={() => {
            setShown(true);
            setLayers((prev) => prev.slice(Math.max(prev.indexOf(u), 0)));
            // Leftover files only take up space; the next picture tries again.
            removeOldPictures(u).catch(() => {});
          }}
          // The phone may clear the cache folder: keep the picture before it, or plain white without one.
          onError={() => {
            setLayers((prev) => prev.filter((x) => x !== u));
            if (u === uri) setUri(layers.filter((x) => x !== u).pop() ?? null);
          }}
        />
      ))}
    </View>
  );
}

function Picture({ uri, onShown, onError }: { uri: string; onShown(): void; onError(): void }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const fadeIn = () =>
    Animated.timing(opacity, { toValue: 1, duration: MOVE_MS, easing: EASE, useNativeDriver: true }).start(
      ({ finished }) => finished && onShown(),
    );
  return (
    <Animated.Image
      source={{ uri }}
      resizeMode="cover"
      blurRadius={BLUR}
      fadeDuration={0}
      onLoad={fadeIn}
      onError={onError}
      style={[styles.picture, { opacity }]}
    />
  );
}

const styles = StyleSheet.create({
  // White under the picture: the glass bar blurs what's drawn here, and turns black over nothing.
  page: { ...StyleSheet.absoluteFill, backgroundColor: colors.page },
  // A small one in the middle, stretched over the whole page. Its middle is the map's middle, so the
  // two line up when one fades into the other.
  picture: {
    position: "absolute",
    left: `${50 - 50 / SHRINK}%`,
    top: `${50 - 50 / SHRINK}%`,
    width: `${100 / SHRINK}%`,
    height: `${100 / SHRINK}%`,
    transform: [{ scale: SHRINK }],
  },
});
