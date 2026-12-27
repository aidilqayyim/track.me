// The glass look shared by the navigation bar, the map's buttons and the cards.
// Live glass (GlassBlur) must sit next to what it blurs, not inside it: the bar blurs the pages, and
// the map's buttons and cards blur only the map (GlassTarget).
import { BlurView } from "expo-blur";
import { createContext, useContext, useEffect, useState, type ComponentRef, type ReactNode, type RefObject } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Stop } from "react-native-svg";

export type BlurTarget = RefObject<ComponentRef<typeof View> | null>;

/** What the glass on this page blurs. */
export const GlassTarget = createContext<BlurTarget | null>(null);

// On Android the tint's white veil is 0.44 × intensity % (rounded down to whole alpha steps), and
// the blur radius is intensity / reduction. An intensity of 0.5 gives no veil at all, and a small
// reduction still gives the blur wanted. (User, 2026-12-16: no veil, blur 2 px on the map, 5 px elsewhere.)
// No grain: expo-blur is patched to set up the blur without the library's noise texture
// (patches/expo-blur+*.patch, user 2026-12-20).
// (User, 2026-12-20: less blur: 1 px on the map, 3 px elsewhere.)
const glass = (blur: number, sheen: number) => ({ intensity: 0.5, reduction: 0.5 / blur, sheen });
export const GLASS_MAP = glass(1, 0.35);
export const GLASS_PAGE = glass(3, 0.25);
// Under text, the map has to be blurred more, or its own words show through.
const GLASS_CARD = glass(10, 0);

/** Under a card: soft, and no outline (user, 2026-12-28). */
export const CARD_SHADOW = "0px 4px 16px rgba(24, 34, 46, 0.06)";

/** A card's glass: a thin white veil, light from the top and a soft shadow (user, 2026-12-28: more
 * see-through). Over the blurred map picture this is all a card needs. */
export const CARD_GLASS: ViewStyle = {
  backgroundColor: "rgba(255, 255, 255, 0.4)",
  backgroundImage:
    "linear-gradient(180deg, rgba(255, 255, 255, 0.4) 0%, rgba(255, 255, 255, 0.05) 45%, rgba(255, 255, 255, 0.15) 100%)",
  boxShadow: CARD_SHADOW,
};

function GlassBlur({ look }: { look: { intensity: number; reduction: number } }) {
  const target = useContext(GlassTarget);
  // The glass links to what it blurs only when it first appears, so wait one frame until that exists.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, []);
  if (!target || !ready) return null;
  return (
    <BlurView
      blurTarget={target}
      blurMethod="dimezisBlurViewSdk31Plus"
      intensity={look.intensity}
      blurReductionFactor={look.reduction}
      tint="default"
      style={StyleSheet.absoluteFill}
    />
  );
}

/** Light on a glass circle: bright at the top, clear in the middle, a faint glow at the bottom. No
 * outline (user, 2026-12-28). */
export function CircleFace({ r, sheen }: { r: number; sheen: number }) {
  return (
    <Svg pointerEvents="none" width={r * 2} height={r * 2} style={{ position: "absolute", left: 0, top: 0 }}>
      <Defs>
        <LinearGradient id="circleSheen" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#ffffff" stopOpacity={sheen} />
          <Stop offset="0.45" stopColor="#ffffff" stopOpacity={sheen * 0.12} />
          <Stop offset="1" stopColor="#ffffff" stopOpacity={sheen * 0.35} />
        </LinearGradient>
      </Defs>
      <Circle cx={r} cy={r} r={r} fill="url(#circleSheen)" />
    </Svg>
  );
}

/** A round glass button's background, over the map. */
export function GlassCircle({ r }: { r: number }) {
  return (
    <>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: r, overflow: "hidden" }]}>
        <GlassBlur look={GLASS_MAP} />
      </View>
      <CircleFace r={r} sheen={GLASS_MAP.sheen} />
    </>
  );
}

const CARD_RADIUS = 24;

/** A glass card over the map. */
export function GlassCard({ children, style, className }: { children: ReactNode; style?: StyleProp<ViewStyle>; className?: string }) {
  return (
    <View className={className} style={[{ borderRadius: CARD_RADIUS }, style]}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: CARD_RADIUS, overflow: "hidden" }]}>
        <GlassBlur look={GLASS_CARD} />
      </View>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: CARD_RADIUS }, CARD_GLASS]} />
      {children}
    </View>
  );
}
