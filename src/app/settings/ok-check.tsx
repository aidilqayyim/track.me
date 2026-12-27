import { View } from "react-native";
import { Button } from "@/components/ui/Button";
import { Card, INFO_TEXT, Note, Row, Screen } from "@/components/ui/layout";
import { Text } from "@/components/ui/Text";
import { useOkCheck } from "@/context/OkCheckContext";
import { MAX_CHECK_MIN, MIN_CHECK_MIN } from "@/lib/sos/stillness";

/** Hiker only: the "Are you OK?" check (5b-5). */
function OkCheckCard() {
  const ok = useOkCheck();
  if (!ok.enabled) return null;
  const paused = ok.pausedUntilMs !== null;
  return (
    <Card>
      <Text className={`${INFO_TEXT} text-ink`}>
        If you don't move for {ok.minutes} minutes, the phone asks "Are you OK?".
      </Text>
      <Note tone="warn">No answer in 60 seconds sends an SOS to the base.</Note>
      <View className="flex-row items-center gap-3">
        <Button
          label="−5 min"
          tone="plain"
          disabled={ok.minutes <= MIN_CHECK_MIN}
          onPress={() => ok.setMinutes(ok.minutes - 5)}
          grow
        />
        <Text className="w-20 text-center text-lg font-bold text-ink">{ok.minutes} min</Text>
        <Button
          label="+5 min"
          tone="plain"
          disabled={ok.minutes >= MAX_CHECK_MIN}
          onPress={() => ok.setMinutes(ok.minutes + 5)}
          grow
        />
      </View>
      {paused ? (
        <View className="gap-3">
          <Row label="Paused until" value={new Date(ok.pausedUntilMs!).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} />
          <Button label="Resume now" tone="primary" onPress={ok.resume} />
        </View>
      ) : (
        <Button label="Pause 1 hour" tone="plain" onPress={ok.pauseHour} />
      )}
      <Note tone="info">Pause it for a long rest. It starts again by itself after an hour.</Note>
      <Note tone="warn">It needs a GPS fix to work.</Note>
    </Card>
  );
}

export default function OkCheckScreen() {
  return (
    <Screen title="Are you OK? check" back>
      <OkCheckCard />
    </Screen>
  );
}
