// Floating frosted pill tab bar with a sliding highlight under the active tab.
// It sits next to the tabs (not inside them), because the glass must not be part of what it blurs.
import { BlurView } from "expo-blur";
import { router, usePathname, type Href } from "expo-router";
import { useEffect, useRef, useState, type ComponentRef, type RefObject } from "react";
import { AccessibilityInfo, Animated, Keyboard, StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { Icon, type IconName } from "@/components/ui/Icon";
import { TAB_BAR_HEIGHT, useTabBarBottom } from "@/components/ui/layout";
import { PressableScale } from "@/components/ui/PressableScale";
import { Text } from "@/components/ui/Text";
import { colors } from "@/components/ui/theme";

const PAD = 6;

// The sliding highlight is off in development builds (user, 2026-12-16: tab changes felt slow there)
// and on in release builds. `__DEV__` is false in a release build, so it comes back by itself.
const ANIMATE_TABS = !__DEV__;

export const TABS: { href: Href; path: string; label: string; icon: IconName }[] = [
  { href: "/messages", path: "/messages", label: "Chat", icon: "chat" },
  { href: "/nodes", path: "/nodes", label: "Nodes", icon: "nodes" },
  { href: "/", path: "/", label: "Map", icon: "map" },
  { href: "/pairing", path: "/pairing", label: "Connect", icon: "connect" },
  { href: "/settings", path: "/settings", label: "Settings", icon: "settings" },
];

function useKeyboardVisible() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () => setVisible(true));
    const hide = Keyboard.addListener("keyboardDidHide", () => setVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return visible;
}

type Props = { blurTarget: RefObject<ComponentRef<typeof View> | null> };

export function TabBar({ blurTarget }: Props) {
  const pathname = usePathname();
  const index = Math.max(
    0,
    TABS.findIndex((t) => t.path === pathname),
  );
  const bottom = useTabBarBottom();
  const keyboardVisible = useKeyboardVisible();
  const [width, setWidth] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  // The tab the highlight heads for: the pressed one straight away, then wherever navigation lands.
  const [target, setTarget] = useState(index);
  useEffect(() => setTarget(index), [index]);
  const position = useRef(new Animated.Value(index)).current;
  // The glass links to what it blurs only when it first appears, so wait one frame until the
  // screens behind it exist.
  const [glassReady, setGlassReady] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setGlassReady(true));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => sub.remove();
  }, []);

  // Slide the highlight (and with it the blue icon and label) to the target tab, with a light spring.
  useEffect(() => {
    if (!ANIMATE_TABS || reduceMotion) {
      position.setValue(target);
      return;
    }
    Animated.spring(position, { toValue: target, useNativeDriver: true, speed: 14, bounciness: 6 }).start();
  }, [target, position, reduceMotion]);

  // Hidden while typing, so it never floats above the keyboard.
  if (keyboardVisible) return null;

  const itemWidth = width > 0 ? (width - PAD * 2) / TABS.length : 0;
  // Over the map: a lighter blur and a thinner veil, so the map reads through like glass.
  // Over the cream screens: a stronger frost.
  const onMap = TABS[index]?.path === "/";
  const glass = onMap ? GLASS_MAP : GLASS_PAGE;

  return (
    <View pointerEvents="box-none" style={[styles.wrapper, { bottom }]}>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={styles.bar}>
        {glassReady && (
          <BlurView
            blurTarget={blurTarget}
            blurMethod="dimezisBlurViewSdk31Plus"
            // Blur radius on Android = intensity / blurReductionFactor.
            intensity={glass.intensity}
            blurReductionFactor={glass.reduction}
            tint="default"
            style={StyleSheet.absoluteFill}
          />
        )}
        <GlassSheen strength={glass.sheen} />
        {/* A bright inner rim, like the edge of a glass pill. */}
        <View pointerEvents="none" style={styles.rim} />
        {itemWidth > 0 && (
          <View pointerEvents="none" style={styles.highlightTrack}>
            <Animated.View
              style={[
                styles.highlight,
                { backgroundColor: glass.highlight },
                { width: itemWidth, transform: [{ translateX: Animated.multiply(position, itemWidth) }] },
              ]}
            />
          </View>
        )}
        {TABS.map((tab, i) => {
          const active = i === index;
          // The blue copy fades in as the highlight arrives under this tab, and out as it leaves.
          const blue = position.interpolate({
            inputRange: [i - 1, i, i + 1],
            outputRange: [0, 1, 0],
            extrapolate: "clamp",
          });
          return (
            <PressableScale
              key={tab.path}
              accessibilityRole="tab"
              accessibilityLabel={tab.label}
              accessibilityState={{ selected: active }}
              pressedScale={0.9}
              onPress={() => {
                if (active) return;
                setTarget(i);
                router.navigate(tab.href);
              }}
              containerClassName="flex-1"
              className="flex-1 items-center justify-center"
            >
              <TabFace icon={tab.icon} label={tab.label} color={colors.muted} />
              <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center, { opacity: blue }]}>
                <TabFace icon={tab.icon} label={tab.label} color={colors.info} />
              </Animated.View>
            </PressableScale>
          );
        })}
      </View>
    </View>
  );
}

// On Android the tint's white veil is 0.44 × intensity % (rounded down to whole alpha steps), and
// the blur radius is intensity / reduction. An intensity of 0.5 gives no veil at all, and a small
// reduction still gives the blur wanted. (User, 2026-12-16: no veil, blur 2 px on the map, 5 px elsewhere.)
const GLASS_MAP = { intensity: 0.5, reduction: 0.25, sheen: 0.35, highlight: "rgba(221,231,251,0.6)" }; // blur 2 px, no veil
const GLASS_PAGE = { intensity: 0.5, reduction: 0.1, sheen: 0.25, highlight: colors.infoSoft }; // blur 5 px, no veil

/** A soft light falling on the glass: bright at the top, clear in the middle, a faint glow at the bottom. */
function GlassSheen({ strength }: { strength: number }) {
  return (
    <Svg pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Defs>
        <LinearGradient id="sheen" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#ffffff" stopOpacity={strength} />
          <Stop offset="0.45" stopColor="#ffffff" stopOpacity={strength * 0.12} />
          <Stop offset="1" stopColor="#ffffff" stopOpacity={strength * 0.35} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#sheen)" />
    </Svg>
  );
}

function TabFace({ icon, label, color }: { icon: IconName; label: string; color: string }) {
  return (
    <View className="items-center">
      <Icon name={icon} size={25} color={color} />
      <Text numberOfLines={1} style={{ color }} className="mt-0.5 text-xs font-medium tracking-wide">
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center" },
  wrapper: { position: "absolute", left: 16, right: 16, zIndex: 50, elevation: 50 },
  bar: {
    height: TAB_BAR_HEIGHT,
    flexDirection: "row",
    padding: PAD,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(43,33,24,0.10)",
    overflow: "hidden",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 16,
    elevation: 12,
  },
  rim: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.7)",
  },
  highlightTrack: { position: "absolute", left: PAD, right: PAD, top: PAD, bottom: PAD, flexDirection: "row" },
  highlight: { height: "100%", borderRadius: 27 },
});
