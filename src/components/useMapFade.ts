// The Map page fades itself in and out (user, 2026-12-27): over the blurred picture of the map
// behind it (MapBackdrop), so the map turns blurred when leaving and sharp when coming back. The
// other pages' fade is the navigator's (usePageMotion).
// The view it fades needs `needsOffscreenAlphaCompositing`: Android draws a half see-through map
// over black instead of over what's behind it, unless the page is flattened into one picture first.
import { useFocusEffect, useNavigation } from "expo-router";
import { useCallback, useEffect, useRef } from "react";
import { Animated } from "react-native";
import { EASE, MOVE_MS } from "@/components/ui/motion";
import { useReduceMotion } from "@/components/ui/useReduceMotion";

// Show the page anyway if the map still hasn't drawn anything by then.
const GIVE_UP_MS = 800;

/** The page's opacity, and what to call when the map has drawn a frame. */
export function useMapFade() {
  const reduceMotion = useReduceMotion();
  const navigation = useNavigation();
  const opacity = useRef(new Animated.Value(1)).current;
  // Android drops the map's drawing once the page is gone. Back on the page, wait for the first
  // new frame, so the fade doesn't show an empty map.
  const gone = useRef(false);
  const waiting = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const fadeTo = useCallback(
    (toValue: number, onEnd?: () => void) => {
      const anim = Animated.timing(opacity, { toValue, duration: reduceMotion ? 0 : MOVE_MS, easing: EASE, useNativeDriver: true });
      anim.start(({ finished }) => finished && onEnd?.());
    },
    [reduceMotion, opacity],
  );

  const show = useCallback(() => {
    waiting.current = false;
    gone.current = false;
    clearTimeout(timer.current);
    fadeTo(1);
  }, [fadeTo]);

  const drawn = useCallback(() => {
    if (waiting.current) show();
  }, [show]);

  // The app was opened on another page, for example from a notification.
  useEffect(() => {
    if (navigation.isFocused()) return;
    gone.current = true;
    opacity.setValue(0);
  }, [navigation, opacity]);

  useFocusEffect(
    useCallback(() => {
      if (gone.current) {
        waiting.current = true;
        timer.current = setTimeout(show, GIVE_UP_MS);
      } else show();
      return () => {
        waiting.current = false;
        clearTimeout(timer.current);
        fadeTo(0, () => {
          gone.current = true;
        });
      };
    }, [show, fadeTo]),
  );

  return { opacity, drawn };
}
