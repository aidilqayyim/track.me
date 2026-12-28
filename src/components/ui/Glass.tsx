// The glass look shared by the navigation bar, the map's buttons and the cards.
// Live glass (GlassBlur) must sit next to what it blurs, not inside it: the bar blurs the pages, and
// the map's buttons and cards blur only the map (GlassTarget).
import { BlurView } from "expo-blur";
import { createContext, useContext, useEffect, useState, type ComponentRef, type ReactNode, type RefObject } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { ClipPath, Defs, FeGaussianBlur, Filter, G, Image as SvgImage, LinearGradient, Path, Stop } from "react-native-svg";
import { circlePath, roundLens, type Lens } from "@/components/tabBarShape";

export type BlurTarget = RefObject<ComponentRef<typeof View> | null>;

/** What the glass on this page blurs. */
export const GlassTarget = createContext<BlurTarget | null>(null);

// On Android the tint's white veil is 0.44 × intensity % (rounded down to whole alpha steps), and
// the blur radius is intensity / reduction. An intensity of 0.5 gives no veil at all, and a small
// reduction still gives the blur wanted. (User, 2026-12-16: no veil, blur 2 px on the map, 5 px elsewhere.)
// No grain: expo-blur is patched to set up the blur without the library's noise texture
// (patches/expo-blur+*.patch, user 2026-12-20).
// (User, 2026-12-20: less blur: 1 px on the map, 3 px elsewhere.)
// (User, 2026-12-28: less see-through, so GlassLight now adds the white itself: GLASS_WHITE.)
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

function GlassBlur({ look, lens }: { look: { intensity: number; reduction: number }; lens?: Lens }) {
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
      lens={lens}
      style={StyleSheet.absoluteFill}
    />
  );
}

/** How solid the glass is: white inside it (user, 2026-12-28: less see-through). */
const GLASS_WHITE = 0.45;

/** Fine grain on the glass (user, 2026-12-28: tried and kept). 0 is none. */
const GRAIN = 0.08;
const GRAIN_IMAGE = require("../../../assets/grain.png");
// The picture's size in dp: as wide as the bar on the phones, and taller than any piece of glass.
const GRAIN_SIZE = { width: 360, height: 72 };

/** Light on a piece of thick, wet glass (user, 2026-12-28): light from the top, a curved shine under
 * the top edge, a darker inside edge at the bottom, and a thin rim that is bright at the top left,
 * fades away, and glints again at the bottom right. */
export function GlassLight({ path, width, height, sheen }: { path: string; width: number; height: number; sheen: number }) {
  // The rim's light crosses the glass at 45 degrees, whatever its shape.
  const x = Math.min(width, height);
  return (
    <Svg pointerEvents="none" width={width} height={height} style={{ position: "absolute", left: 0, top: 0 }}>
      <Defs>
        <ClipPath id="glass">
          <Path d={path} />
        </ClipPath>
        <Filter id="soft" x="-20%" y="-20%" width="140%" height="140%">
          <FeGaussianBlur stdDeviation={3} />
        </Filter>
        <LinearGradient id="sheen" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#ffffff" stopOpacity={sheen} />
          <Stop offset="0.45" stopColor="#ffffff" stopOpacity={sheen * 0.12} />
          <Stop offset="1" stopColor="#ffffff" stopOpacity={sheen * 0.35} />
        </LinearGradient>
        <LinearGradient id="shine" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={height}>
          <Stop offset="0" stopColor="#ffffff" stopOpacity={0.8} />
          <Stop offset="0.6" stopColor="#ffffff" stopOpacity={0} />
        </LinearGradient>
        <LinearGradient id="shade" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={height}>
          <Stop offset="0.45" stopColor="#18222e" stopOpacity={0} />
          <Stop offset="1" stopColor="#18222e" stopOpacity={0.28} />
        </LinearGradient>
        <LinearGradient id="rim" gradientUnits="userSpaceOnUse" x1={width / 2 - x} y1={0} x2={width / 2 + x} y2={height}>
          <Stop offset="0" stopColor="#ffffff" stopOpacity={0.95} />
          <Stop offset="0.5" stopColor="#ffffff" stopOpacity={0.1} />
          <Stop offset="0.75" stopColor="#ffffff" stopOpacity={0.1} />
          <Stop offset="1" stopColor="#ffffff" stopOpacity={0.6} />
        </LinearGradient>
      </Defs>
      <Path d={path} fill="#ffffff" fillOpacity={GLASS_WHITE} />
      <Path d={path} fill="url(#sheen)" />
      <G clipPath="url(#glass)">
        {/* Blurred, so they fade into the glass without steps. */}
        <Path d={path} fill="none" stroke="url(#shade)" strokeWidth={10} filter="url(#soft)" />
        <Path d={path} fill="none" stroke="url(#shine)" strokeWidth={12} filter="url(#soft)" />
        <SvgImage
          href={GRAIN_IMAGE}
          width={Math.max(width, GRAIN_SIZE.width)}
          height={GRAIN_SIZE.height}
          preserveAspectRatio="xMidYMid slice"
          opacity={GRAIN}
        />
        <Path d={path} fill="none" stroke="url(#rim)" strokeWidth={2.4} />
      </G>
    </Svg>
  );
}

/** The light on a glass circle. */
export function CircleFace({ r, sheen }: { r: number; sheen: number }) {
  return <GlassLight path={circlePath(r)} width={r * 2} height={r * 2} sheen={sheen} />;
}

/** A round glass button's background, over the map. */
export function GlassCircle({ r }: { r: number }) {
  return (
    <>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: r, overflow: "hidden" }]}>
        <GlassBlur look={GLASS_MAP} lens={roundLens(r)} />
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
