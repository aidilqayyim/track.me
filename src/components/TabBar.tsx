// Floating glass tab bar: a rounded bar with a curved dip in its top edge, where the Map tab sits
// as a raised blue circle (user, 2026-12-20, after a reference picture; the app's own colours).
// The other tabs are icons only; a short blue line above the icon marks the active one.
// It sits next to the tabs (not inside them), because the glass must not be part of what it blurs.
import MaskedViewClass from "@react-native-masked-view/masked-view";
import { BlurView } from "expo-blur";
import { router, usePathname, type Href } from "expo-router";
import {
  useEffect,
  useRef,
  useState,
  type ComponentRef,
  type ComponentType,
  type ReactElement,
  type RefObject,
} from "react";
import { AccessibilityInfo, Animated, Keyboard, Pressable, StyleSheet, View, type ViewProps } from "react-native";
import Svg, { Defs, FeGaussianBlur, Filter, G, LinearGradient, Path, Stop } from "react-native-svg";
import { Icon, type IconName } from "@/components/ui/Icon";
import { TAB_BAR_HEIGHT, useTabBarBottom } from "@/components/ui/layout";
import { PressableScale } from "@/components/ui/PressableScale";
import { Text } from "@/components/ui/Text";
import { colors } from "@/components/ui/theme";
import { CIRCLE, barPath } from "@/components/tabBarShape";
import { useChat } from "@/context/ChatContext";

// The package's class typings don't match this React's; same component, typed by hand.
const MaskedView = MaskedViewClass as unknown as ComponentType<ViewProps & { maskElement: ReactElement }>;

const MAP_INDEX = 2;
const LINE_WIDTH = 18;

// The sliding highlight is off in development builds (user, 2026-12-16: tab changes felt slow there)
// and on in release builds. `__DEV__` is false in a release build, so it comes back by itself.
const ANIMATE_TABS = !__DEV__;

export const TABS: { href: Href; path: string; label: string; icon: IconName }[] = [
  { href: "/messages" as Href, path: "/messages", label: "Chat", icon: "chat" },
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
  const { unreadTotal } = useChat();
  const [width, setWidth] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  // The tab the line heads for: the pressed one straight away, then wherever navigation lands.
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

  // Slide the line (and with it the blue icon) to the target tab, with a light spring.
  useEffect(() => {
    if (!ANIMATE_TABS || reduceMotion) {
      position.setValue(target);
      return;
    }
    Animated.spring(position, { toValue: target, useNativeDriver: true, speed: 14, bounciness: 6 }).start();
  }, [target, position, reduceMotion]);

  // Hidden while typing, so it never floats above the keyboard, and in a chat thread, whose text
  // box sits at the bottom instead.
  if (keyboardVisible || pathname.startsWith("/messages/")) return null;

  const slot = width / TABS.length;
  const path = width > 0 ? barPath(width, TAB_BAR_HEIGHT) : "";
  // Over the map: a lighter blur, so the map reads through like glass. Over the cream screens: a
  // stronger frost.
  const onMap = TABS[index]?.path === "/";
  const glass = onMap ? GLASS_MAP : GLASS_PAGE;
  const go = (i: number) => {
    if (i === index) return;
    setTarget(i);
    router.navigate(TABS[i].href);
  };
  const map = TABS[MAP_INDEX];

  return (
    <View pointerEvents="box-none" style={[styles.wrapper, { bottom }]}>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={styles.bar}>
        {width > 0 && (
          <>
            <BarShadow width={width} path={path} />
            <MaskedView
              pointerEvents="none"
              style={StyleSheet.absoluteFill}
              maskElement={
                <Svg width={width} height={TAB_BAR_HEIGHT}>
                  <Path d={path} fill="#000" />
                </Svg>
              }
            >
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
            </MaskedView>
            <GlassFace width={width} path={path} sheen={glass.sheen} />
            <Animated.View
              pointerEvents="none"
              style={[
                styles.line,
                {
                  opacity: position.interpolate({
                    inputRange: TABS.map((_, i) => i),
                    outputRange: TABS.map((_, i) => (i === MAP_INDEX ? 0 : 1)),
                    extrapolate: "clamp",
                  }),
                  transform: [
                    {
                      translateX: position.interpolate({
                        inputRange: TABS.map((_, i) => i),
                        outputRange: TABS.map((_, i) => slot * (i + 0.5) - LINE_WIDTH / 2),
                        extrapolate: "clamp",
                      }),
                    },
                  ],
                },
              ]}
            />
          </>
        )}
        {TABS.map((tab, i) => {
          // The Map slot stays empty: its circle sits above the dip.
          if (i === MAP_INDEX) return <View key={tab.path} style={styles.flex} pointerEvents="none" />;
          const active = i === index;
          // The blue copy fades in as the line arrives above this tab, and out as it leaves.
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
              pressedScale={0.88}
              onPress={() => go(i)}
              containerClassName="flex-1"
              className="flex-1 items-center justify-center"
            >
              <Icon name={tab.icon} size={26} color={colors.muted} />
              <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center, { opacity: blue }]}>
                <Icon name={tab.icon} size={26} color={colors.info} />
              </Animated.View>
              {tab.path === "/messages" && unreadTotal > 0 && (
                <View
                  pointerEvents="none"
                  accessibilityLabel={`${unreadTotal} unread messages`}
                  style={styles.unread}
                  className="h-3.5 w-3.5 rounded-full border-2 border-card bg-info"
                />
              )}
            </PressableScale>
          );
        })}
      </View>
      {width > 0 && (
        // Positioned by a wrapper: PressableScale puts `style` on its inner view, which would move
        // the circle but leave its touch area at the bar's top-left corner, over Chat.
        <View style={[styles.circleSlot, { left: width / 2 - CIRCLE.r }]}>
          <MapButton label={map.label} selected={index === MAP_INDEX} onPress={() => go(MAP_INDEX)} />
        </View>
      )}
    </View>
  );
}

