// Full-width bars at the top of every tab, stacked: the device bar, "No internet", then the red
// alert bar. Only the first one reaches under the status bar.
import { useEffect } from "react";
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
import { installMapLogFilter, useMapFailAt } from "@/lib/mapFailures";
import { mapOfflineText } from "@/lib/mapNetwork";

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

/** No internet: the map uses the saved offline map and uploads wait. */
function useNetworkBar(): TopBar | null {
  const { online } = useSync();
  const { nowSec } = useNodes();
  const failAt = useMapFailAt();
  const text = mapOfflineText(online, failAt, nowSec * 1000);
  return text ? { key: "network", text, tone: "muted" } : null;
}

export function TopBars() {
  useEffect(installMapLogFilter, []);
  const insets = useSafeAreaInsets();
  const bars = [useConnectionBar(), useNetworkBar(), useAlertBar()].filter((b): b is TopBar => b !== null);
  if (bars.length === 0) return null;
  return (
    <View>
      {bars.map((b, i) => {
        const look = LOOK[b.tone];
        const body = (
          <View
            style={{ paddingTop: i === 0 ? insets.top + 6 : 8 }}
            className={`flex-row items-center justify-center gap-2 border-b border-line px-4 pb-2 ${look.bg}`}
          >
            {b.icon && <Icon name={b.icon} size={18} color={look.icon} />}
            <Text className={`text-center text-sm font-semibold ${look.fg}`} numberOfLines={1}>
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
}
