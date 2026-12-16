import { router } from "expo-router";
import { FlatList, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { STATUS_COLOR } from "@/components/NodeCallout";
import { useDevice } from "@/context/DeviceContext";
import { useNodes } from "@/context/NodesContext";
import { usePositionRequest } from "@/context/PositionRequestContext";
import { formatBattery } from "@/lib/mesh/deviceInfo";
import { formatAgo, nodeStatus, type NodeStatus } from "@/lib/mesh/nodes";

const LABEL: Record<NodeStatus, string> = { you: "You", online: "Online", silent: "Silent" };

export default function NodesScreen() {
  const { nodes, nowSec, thresholdMinutes, myNodeNum } = useNodes();
  const { pairing } = useDevice();
  const { active, request } = usePositionRequest();
  const isBase = pairing?.role === "base";
  // One request at a time: every button waits until the current one shows its result.
  const busy = active?.phase === "pending";

  const onRequest = (nodeNum: number) => {
    request(nodeNum);
    router.navigate("/");
  };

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
              {isBase && n.nodeNum !== myNodeNum && (
                <RequestButton busy={busy} onPress={() => onRequest(n.nodeNum)} />
              )}
            </View>
          );
        }}
      />
    </SafeAreaView>
  );
}

function RequestButton({ busy, onPress }: { busy: boolean; onPress: () => void }) {
  const waiting = busy;
  return (
    <Pressable
      onPress={onPress}
      disabled={waiting}
      className={`mt-1 items-center rounded-lg py-2 ${waiting ? "bg-slate-200" : "bg-blue-600"}`}
    >
      <Text className={`font-semibold ${waiting ? "text-slate-500" : "text-white"}`}>
        {waiting ? "Requesting…" : "Request position"}
      </Text>
    </Pressable>
  );
}
