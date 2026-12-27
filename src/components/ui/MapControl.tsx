// Round floating button on the map, in the navigation bar's glass (user, 2026-12-28).
import { useRef } from "react";
import { Animated, Pressable, StyleSheet, View } from "react-native";
import { GlassCircle } from "./Glass";
import { Icon, type IconName } from "./Icon";
import { EASE } from "./motion";
import { colors } from "./theme";

/** For the messages over the map. */
export const MAP_SHADOW = {
  shadowColor: colors.ink,
  shadowOffset: { width: 0, height: 4 },
  shadowOpacity: 0.16,
  shadowRadius: 9,
  elevation: 4,
};

const SIZE = 50;

const circle = {
  width: SIZE,
  height: SIZE,
  borderRadius: SIZE / 2,
  alignItems: "center",
  justifyContent: "center",
  // No shadow (user, 2026-12-28).
} as const;

/** A faint blue line around the button (user, 2026-12-28). */
const outline = {
  ...StyleSheet.absoluteFill,
  borderRadius: SIZE / 2,
  borderWidth: 1,
  borderColor: "rgba(59, 130, 246, 0.35)",
} as const;

type Props = { icon: IconName; label: string; onPress(): void; color?: string };

/** Held down, the glass stays put and the icon shrinks, like the Map circle in the bar. */
export function MapControl({ icon, label, onPress, color = colors.info }: Props) {
  const scale = useRef(new Animated.Value(1)).current;
  const to = (toValue: number) =>
    Animated.timing(scale, { toValue, duration: toValue === 1 ? 180 : 100, easing: EASE, useNativeDriver: true }).start();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      onPressIn={() => to(0.88)}
      onPressOut={() => to(1)}
      style={circle}
    >
      <GlassCircle r={SIZE / 2} />
      <View pointerEvents="none" style={outline} />
      <Animated.View style={{ transform: [{ scale }] }}>
        <Icon name={icon} size={25} color={color} />
      </Animated.View>
    </Pressable>
  );
}
