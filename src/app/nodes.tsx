// Nodes: every device heard, with a search box (user, 2026-12-28, after the Meshtastic app's page).
import { useRef, useState, type ComponentRef } from "react";
import { View } from "react-native";
import { NodeMenu, type RowPlace } from "@/components/NodeMenu";
import { NodeRow, ROW_PADDING } from "@/components/NodeRow";
import { Card, Hint, Screen } from "@/components/ui/layout";
import { PressableScale } from "@/components/ui/PressableScale";
import { SearchBox } from "@/components/ui/SearchBox";
import { useAlerts } from "@/context/AlertsContext";
import { useDevice } from "@/context/DeviceContext";
import { useNodes } from "@/context/NodesContext";
import { nodeLabel } from "@/lib/mesh/nodeLabel";
import { findNodes, nodeStatus, type MeshNode } from "@/lib/mesh/nodes";

export default function NodesScreen() {
  const { nodes, nowSec, thresholdMinutes, myNodeNum } = useNodes();
  const { info } = useDevice();
  const { focusNode } = useAlerts();
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<{ nodeNum: number; place: RowPlace } | null>(null);
  const rows = useRef<Record<number, ComponentRef<typeof View> | null>>({});

  const preset = info.lora?.usePreset ? info.lora.modemPreset : undefined;
  const statusOf = (n: MeshNode) => nodeStatus(n, myNodeNum, nowSec, thresholdMinutes);
  const shown = findNodes(nodes, search);
  const openNode = nodes.find((n) => n.nodeNum === open?.nodeNum) ?? null;

  const press = (nodeNum: number) =>
    rows.current[nodeNum]?.measureInWindow((x, y, width, height) => setOpen({ nodeNum, place: { x, y, width, height } }));

  return (
    <Screen title={`Nodes (${nodes.length})`}>
      <SearchBox value={search} onChange={setSearch} placeholder="Find a node" />

      {shown.length === 0 ? (
        <Card>
          <Hint>{nodes.length === 0 ? "No nodes heard yet" : `No node matches "${search.trim()}"`}</Hint>
        </Card>
      ) : (
        <View style={{ marginHorizontal: -ROW_PADDING }}>
          <Divider />
          {shown.map((n) => (
            <View
              key={n.nodeNum}
              ref={(v) => {
                rows.current[n.nodeNum] = v;
              }}
              collapsable={false}
            >
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={nodeLabel(n, statusOf(n), preset)}
                accessibilityHint="Opens its options"
                pressedScale={0.98}
                onPress={() => press(n.nodeNum)}
              >
                <NodeRow node={n} status={statusOf(n)} preset={preset} />
              </PressableScale>
              <Divider />
            </View>
          ))}
        </View>
      )}

      <NodeMenu
        node={openNode}
        place={open?.place ?? null}
        status={openNode ? statusOf(openNode) : "silent"}
        preset={preset}
        onClose={() => setOpen(null)}
        onShowOnMap={(n) => {
          setOpen(null);
          focusNode(n.nodeId);
        }}
      />
    </Screen>
  );
}

/** The line between nodes. See-through dark, so it shows on white and over the map picture. */
function Divider() {
  return <View style={{ height: 1, marginHorizontal: ROW_PADDING, backgroundColor: "rgba(24, 34, 46, 0.14)" }} />;
}
