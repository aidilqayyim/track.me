// Loading words with their three dots appearing one by one, such as "Confirming…" (user, 2026-12-28).
import { useEffect, useRef, useState } from "react";
import { Animated, View } from "react-native";
import { EASE } from "./motion";
import { Text } from "./Text";
import { useReduceMotion } from "./useReduceMotion";

const DOT_MS = 300;
// Something that finishes sooner than this just happens, without a flash of loading text.
const SHOW_AFTER_MS = 200;

/** `text` may end in "…": the moving dots take its place. Its width never changes. */
export function LoadingText({ text, className }: { text: string; className?: string }) {
  const reduceMotion = useReduceMotion();
  const dots = useRef([new Animated.Value(0), new Animated.Value(0), new Animated.Value(0)]).current;

  useEffect(() => {
    if (reduceMotion) {
      dots.forEach((d) => d.setValue(1));
      return;
    }
    const fade = (d: Animated.Value, toValue: number) =>
      Animated.timing(d, { toValue, duration: DOT_MS, easing: EASE, useNativeDriver: true });
    dots.forEach((d) => d.setValue(0));
    const loop = Animated.loop(
      Animated.sequence([...dots.map((d) => fade(d, 1)), Animated.delay(DOT_MS), Animated.parallel(dots.map((d) => fade(d, 0)))]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, dots]);

  return (
    <View accessible accessibilityLabel={text} className="flex-row items-end">
      <Text className={`shrink ${className ?? ""}`}>{text.replace(/…$/, "")}</Text>
      {dots.map((opacity, i) => (
        <Animated.View key={i} style={{ opacity }}>
          <Text className={className}>.</Text>
        </Animated.View>
      ))}
    </View>
  );
}

/** A button's words: `label`, or `busyLabel` with moving dots once the work takes a moment. */
export function BusyText({ busy, label, busyLabel, className }: { busy: boolean; label: string; busyLabel: string; className?: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!busy) return;
    const id = setTimeout(() => setSlow(true), SHOW_AFTER_MS);
    return () => {
      clearTimeout(id);
      setSlow(false);
    };
  }, [busy]);
  return busy && slow ? <LoadingText text={busyLabel} className={className} /> : <Text className={className}>{label}</Text>;
}
