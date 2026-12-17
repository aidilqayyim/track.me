// Red bar at the top while a signal-loss alert is open and its dialog is closed. Tap to reopen.
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/ui/Icon";
import { PressableScale } from "@/components/ui/PressableScale";
import { Text } from "@/components/ui/Text";
import { colors } from "@/components/ui/theme";
import { useAlerts } from "@/context/AlertsContext";
import { useDevice } from "@/context/DeviceContext";
import { useNodes } from "@/context/NodesContext";
import { silentMinutes } from "@/lib/alerts/watch";

export function AlertBanner() {
  const { enabled, openAlerts, dialog, watch, reopenDialog } = useAlerts();
  const { nodes, nowSec } = useNodes();
  const { status } = useDevice();
  const insets = useSafeAreaInsets();
  if (!enabled || openAlerts.length === 0 || dialog.length > 0) return null;

  // The connection banner, when shown, already covers the status bar.
  const top = status === "idle" || status === "ready" ? insets.top + 6 : 6;
  const first = openAlerts[0];
  const node = nodes.find((n) => n.nodeId === first.nodeId);
  const name = node?.longName || node?.shortName || first.nodeId;
  const minutes = silentMinutes(watch[first.nodeId], nowSec * 1000);
  const text =
    openAlerts.length === 1
      ? `${name} silent · ${minutes} min`
      : `${openAlerts.length} hikers silent · ${name} and others`;

  return (
    <PressableScale accessibilityRole="button" accessibilityLabel="Show signal-loss alerts" onPress={reopenDialog} pressedScale={0.98}>
      <View style={{ paddingTop: top }} className="flex-row items-center justify-center gap-2 border-b border-line bg-danger-soft px-4 pb-2">
        <Icon name="warning" size={18} color={colors.danger} />
        <Text className="text-sm font-semibold text-danger" numberOfLines={1}>
          {text}
        </Text>
      </View>
    </PressableScale>
  );
}
