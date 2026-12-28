// Floating glass tab bar: a rounded bar with a curved dip in its top edge, where the Map tab sits
// as a raised circle (user, 2026-12-20, after a reference picture; the app's own colours; kept by the
// user on 2026-12-27 after trying other bars). See-through glass on every page. The circle is solid
// blue on the map, and glass with a blue icon on the other pages.
// The other tabs are icons only; a short blue line above the icon marks the active one.
// It sits next to the tabs (not inside them), because the glass must not be part of what it blurs.
import MaskedViewClass from "@react-native-masked-view/masked-view";
import { BlurView } from "expo-blur";
import { router, usePathname, type Href } from "expo-router";
import {
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactElement,
} from "react";
import { Animated, Keyboard, Pressable, StyleSheet, View, type ViewProps } from "react-native";
import Svg, { Circle, Defs, FeGaussianBlur, Filter, G, Path } from "react-native-svg";
import { Fade } from "@/components/ui/Fade";
import { CircleFace, GLASS_MAP, GLASS_PAGE, GlassLight, type BlurTarget } from "@/components/ui/Glass";
import { Icon } from "@/components/ui/Icon";
import { TAB_BAR_HEIGHT, TAB_BAR_MARGIN, useTabBarBottom } from "@/components/ui/layout";
import { EASE, MOVE_MS } from "@/components/ui/motion";
import { PressableScale } from "@/components/ui/PressableScale";
import { colors } from "@/components/ui/theme";
import { useReduceMotion } from "@/components/ui/useReduceMotion";
import { CIRCLE, barLens, barPath, roundLens } from "@/components/tabBarShape";
import { useChat } from "@/context/ChatContext";
import { TABS, activeTab, barVisible, lineMove } from "@/lib/nav/tabs";

// The package's class typings don't match this React's; same component, typed by hand.
const MaskedView = MaskedViewClass as unknown as ComponentType<ViewProps & { maskElement: ReactElement }>;

const MAP_INDEX = TABS.findIndex((t) => t.path === "/");
const LINE_WIDTH = 18;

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

type Props = { blurTarget: BlurTarget };

export function TabBar({ blurTarget }: Props) {
  const pathname = usePathname();
  const active = activeTab(pathname);
  const index = TABS.findIndex((t) => t.path === active);
  const bottom = useTabBarBottom();
  const keyboardVisible = useKeyboardVisible();
  const { unreadTotal } = useChat();
  const [width, setWidth] = useState(0);
  const reduceMotion = useReduceMotion();
  // The tab the line heads for: the pressed one straight away, then wherever navigation lands.
  const [target, setTarget] = useState(index);
  useEffect(() => setTarget(index), [index]);
  // Where the line is, and how visible it is (the blue icon under it goes with it).
  const position = useRef(new Animated.Value(index)).current;
  const lineOpacity = useRef(new Animated.Value(index === MAP_INDEX ? 0 : 1)).current;
  const lineAt = useRef(index);
  // The line stretches a little while it slides (user, 2026-12-28: only a little), and is itself again when it stops.
  const stretch = useRef(new Animated.Value(0)).current;
  // The glass links to what it blurs only when it first appears, so wait one frame until the
  // screens behind it exist.
  const [glassReady, setGlassReady] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setGlassReady(true));
    return () => cancelAnimationFrame(id);
  }, []);

  // Slide the line to the target tab, or fade it in or out there (lineMove).
  useEffect(() => {
    const move = lineMove(TABS[lineAt.current].path, TABS[target].path);
    lineAt.current = target;
    if (move === "none") return;
    const to = (value: Animated.Value, toValue: number) => {
      if (reduceMotion) value.setValue(toValue);
      else Animated.timing(value, { toValue, duration: MOVE_MS, easing: EASE, useNativeDriver: true }).start();
    };
    if (move === "fade-out") return to(lineOpacity, 0);
    if (move === "fade-in") {
      lineOpacity.setValue(0);
      position.setValue(target);
    } else {
      to(position, target);
      if (!reduceMotion) {
        const half = (toValue: number) =>
          Animated.timing(stretch, { toValue, duration: MOVE_MS / 2, easing: EASE, useNativeDriver: true });
        Animated.sequence([half(1), half(0)]).start();
      }
    }
    to(lineOpacity, 1);
  }, [target, position, lineOpacity, stretch, reduceMotion]);

  const slot = width / TABS.length;
  const path = width > 0 ? barPath(width, TAB_BAR_HEIGHT) : "";
  // Over the map: a lighter blur, so the map reads through like glass.
  const glass = active === "/" ? GLASS_MAP : GLASS_PAGE;
  const go = (i: number) => {
    // The pressed tab, not the open page: a page change can still be on its way.
    if (i === target) return;
    setTarget(i);
    router.navigate(TABS[i].path as Href);
  };
  const map = TABS[MAP_INDEX];

  return (
    <Fade visible={barVisible(pathname, keyboardVisible)} style={[styles.wrapper, { bottom }]}>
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
                  lens={barLens(width)}
                  tint="default"
                  style={StyleSheet.absoluteFill}
                />
              )}
            </MaskedView>
            <GlassLight path={path} width={width} height={TAB_BAR_HEIGHT} sheen={glass.sheen} />
            <Animated.View
              pointerEvents="none"
              style={[
                styles.line,
                {
                  opacity: lineOpacity,
                  transform: [
                    {
                      translateX: position.interpolate({
                        inputRange: TABS.map((_, i) => i),
                        outputRange: TABS.map((_, i) => slot * (i + 0.5) - LINE_WIDTH / 2),
                        extrapolate: "clamp",
                      }),
                    },
                    { scaleX: stretch.interpolate({ inputRange: [0, 1], outputRange: [1, 1.3] }) },
                    { scaleY: stretch.interpolate({ inputRange: [0, 1], outputRange: [1, 0.9] }) },
                  ],
                },
              ]}
            />
          </>
        )}
        {TABS.map((tab, i) => {
          // The Map slot stays empty: its circle sits above the dip.
          if (i === MAP_INDEX) return <View key={tab.path} style={styles.flex} pointerEvents="none" />;
          const selected = i === index;
          // The blue copy fades in as the line arrives above this tab, and out as it leaves.
          const near = position.interpolate({
            inputRange: [i - 1, i, i + 1],
            outputRange: [0, 1, 0],
            extrapolate: "clamp",
          });
          const blue = Animated.multiply(lineOpacity, near);
          return (
            <PressableScale
              key={tab.path}
              accessibilityRole="tab"
              accessibilityLabel={tab.label}
              accessibilityState={{ selected }}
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
          <MapButton
            label={map.label}
            selected={index === MAP_INDEX}
            solid={target === MAP_INDEX}
            blurTarget={glassReady ? blurTarget : null}
            onPress={() => go(MAP_INDEX)}
          />
        </View>
      )}
    </Fade>
  );
}

