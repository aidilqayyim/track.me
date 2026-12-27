// One node on the Nodes page (user, 2026-12-28, after the Meshtastic app's node list).
import type { ReactNode } from "react";
import { View } from "react-native";
import { Avatar } from "@/components/chat/Avatar";
import { STATUS_COLOR } from "@/components/NodeCallout";
import { Battery } from "@/components/ui/Battery";
import { Icon, type IconName } from "@/components/ui/Icon";
import { SignalBars } from "@/components/ui/SignalBars";
import { Text } from "@/components/ui/Text";
import { colors } from "@/components/ui/theme";
import { STATUS_LABEL, deviceRoleText, formatHeard, loraSignal, type MeshNode, type NodeStatus } from "@/lib/mesh/nodes";

/** How far a row reaches past the lines between the nodes, at each side: room around a pressed row. */
export const ROW_PADDING = 12;
/** Space between the ends of the lines and what's in the row (user, 2026-12-28). */
const SIDE_SPACE = 12;

/** For what isn't known yet: a node heard for the first time sends its details later. */
const UNKNOWN = "Unknown";

/** The same bars as on the Connect page. Empty for a node heard only through others. */
const BARS = { Good: 3, Fair: 2, Bad: 1 } as const;

type Props = { node: MeshNode; status: NodeStatus; preset?: number };

export function NodeRow({ node: n, status, preset }: Props) {
  const signal = n.hopsAway ? null : loraSignal(n.snr, n.rssi, preset);
  return (
    <View style={{ paddingHorizontal: ROW_PADDING + SIDE_SPACE, paddingVertical: 20, gap: 18 }} className="flex-row items-center">
      <View style={{ width: 64 }} className="items-center gap-2">
        <Avatar nodeId={n.nodeId} shortName={n.shortName} size={64} />
        <Battery level={n.batteryLevel} />
      </View>
      <View className="flex-1 gap-2">
        <Text className="text-base font-bold text-ink">
          {n.longName || n.nodeId}
        </Text>
        <Line icon={<View style={{ backgroundColor: STATUS_COLOR[status] }} className="h-2.5 w-2.5 rounded-full" />}>
          {STATUS_LABEL[status]}
        </Line>
        {/* Always every line, known or not, but no signal for your own device: it never hears itself (user, 2026-12-28). */}
        <Line name="clock">{n.lastHeard === undefined ? UNKNOWN : formatHeard(n.lastHeard)}</Line>
        {/* The radio's own role in the mesh, not Hiker or Base, which only its phone knows. */}
        <Line name="nodes">Radio role: {deviceRoleText(n.deviceRole) ?? UNKNOWN}</Line>
        {!!n.hopsAway && <Line name="users">{n.hopsAway === 1 ? "1 hop away" : `${n.hopsAway} hops away`}</Line>}
        {status !== "you" && (
          <View className="flex-row items-center gap-3">
            <Line name="connect">Signal</Line>
            <SignalBars level={signal ? BARS[signal] : 0} />
          </View>
        )}
        {n.lat === undefined && <Line name="pin">No GPS position yet</Line>}
      </View>
      <Icon name="chevron" size={18} color={colors.faint} />
    </View>
  );
}

function Line({ name, icon, children }: { name?: IconName; icon?: ReactNode; children: ReactNode }) {
  return (
    <View className="flex-row items-center gap-2">
      <View className="w-4 items-center">{icon ?? (name && <Icon name={name} size={15} color={colors.muted} />)}</View>
      <Text className="shrink text-sm text-muted">
        {children}
      </Text>
    </View>
  );
}
