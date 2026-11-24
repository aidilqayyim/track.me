import { Pressable, Text, View } from "react-native";
import { formatBattery } from "@/lib/mesh/deviceInfo";
import { formatAgo, formatCoords, type MeshNode, type NodeStatus } from "@/lib/mesh/nodes";

export const STATUS_COLOR: Record<NodeStatus, string> = {
  you: "#2563eb",
  online: "#16a34a",
  silent: "#9ca3af",
};

const STATUS_LABEL: Record<NodeStatus, string> = { you: "You", online: "Online", silent: "Silent" };

type Props = { node: MeshNode; status: NodeStatus; nowSec: number; onClose(): void };

export function NodeCallout({ node, status, nowSec, onClose }: Props) {
  return (
    <View className="gap-1 rounded-2xl bg-white p-4 shadow">
      <View className="flex-row items-center justify-between">
        <Text className="text-lg font-bold text-slate-900">{node.longName || node.nodeId}</Text>
        <Pressable onPress={onClose} hitSlop={12}>
          <Text className="text-lg text-slate-500">✕</Text>
        </Pressable>
      </View>
      <Text style={{ color: STATUS_COLOR[status] }} className="font-semibold">
        {STATUS_LABEL[status]}
      </Text>
      {node.lat !== undefined && node.lon !== undefined && (
        <Text selectable className="text-slate-800">
          {formatCoords(node.lat, node.lon)}
        </Text>
      )}
      <Text className="text-slate-600">Last heard: {formatAgo(node.lastHeard, nowSec)}</Text>
      <Text className="text-slate-600">Battery: {formatBattery(node.batteryLevel) ?? "–"}</Text>
      <Text className="text-xs text-slate-400">{node.nodeId}</Text>
    </View>
  );
}