type MapButtonProps = {
  label: string;
  selected: boolean;
  /** Solid blue on the map; see-through glass on the other pages. */
  solid: boolean;
  /** null until the screens behind the glass exist. */
  blurTarget: BlurTarget | null;
  onPress: () => void;
};

/** The Map circle. Held down, the circle stays put (and darkens while it is solid), while the icon
 * shrinks and grows back like the other tab icons (user, 2026-12-20). */
function MapButton({ label, selected, solid, blurTarget, onPress }: MapButtonProps) {
  const held = useRef(new Animated.Value(0)).current;
  const press = (down: boolean) =>
    Animated.timing(held, { toValue: down ? 1 : 0, duration: down ? 100 : 180, easing: EASE, useNativeDriver: true }).start();
  const scale = held.interpolate({ inputRange: [0, 1], outputRange: [1, 0.88] });
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      onPressIn={() => press(true)}
      onPressOut={() => press(false)}
    >
      <View style={styles.circle}>
        <Fade visible={!solid} style={StyleSheet.absoluteFill}>
          <CircleShadow />
        </Fade>
        <View pointerEvents="none" style={styles.circleGlass}>
          {blurTarget && (
            <BlurView
              blurTarget={blurTarget}
              blurMethod="dimezisBlurViewSdk31Plus"
              intensity={GLASS_PAGE.intensity}
              blurReductionFactor={GLASS_PAGE.reduction}
              lens={CIRCLE_LENS}
              tint="default"
              style={StyleSheet.absoluteFill}
            />
          )}
        </View>
        <Fade visible={!solid} style={StyleSheet.absoluteFill}>
          <CircleFace r={CIRCLE.r} sheen={GLASS_PAGE.sheen} />
        </Fade>
        <Fade visible={solid} style={StyleSheet.absoluteFill}>
          <View style={styles.circleSolid} />
          <Animated.View style={[StyleSheet.absoluteFill, styles.held, { opacity: held }]} />
        </Fade>
        <Animated.View style={{ width: MAP_ICON, height: MAP_ICON, transform: [{ scale }] }}>
          <Fade visible={solid} style={StyleSheet.absoluteFill}>
            <Icon name="map" size={MAP_ICON} color="#ffffff" />
          </Fade>
          <Fade visible={!solid} style={StyleSheet.absoluteFill}>
            <Icon name="map" size={MAP_ICON} color={colors.info} />
          </Fade>
        </Animated.View>
      </View>
    </Pressable>
  );
}

const MAP_ICON = 28;
const CIRCLE_LENS = roundLens(CIRCLE.r);
// The solid Map circle's blue while held: a shade darker than `info`.
const INFO_PRESSED = "#1d4ed8";

// The shadow is drawn a little outside the bar, so it isn't cut off.
const SHADOW_PAD = 28;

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

/** The glass circle's soft shadow, like the bar's. */
function CircleShadow() {
  const c = CIRCLE.r + SHADOW_PAD;
  return (
    <Svg width={c * 2} height={c * 2} style={{ position: "absolute", left: -SHADOW_PAD, top: -SHADOW_PAD }}>
      <Defs>
        <Filter id="circleShadow" x="-50%" y="-50%" width="200%" height="200%">
          <FeGaussianBlur stdDeviation={6} />
        </Filter>
      </Defs>
      <Circle cx={c} cy={c + 6} r={CIRCLE.r} fill="#000" fillOpacity={0.16} filter="url(#circleShadow)" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
  unread: { position: "absolute", top: 18, left: "58%" },
  wrapper: { position: "absolute", left: TAB_BAR_MARGIN, right: TAB_BAR_MARGIN, zIndex: 50 },
  bar: { height: TAB_BAR_HEIGHT, flexDirection: "row" },
  line: { position: "absolute", top: 7, left: 0, width: LINE_WIDTH, height: 3, borderRadius: 2, backgroundColor: colors.info },
  held: { borderRadius: CIRCLE.r, backgroundColor: INFO_PRESSED },
  circleSlot: { position: "absolute", top: CIRCLE.cy - CIRCLE.r },
  circle: { width: CIRCLE.r * 2, height: CIRCLE.r * 2, alignItems: "center", justifyContent: "center" },
  circleGlass: { ...StyleSheet.absoluteFill, borderRadius: CIRCLE.r, overflow: "hidden" },
  circleSolid: {
    flex: 1,
    borderRadius: CIRCLE.r,
    backgroundColor: colors.info,
    boxShadow: "0px 6px 10px rgba(59, 130, 246, 0.35)",
  },
});
