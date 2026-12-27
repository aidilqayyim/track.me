// The bars at the top of the screen (TopBars), for the pages under them. The bars already cover the
// status bar, so with one showing a page must not leave room for the status bar again.
import { createContext, useContext } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export type TopBarsState = {
  showing: boolean;
  /** How far the bars push the pages down. */
  height: number;
};

export const TopBarsContext = createContext<TopBarsState>({ showing: false, height: 0 });

/** Under a bar: only a hair of room (user, 2026-12-28). */
const UNDER_BAR = 2;

/** Room a page leaves at its top: the status bar, or almost nothing under a bar. */
export function useTopSpace(): number {
  const { top } = useSafeAreaInsets();
  return useContext(TopBarsContext).showing ? UNDER_BAR : top;
}

/** The bars' height, 0 without one: where the pages start. */
export function useTopBarsHeight(): number {
  const { showing, height } = useContext(TopBarsContext);
  return showing ? height : 0;
}
