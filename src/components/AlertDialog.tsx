// Signal-loss alert over every tab, with the siren playing while it's open (base phone).
import { useEffect, useRef } from "react";
import { Animated, ScrollView, View } from "react-native";
import { FadeModal } from "@/components/ui/FadeModal";
import { Icon } from "@/components/ui/Icon";
import { EASE } from "@/components/ui/motion";
import { PressableScale } from "@/components/ui/PressableScale";
import { Text } from "@/components/ui/Text";
import { colors } from "@/components/ui/theme";
import { useAlerts } from "@/context/AlertsContext";
import { useNodes } from "@/context/NodesContext";
import { useSos } from "@/context/SosContext";
import { silentMinutes } from "@/lib/alerts/watch";
import { formatCoords } from "@/lib/mesh/nodes";

const timeOf = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** A white ring that keeps swelling out of the warning badge. */
export function Pulse() {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(t, { toValue: 1, duration: 1400, easing: EASE, useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [t]);
  return (
    <View className="h-12 w-12 items-center justify-center">
      <Animated.View
        style={{
          position: "absolute",
          width: 48,
          height: 48,
          borderRadius: 24,
          borderWidth: 2,
          borderColor: "#ffffff",
          opacity: t.interpolate({ inputRange: [0, 1], outputRange: [0.7, 0] }),
          transform: [{ scale: t.interpolate({ inputRange: [0, 1], outputRange: [1, 1.7] }) }],
        }}
      />
      <View className="h-12 w-12 items-center justify-center rounded-full bg-white">
        <Icon name="warning" size={26} color={colors.danger} />
      </View>
    </View>
  );
}

export function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-1 gap-0.5">
      <Text className="text-xs text-muted">{label}</Text>
      <Text className="text-lg font-bold text-ink">{value}</Text>
    </View>
  );
}

export function AlertDialog() {
  const { enabled, dialog, watch, dismiss, showOnMap } = useAlerts();
  const { nodes, nowSec } = useNodes();
  const sos = useSos();
  // An SOS box takes the screen first; this one shows once it closes.
  const visible = (enabled || dialog.some((a) => a.preview)) && dialog.length > 0 && sos.dialog.length === 0;
  const now = nowSec * 1000;

  return (
    <FadeModal visible={visible} onRequestClose={dismiss}>
      <View className="flex-1 items-center justify-center bg-black/60 px-5 py-12">
        <View className="w-full shrink max-w-[420px] overflow-hidden rounded-3xl bg-card">
          <View className="flex-row items-center gap-4 bg-danger px-5 py-4">
            <Pulse />
            <View className="flex-1">
              <Text className="text-[21px] font-extrabold text-white">Signal lost</Text>
              {dialog.length > 1 && <Text className="text-sm text-white/85">{dialog.length} hikers</Text>}
            </View>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={dismiss}
              hitSlop={10}
              className="h-9 w-9 items-center justify-center rounded-full bg-white/20"
            >
              <Icon name="close" size={20} color="#ffffff" />
            </PressableScale>
          </View>

          {/* Only this part scrolls, so the button below is always on screen: several hikers at once, or large text. */}
          <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerClassName="gap-3 px-5 pt-5">
            {dialog.map((a, i) => {
              const node = nodes.find((n) => n.nodeId === a.nodeId);
              const name = a.preview ? "Hiker A" : node?.longName || node?.shortName || a.nodeId;
              const w = watch[a.nodeId];
              const lastMs = a.preview ? now - a.thresholdMinutes * 60_000 : w?.lastPositionMs;
              const minutes = a.preview ? a.thresholdMinutes : Math.max(silentMinutes(w, now), a.thresholdMinutes);
              const lat = a.preview ? 2.9926 : node?.lat;
              const lon = a.preview ? 101.7072 : node?.lon;
              return (
                <View key={a.nodeId} className={`gap-3 ${i > 0 ? "border-t border-line pt-3" : ""}`}>
                  <Text className="text-xl font-extrabold text-ink">
                    {name}
                  </Text>
                  <View className="flex-row gap-3">
                    <Fact label="No position for" value={`${minutes} min`} />
                    <Fact label="Last heard" value={lastMs !== undefined ? timeOf(lastMs) : "–"} />
                  </View>
                  <View className="gap-0.5">
                    <Text className="text-xs text-muted">Last position</Text>
                    <Text selectable className="text-base font-semibold text-ink">
                      {lat !== undefined && lon !== undefined ? formatCoords(lat, lon) : "Unknown"}
                    </Text>
                  </View>
                  <PressableScale
                    accessibilityRole="button"
                    accessibilityLabel={`Show ${name} on map`}
                    onPress={() => showOnMap(a.nodeId)}
                    className="min-h-[50px] flex-row items-center justify-center gap-2 rounded-2xl bg-danger px-4"
                  >
                    <Icon name="pin" size={20} color="#ffffff" />
                    <Text className="text-base font-bold text-white">Show on map</Text>
                  </PressableScale>
                </View>
              );
            })}
          </ScrollView>
          <View className="px-5 pb-5 pt-3">
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="Dismiss"
              onPress={dismiss}
              className="min-h-[46px] items-center justify-center rounded-2xl bg-card-alt px-4"
            >
              <Text className="text-sm font-semibold text-ink">Dismiss</Text>
            </PressableScale>
          </View>
        </View>
      </View>
    </FadeModal>
  );
}