/** The Map circle. Held down, the circle stays put and only darkens, while the icon shrinks and
 * springs back like the other tab icons (user, 2026-12-20). */
function MapButton({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const scale = useRef(new Animated.Value(1)).current;
  // Pressed state kept here: NativeWind's Pressable drops a style given as a function.
  const [pressed, setPressed] = useState(false);
  const press = (down: boolean) => {
    setPressed(down);
    Animated.spring(scale, { toValue: down ? 0.88 : 1, useNativeDriver: true, speed: 40, bounciness: down ? 0 : 8 }).start();
  };
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      onPressIn={() => press(true)}
      onPressOut={() => press(false)}
    >
      <View style={[styles.circle, pressed && { backgroundColor: INFO_PRESSED }]}>
        <Animated.View style={{ transform: [{ scale }] }}>
          <Icon name="map" size={28} color="#ffffff" />
        </Animated.View>
      </View>
    </Pressable>
  );
}

// The Map circle's blue while held: a shade darker than `info`.
const INFO_PRESSED = "#1e3a8a";

// On Android the tint's white veil is 0.44 × intensity % (rounded down to whole alpha steps), and
// the blur radius is intensity / reduction. An intensity of 0.5 gives no veil at all, and a small
// reduction still gives the blur wanted. (User, 2026-12-16: no veil, blur 2 px on the map, 5 px elsewhere.)
// No grain: expo-blur is patched to set up the blur without the library's noise texture
// (patches/expo-blur+*.patch, user 2026-12-20).
// (User, 2026-12-20: less blur: 1 px on the map, 3 px elsewhere.)
const GLASS_MAP = { intensity: 0.5, reduction: 0.5, sheen: 0.35 }; // blur 1 px, no veil
const GLASS_PAGE = { intensity: 0.5, reduction: 0.5 / 3, sheen: 0.25 }; // blur 3 px, no veil

// The shadow and the edge lines are drawn a little outside the bar, so they aren't cut off.
const SHADOW_PAD = 28;
const EDGE_PAD = 2;

/** A soft shadow that follows the dip (a plain view's shadow would stay rectangular). */
function BarShadow({ width, path }: { width: number; path: string }) {
  return (
    <Svg
      pointerEvents="none"
      width={width + SHADOW_PAD * 2}
      height={TAB_BAR_HEIGHT + SHADOW_PAD * 2}
      style={{ position: "absolute", left: -SHADOW_PAD, top: -SHADOW_PAD }}
    >
      <Defs>
        <Filter id="barShadow" x="-20%" y="-50%" width="140%" height="200%">
          <FeGaussianBlur stdDeviation={8} />
        </Filter>
      </Defs>
      <G transform={`translate(${SHADOW_PAD} ${SHADOW_PAD + 8})`}>
        <Path d={path} fill="#000" fillOpacity={0.16} filter="url(#barShadow)" />
      </G>
    </Svg>
  );
}

/** Light on the glass (bright at the top, clear in the middle, a faint glow at the bottom), a
 * bright rim and a faint dark edge, all following the dip. */
function GlassFace({ width, path, sheen }: { width: number; path: string; sheen: number }) {
  return (
    <Svg
      pointerEvents="none"
      width={width + EDGE_PAD * 2}
      height={TAB_BAR_HEIGHT + EDGE_PAD * 2}
      style={{ position: "absolute", left: -EDGE_PAD, top: -EDGE_PAD }}
    >
      <Defs>
        <LinearGradient id="sheen" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#ffffff" stopOpacity={sheen} />
          <Stop offset="0.45" stopColor="#ffffff" stopOpacity={sheen * 0.12} />
          <Stop offset="1" stopColor="#ffffff" stopOpacity={sheen * 0.35} />
        </LinearGradient>
      </Defs>
      <G transform={`translate(${EDGE_PAD} ${EDGE_PAD})`}>
        <Path d={path} fill="url(#sheen)" />
        <Path d={path} fill="none" stroke="rgba(43,33,24,0.10)" strokeWidth={1.6} />
        <Path d={path} fill="none" stroke="rgba(255,255,255,0.7)" strokeWidth={0.9} />
      </G>
    </Svg>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
  unread: { position: "absolute", top: 18, left: "58%" },
  wrapper: { position: "absolute", left: 16, right: 16, zIndex: 50, elevation: 50 },
  bar: { height: TAB_BAR_HEIGHT, flexDirection: "row" },
  line: { position: "absolute", top: 7, left: 0, width: LINE_WIDTH, height: 3, borderRadius: 2, backgroundColor: colors.info },
  circleSlot: { position: "absolute", top: CIRCLE.cy - CIRCLE.r },
  circle: {
    width: CIRCLE.r * 2,
    height: CIRCLE.r * 2,
    borderRadius: CIRCLE.r,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.info,
    shadowColor: colors.info,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 10,
  },
});
