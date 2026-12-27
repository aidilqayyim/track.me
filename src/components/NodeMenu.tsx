// Pressing a node: the page dims, the node's row stays bright in its place, and its one option shows
// under it (user, 2026-12-28, after the Meshtastic app).
import { useWindowDimensions, View, Pressable } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { NodeRow } from "@/components/NodeRow";
import { FadeModal } from "@/components/ui/FadeModal";
import { Icon } from "@/components/ui/Icon";
import { PressableScale } from "@/components/ui/PressableScale";
import { Text } from "@/components/ui/Text";
import { colors } from "@/components/ui/theme";
import type { MeshNode, NodeStatus } from "@/lib/mesh/nodes";

/** Where the row is on the screen. */
export type RowPlace = { x: number; y: number; width: number; height: number };

// Only faintly dark (user, 2026-12-28).
const DIM = "rgba(24, 34, 46, 0.22)";
const GAP = 10;
const MENU_HEIGHT = 56;

type Props = {
  node: MeshNode | null;
  place: RowPlace | null;
  status: NodeStatus;
  preset?: number;
  onClose(): void;
  onShowOnMap(node: MeshNode): void;
};

export function NodeMenu({ node, place, status, preset, onClose, onShowOnMap }: Props) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const hasFix = node?.lat !== undefined && node.lon !== undefined;

  // The whole row in view, even when it was half under the title or the bottom of the screen.
  const top = place ? Math.max(insets.top + 8, Math.min(place.y, height - insets.bottom - place.height - 8)) : 0;
  const below = place ? top + place.height + GAP : 0;
  const menuTop = below + MENU_HEIGHT <= height - insets.bottom - 8 ? below : top - GAP - MENU_HEIGHT;

  return (
    <FadeModal visible={node !== null && place !== null} onRequestClose={onClose}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={{ flex: 1, backgroundColor: DIM }}>
        {node && place && (
          <>
            <View
              pointerEvents="none"
              style={{ position: "absolute", left: place.x, top, width: place.width }}
              className="rounded-3xl bg-card"
            >
              <NodeRow node={node} status={status} preset={preset} />
            </View>
            <View style={{ position: "absolute", left: place.x, top: menuTop }}>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={hasFix ? "Show location on map" : "No GPS position yet"}
                accessibilityState={{ disabled: !hasFix }}
                disabled={!hasFix}
                onPress={() => onShowOnMap(node)}
                style={{ height: MENU_HEIGHT }}
                className="flex-row items-center gap-3 rounded-3xl bg-card px-5"
              >
                <Icon name="pin" size={22} color={hasFix ? colors.infoText : colors.faint} />
                <Text className={`text-base font-semibold ${hasFix ? "text-ink" : "text-faint"}`}>
                  {hasFix ? "Show location on map" : "No GPS position yet"}
                </Text>
              </PressableScale>
            </View>
          </>
        )}
      </Pressable>
    </FadeModal>
  );
}
