// The base's SOS box (Phase 5b-4): over every tab, with the siren while it's open.
import { useState } from "react";
import { Alert, ScrollView, View } from "react-native";
import { Fact, Pulse } from "@/components/AlertDialog";
import { FadeModal } from "@/components/ui/FadeModal";
import { Icon } from "@/components/ui/Icon";
import { BusyText } from "@/components/ui/LoadingText";
import { PressableScale } from "@/components/ui/PressableScale";
import { Text } from "@/components/ui/Text";
import { colors } from "@/components/ui/theme";
import { useNodes } from "@/context/NodesContext";
import { PREVIEW_ID, useSos } from "@/context/SosContext";
import { formatCoords } from "@/lib/mesh/nodes";

const timeOf = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export function SosDialog() {
  const { dialog, dismiss, showOnMap, imComing } = useSos();
  const { nodes } = useNodes();
  const [busy, setBusy] = useState<string | null>(null);

  const coming = async (nodeId: string) => {
    setBusy(nodeId);
    const ok = await imComing(nodeId);
    setBusy(null);
    if (!ok) Alert.alert("Couldn't send", "Connect to your device, then tap I'm coming again.");
  };

  return (
    <FadeModal visible={dialog.length > 0} onRequestClose={dismiss}>
      <View className="flex-1 items-center justify-center bg-black/60 px-5 py-12">
        <View className="w-full shrink max-w-[420px] overflow-hidden rounded-3xl bg-card">
          <View className="flex-row items-center gap-4 bg-danger px-5 py-4">
            <Pulse />
            <View className="flex-1">
              <Text className="text-[21px] font-extrabold text-white">SOS</Text>
              <Text className="text-sm text-white/85">
                {dialog.length > 1 ? `${dialog.length} hikers need help` : "A hiker needs help"}
              </Text>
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
            {dialog.map((e, i) => {
              const node = nodes.find((n) => n.nodeId === e.nodeId);
              const name = e.nodeId === PREVIEW_ID ? "Hiker A" : node?.longName || node?.shortName || e.nodeId;
              const lat = e.lat ?? node?.lat;
              const lon = e.lon ?? node?.lon;
              return (
                <View key={e.nodeId} className={`gap-3 ${i > 0 ? "border-t border-line pt-3" : ""}`}>
                  <View className="gap-0.5">
                    <Text className="text-xl font-extrabold text-ink">
                      {name}
                    </Text>
                    {e.noResponse ? (
                      <Text className="text-sm font-semibold text-danger">
                        No response from hiker · sent by Are you OK?
                      </Text>
                    ) : null}
                  </View>
                  <View className="flex-row gap-3">
                    <Fact label="SOS since" value={timeOf(e.firstMs)} />
                    <Fact label="Last SOS" value={timeOf(e.lastMs)} />
                  </View>
                  <View className="gap-0.5">
                    <Text className="text-xs text-muted">Position</Text>
                    <Text selectable className="text-base font-semibold text-ink">
                      {lat !== undefined && lon !== undefined ? formatCoords(lat, lon) : "Unknown"}
                    </Text>
                  </View>
                  {e.coming ? (
                    <View className="min-h-[50px] flex-row items-center justify-center gap-2 rounded-2xl bg-ok-soft px-4">
                      <Text className="text-base font-bold text-ok">I'm coming · sent</Text>
                    </View>
                  ) : (
                    <PressableScale
                      accessibilityRole="button"
                      accessibilityLabel={`Tell ${name} you're coming`}
                      onPress={() => void coming(e.nodeId)}
                      disabled={busy !== null}
                      className="min-h-[50px] flex-row items-center justify-center gap-2 rounded-2xl bg-danger px-4"
                    >
                      <BusyText busy={busy === e.nodeId} label="I'm coming" busyLabel="Sending…" className="text-base font-bold text-white" />
                    </PressableScale>
                  )}
                  <PressableScale
                    accessibilityRole="button"
                    accessibilityLabel={`Show ${name} on map`}
                    onPress={() => showOnMap(e.nodeId)}
                    className="min-h-[46px] flex-row items-center justify-center gap-2 rounded-2xl bg-danger-soft px-4"
                  >
                    <Icon name="pin" size={20} color={colors.danger} />
                    <Text className="text-sm font-semibold text-danger">Show on map</Text>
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
