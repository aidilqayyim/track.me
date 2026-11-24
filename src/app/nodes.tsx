import { FlatList, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { STATUS_COLOR } from "@/components/NodeCallout";
import { useNodes } from "@/context/NodesContext";
import { formatBattery } from "@/lib/mesh/deviceInfo";
import { formatAgo, nodeStatus, type NodeStatus } from "@/lib/mesh/nodes";

const LABEL: Record<NodeStatus, string> = { you: "You", online: "Online", silent: "Silent" };

export default function NodesScreen() {
  const { nodes, nowSec, thresholdMinutes, myNodeNum } = useNodes();

  return (
    <SafeAreaView className="flex-1 bg-slate-100" edges={["top"]}>
      <Text className="px-4 pb-2 pt-4 text-2xl font-bold text-slate-900">Nodes</Text>
      <FlatList
        data={nodes}
        keyExtractor={(n) => String(n.nodeNum)}
        contentContainerClassName="gap-2 px-4 pb-4"
        ListEmptyComponent={<Text className="mt-8 text-center text-slate-500">No nodes heard yet</Text>}
        renderItem={({ item: n }) => {
          const status = nodeStatus(n, myNodeNum, nowSec, thresholdMinutes);
          return (
            <View className="gap-1 rounded-xl bg-white p-3">
              <View className="flex-row items-center justify-between">
                <Text className="text-base font-semibold text-slate-900">{n.longName || n.nodeId}</Text>
                <Text
                  style={{ backgroundColor: STATUS_COLOR[status] }}
                  className="rounded-full px-2 py-0.5 text-xs font-semibold text-white"
                >
                  {LABEL[status]}
                </Text>
              </View>
              <View className="flex-row justify-between">
                <Text className="text-slate-600">Battery {formatBattery(n.batteryLevel) ?? "–"}</Text>
                <Text className="text-slate-600">{formatAgo(n.lastHeard, nowSec)}</Text>
                <Text className="text-slate-600">
                  {n.hopsAway === undefined ? "hops –" : n.hopsAway === 0 ? "direct" : `${n.hopsAway} hops`}
                </Text>
              </View>
              {n.lat === undefined && <Text className="text-xs text-slate-400">No GPS position yet</Text>}
            </View>
          );
        }}
      />
    </SafeAreaView>
  );
}
