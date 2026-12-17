import { View } from "react-native";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Row } from "@/components/ui/layout";
import { PressableScale } from "@/components/ui/PressableScale";
import { Text } from "@/components/ui/Text";
import { colors } from "@/components/ui/theme";
import { formatBattery } from "@/lib/mesh/deviceInfo";
import { formatAgo, formatCoords, type MeshNode, type NodeStatus } from "@/lib/mesh/nodes";

/** Dot colours on the map. */
export const STATUS_COLOR: Record<NodeStatus, string> = {
  you: colors.info,
  online: "#16a34a",
  silent: "#9ca3af",
};

export const STATUS_LABEL: Record<NodeStatus, string> = { you: "You", online: "Online", silent: "Silent" };

const PILL: Record<NodeStatus, string> = {
  you: "bg-info-soft text-info",
  online: "bg-ok-soft text-ok",
  silent: "bg-card-alt text-muted",
};

export function StatusPill({ status }: { status: NodeStatus }) {
  return (
    <Text className={`overflow-hidden rounded-full px-2.5 py-1 text-xs font-semibold ${PILL[status]}`}>
      {STATUS_LABEL[status]}
    </Text>
  );
}

type Props = {
  node: MeshNode;
  status: NodeStatus;
  nowSec: number;
  onClose(): void;
  /** Shown only when given (base phone, other nodes). */
  request?: { busy: boolean; onPress(): void };
  /** Shown only when given (base phone, a watched or alerted node). */
  stopWatching?(): void;
};

export function NodeCallout({ node, status, nowSec, onClose, request, stopWatching }: Props) {
  return (
    <View className="gap-2 rounded-2xl border border-line bg-card p-[18px]">
      <View className="mb-1 flex-row items-center gap-3">
        <View style={{ backgroundColor: STATUS_COLOR[status] }} className="h-3 w-3 rounded-full" />
        <Text className="flex-1 text-base font-bold text-ink" numberOfLines={1}>
          {node.longName || node.nodeId}
        </Text>
        <StatusPill status={status} />
        <PressableScale accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={12} pressedScale={0.8}>
          <Icon name="close" size={20} color={colors.muted} />
        </PressableScale>
      </View>
      {node.lat !== undefined && node.lon !== undefined ? (
        <Row label="Position" value={formatCoords(node.lat, node.lon)} />
      ) : (
        <Row label="Position" value="No GPS position yet" />
      )}
      <Row label="Last heard" value={formatAgo(node.lastHeard, nowSec)} />
      <Row label="Battery" value={formatBattery(node.batteryLevel) ?? "–"} />
      <Text selectable className="text-xs text-faint">
        {node.nodeId}
      </Text>
      {request && (
        <Button
          label={request.busy ? "Requesting…" : "Request position"}
          icon="pin"
          onPress={request.onPress}
          disabled={request.busy}
        />
      )}
      {stopWatching && <Button label="Stop watching" tone="plain" icon="close" onPress={stopWatching} />}
    </View>
  );
}
