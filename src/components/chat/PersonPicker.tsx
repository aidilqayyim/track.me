// "+": pick someone to message. Every device heard since pairing, except this phone's own and
// deleted_ ones; a router or repeater is labelled "relay". The dark backdrop fades in and out
// (ease-in) while the sheet slides up from the bottom (user, 2026-12-20).
import { router, type Href } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Animated, Dimensions, Easing, Modal, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "@/components/chat/Avatar";
import { Icon } from "@/components/ui/Icon";
import { PressableScale } from "@/components/ui/PressableScale";
import { Text } from "@/components/ui/Text";
import { colors } from "@/components/ui/theme";
import { useDevice } from "@/context/DeviceContext";
import { useNodes } from "@/context/NodesContext";
import { formatAgo, isRelay, nodeStatus } from "@/lib/mesh/nodes";

export function PersonPicker({ visible, onClose }: { visible: boolean; onClose(): void }) {
  const { nodes, nowSec, thresholdMinutes, myNodeNum } = useNodes();
  const { pairing } = useDevice();
  const insets = useSafeAreaInsets();
  const pairedSec = pairing ? Date.parse(pairing.pairedAt) / 1000 : 0;
  const people = nodes.filter(
    (n) => n.nodeNum !== myNodeNum && !n.nodeId.startsWith("deleted_") && (n.lastHeard ?? 0) >= pairedSec,
  );

  // Kept mounted until the closing animation ends.
  const [mounted, setMounted] = useState(visible);
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (visible) setMounted(true);
    const anim = Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: 260,
      easing: Easing.in(Easing.ease),
      useNativeDriver: true,
    });
    anim.start(({ finished }) => {
      if (finished && !visible) setMounted(false);
    });
    return () => anim.stop();
  }, [visible, progress]);
  const sheetY = progress.interpolate({ inputRange: [0, 1], outputRange: [Dimensions.get("window").height * 0.7, 0] });

  const pick = (nodeId: string) => {
    onClose();
    router.navigate(`/messages/${nodeId}` as Href);
  };

  return (
    <Modal visible={mounted} transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <Animated.View className="absolute inset-0 bg-black/30" style={{ opacity: progress }}>
        <Pressable accessibilityLabel="Close" onPress={onClose} className="flex-1" />
      </Animated.View>
      <View pointerEvents="box-none" className="flex-1 justify-end">
        <Animated.View
          className="max-h-[70%] rounded-t-3xl bg-page px-5 pt-4"
          style={{ paddingBottom: insets.bottom + 16, transform: [{ translateY: sheetY }] }}
        >
          <View className="mb-3 flex-row items-center justify-between">
            <Text accessibilityRole="header" className="text-xl font-bold text-ink">
              New message
            </Text>
            <PressableScale accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} className="p-2">
              <Icon name="close" size={22} color={colors.muted} />
            </PressableScale>
          </View>
          <ScrollView contentContainerClassName="gap-2 pb-2">
            {people.length === 0 && <Text className="py-6 text-center text-muted">No one heard since pairing yet</Text>}
            {people.map((n) => (
              <PressableScale
                key={n.nodeNum}
                accessibilityRole="button"
                accessibilityLabel={`Message ${n.longName || n.nodeId}`}
                onPress={() => pick(n.nodeId)}
                pressedScale={0.97}
                className="flex-row items-center gap-3 rounded-3xl bg-card p-3"
              >
                <Avatar
                  nodeId={n.nodeId}
                  shortName={n.shortName}
                  size={44}
                  online={nodeStatus(n, myNodeNum, nowSec, thresholdMinutes) === "online"}
                />
                <View className="flex-1">
                  <View className="flex-row items-center gap-2">
                    <Text className="shrink font-semibold text-ink" numberOfLines={1}>
                      {n.longName || n.nodeId}
                    </Text>
                    {isRelay(n) && (
                      <Text className="rounded-full bg-card-alt px-2 py-0.5 text-[11px] font-medium text-muted">relay</Text>
                    )}
                  </View>
                  <Text className="text-xs text-faint">Heard {formatAgo(n.lastHeard, nowSec)}</Text>
                </View>
              </PressableScale>
            ))}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}
