// Full-width bars at the top of every tab, stacked: the device bar, "No internet", then the red
// alert bar. Only the first one reaches under the status bar. The pages go inside it as children, and
// learn from it how far they are pushed down (TopBarsContext).
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAlertBar } from "@/components/AlertBanner";
import { useConnectionBar } from "@/components/ConnectionBanner";
import { Icon, type IconName } from "@/components/ui/Icon";
import { PressableScale } from "@/components/ui/PressableScale";
import { Text } from "@/components/ui/Text";
import { colors } from "@/components/ui/theme";
import { useNodes } from "@/context/NodesContext";
import { useSync } from "@/context/SyncContext";
import { TopBarsContext } from "@/context/TopBarsContext";
import { installMapLogFilter, useMapFailAt } from "@/lib/mapFailures";
import { mapOfflineText } from "@/lib/mapNetwork";
import { useOfflineMapSaved } from "@/lib/offlinePack";

export type TopBar = {
  key: string;
  text: string;
  tone: "warn" | "danger" | "muted";
  icon?: IconName;
  /** Tapping the bar. */
  onPress?(): void;
  label?: string;
};

const LOOK: Record<TopBar["tone"], { bg: string; fg: string; icon: string }> = {
  warn: { bg: "bg-warn-soft", fg: "text-warn", icon: colors.warn },
  danger: { bg: "bg-danger-soft", fg: "text-danger", icon: colors.danger },
  muted: { bg: "bg-card-alt", fg: "text-muted", icon: colors.muted },
};

/** No internet: the map uses the saved offline map, if there is one, and uploads wait. */
function useNetworkBar(): TopBar | null {
  const { online } = useSync();
  const { nowSec } = useNodes();
  const failAt = useMapFailAt();
  const text = mapOfflineText(online, failAt, nowSec * 1000, useOfflineMapSaved());
  return text ? { key: "network", text, tone: "muted" } : null;
}

export function TopBars({ children }: { children: ReactNode }) {
  useEffect(installMapLogFilter, []);
  const insets = useSafeAreaInsets();
  const bars = [useConnectionBar(), useNetworkBar(), useAlertBar()].filter((b): b is TopBar => b !== null);
  const showing = bars.length > 0;
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [height, setHeight] = useState(0);
  // Measured before the screen is drawn, so an open keyboard already counts a new bar.
  useLayoutEffect(() => {
    ref.current?.measure((_x, _y, _width, h) => setHeight(h));
  });
  const state = useMemo(() => ({ showing, height }), [showing, height]);
  const stack = showing && (
    <View ref={ref} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
      {bars.map((b, i) => {
        const look = LOOK[b.tone];
        const body = (
          <View
            style={{ paddingTop: i === 0 ? insets.top + 6 : 8 }}
            className={`flex-row items-center justify-center gap-2 border-b border-line px-4 pb-2 ${look.bg}`}
          >
            {b.icon && <Icon name={b.icon} size={18} color={look.icon} />}
            <Text className={`shrink text-center text-sm font-semibold ${look.fg}`}>
              {b.text}
            </Text>
          </View>
        );
        return b.onPress ? (
          <PressableScale key={b.key} accessibilityRole="button" accessibilityLabel={b.label ?? b.text} onPress={b.onPress} pressedScale={0.98}>
            {body}
          </PressableScale>
        ) : (
          <View key={b.key}>{body}</View>
        );
      })}
    </View>
  );
  return (
    <TopBarsContext.Provider value={state}>
      {stack}
      {children}
    </TopBarsContext.Provider>
  );
}
