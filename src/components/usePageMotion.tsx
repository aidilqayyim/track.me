// How one page changes to another, for the tab navigator in the root layout (user, 2026-12-27).
// To and from the Map the pages fade in place: the sharp map fades to the blurred picture of it that
// lies behind every page (MapBackdrop), and back. The other pages slide by their tabs' places in
// the bar, which the navigator knows from the order of the `Tabs.Screen`s.
import { useMemo, useRef, type ReactNode } from "react";
import { Animated, useWindowDimensions } from "react-native";
import { EASE, MOVE_MS } from "@/components/ui/motion";
import { useReduceMotion } from "@/components/ui/useReduceMotion";
import { pageMove, pageRanges } from "@/lib/nav/tabs";

type LayoutProps = { state: { index: number; routes: { name: string }[] }; children: ReactNode };

/** The navigator's `layout`, and this motion's part of its `screenOptions`. `moveOf` (a function that
 * stays the same) says how one page changes to another. */
export function usePageMotion(moveOf: typeof pageMove = pageMove) {
  const { width } = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  // The latest page change, by route name.
  const change = useRef({ from: "index", to: "index" });

  return useMemo(() => {
    // Notes the change before the pages are drawn for it. (`navigation.getState()` still has the old
    // page at that point.) Drawing the same page again changes nothing.
    const layout = ({ state, children }: LayoutProps) => {
      const to = state.routes[state.index].name;
      if (to !== change.current.to) change.current = { from: change.current.to, to };
      return <>{children}</>;
    };
    if (reduceMotion) return { layout, motion: { animation: "none" as const } };
    // `animation` stays unset: the custom motion below is used instead of a named one.
    return {
      layout,
      motion: {
        transitionSpec: {
          animation: "timing" as const,
          config: { duration: MOVE_MS, easing: EASE },
        },
        // progress: 0 for the open page, -1 for pages left of it in the bar, 1 for pages right of it.
        sceneStyleInterpolator: ({ current: { progress } }: { current: { progress: Animated.Value } }) => {
          const { opacity, x } = pageRanges(moveOf(change.current.from, change.current.to), width);
          const at = (outputRange: number[]) => progress.interpolate({ inputRange: [-1, 0, 1], outputRange });
          return { sceneStyle: { opacity: at(opacity), transform: [{ translateX: at(x) }] } };
        },
      },
    };
  }, [width, reduceMotion, moveOf]);
}
