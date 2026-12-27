// The hiker's "Are you OK?" box (Phase 5b-5), in the same style as the Signal lost box: over every
// tab, with the siren, for 60 s. No answer sends the SOS by itself.
import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { Fact, Pulse } from "@/components/AlertDialog";
import { FadeModal } from "@/components/ui/FadeModal";
import { Icon } from "@/components/ui/Icon";
import { PressableScale } from "@/components/ui/PressableScale";
import { Text } from "@/components/ui/Text";
import { useDevice } from "@/context/DeviceContext";
import { useNodes } from "@/context/NodesContext";
import { useOkCheck } from "@/context/OkCheckContext";
import { formatCoords } from "@/lib/mesh/nodes";

export function AreYouOkDialog() {
  const { askingUntilMs, minutes, imOk } = useOkCheck();
  const { pairing } = useDevice();
  const { nodes } = useNodes();
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (askingUntilMs === null) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [askingUntilMs]);

  const left = askingUntilMs === null ? 0 : Math.max(0, Math.ceil((askingUntilMs - now) / 1000));
  const me = nodes.find((n) => n.nodeId === pairing?.nodeId);

  return (
    // The back button doesn't close it: only "I'm OK" answers.
    <FadeModal visible={askingUntilMs !== null} onRequestClose={() => {}}>
      <View className="flex-1 items-center justify-center bg-black/60 px-5 py-12">
        <View className="w-full shrink max-w-[420px] overflow-hidden rounded-3xl bg-card">
          <View className="flex-row items-center gap-4 bg-danger px-5 py-4">
            <Pulse />
            <View className="flex-1">
              <Text className="text-[21px] font-extrabold text-white">Are you OK?</Text>
              <Text className="text-sm text-white/85">You haven't moved for a while</Text>
            </View>
          </View>

          {/* Only this part scrolls, so the button below is always on screen: several hikers at once, or large text. */}
          <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerClassName="gap-3 px-5 pt-5">
            <View className="flex-row gap-3">
              <Fact label="Not moved for" value={`${minutes} min`} />
              <Fact label="SOS sent in" value={`${left} s`} />
            </View>
            <View className="gap-0.5">
              <Text className="text-xs text-muted">Your position</Text>
              <Text selectable className="text-base font-semibold text-ink">
                {me?.lat !== undefined && me.lon !== undefined ? formatCoords(me.lat, me.lon) : "Unknown"}
              </Text>
            </View>
            <Text className="text-sm text-muted">
              If you don't answer, an SOS with your position goes to the base.
            </Text>
          </ScrollView>
          <View className="px-5 pb-5 pt-3">
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="I'm OK"
              onPress={imOk}
              className="min-h-[50px] flex-row items-center justify-center gap-2 rounded-2xl bg-ok px-4"
            >
              <Icon name="check" size={20} color="#ffffff" />
              <Text className="text-base font-bold text-white">I'm OK</Text>
            </PressableScale>
          </View>
        </View>
      </View>
    </FadeModal>
  );
}
