import { router } from "expo-router";
import { View } from "react-native";
import { StatusPill } from "@/components/NodeCallout";
import { Button } from "@/components/ui/Button";
import { Card, Hint, Screen } from "@/components/ui/layout";
import { Text } from "@/components/ui/Text";
import { useDevice } from "@/context/DeviceContext";
import { useNodes } from "@/context/NodesContext";
import { usePositionRequest } from "@/context/PositionRequestContext";
import { formatBattery } from "@/lib/mesh/deviceInfo";
import { formatAgo, nodeStatus } from "@/lib/mesh/nodes";

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-1 rounded-2xl bg-card-alt px-3 py-2">
      <Text className="text-xs text-muted">{label}</Text>
      <Text className="font-semibold text-ink" numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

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
    <Screen title="Nodes">
      {nodes.length === 0 && (
        <Card>
          <Hint>No nodes heard yet</Hint>
        </Card>
      )}
      {nodes.map((n) => {
        const status = nodeStatus(n, myNodeNum, nowSec, thresholdMinutes);
        const hops = n.hopsAway === undefined ? "–" : n.hopsAway === 0 ? "Direct" : `${n.hopsAway} hops`;
        return (
          <Card key={n.nodeNum}>
            <View className="flex-row items-center justify-between gap-3">
              <View className="shrink">
                <Text className="text-lg font-bold text-ink" numberOfLines={1}>
                  {n.longName || n.nodeId}
                </Text>
                <Text className="text-xs text-faint">{n.nodeId}</Text>
              </View>
              <StatusPill status={status} />
            </View>
            <View className="flex-row gap-2">
              <Stat label="Battery" value={formatBattery(n.batteryLevel) ?? "–"} />
              <Stat label="Last heard" value={formatAgo(n.lastHeard, nowSec)} />
              <Stat label="Route" value={hops} />
            </View>
            {n.lat === undefined && <Hint>No GPS position yet</Hint>}
            {isBase && n.nodeNum !== myNodeNum && (
              <Button
                label={busy ? "Requesting…" : "Request position"}
                icon="pin"
                onPress={() => onRequest(n.nodeNum)}
                disabled={busy}
              />
            )}
          </Card>
        );
      })}
    </Screen>
  );
}
