import { useEffect, useState } from "react";
import { Alert, Linking, Platform, View } from "react-native";
import { Button } from "@/components/ui/Button";
import { Card, Hint, Row, Screen } from "@/components/ui/layout";
import { Text, TextInput } from "@/components/ui/Text";
import { useAlerts } from "@/context/AlertsContext";
import { useDevice } from "@/context/DeviceContext";
import { useOkCheck } from "@/context/OkCheckContext";
import { useSos } from "@/context/SosContext";
import { useSync } from "@/context/SyncContext";
import { MAX_THRESHOLD, MIN_THRESHOLD, parseThreshold } from "@/lib/signalLossSetting";
import { MAX_CHECK_MIN, MIN_CHECK_MIN } from "@/lib/sos/stillness";

const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

function SyncCard() {
  const { enabled, online, counts, lastUploadAt, lastError, uploading, uploadNow } = useSync();

  if (!enabled) {
    return (
      <Card title="Sync">
        <Hint>Sync is off: Supabase settings missing</Hint>
      </Card>
    );
  }

  const status = uploading ? "Uploading…" : online ? "Online" : "Offline";
  const disabled = !online || uploading;
  const buttonText = !online ? "No internet" : uploading ? "Uploading…" : "Upload now";
  return (
    <Card title="Sync">
      <Row label="Status" value={status} />
      <Row label="Last upload" value={lastUploadAt ? timeOf(lastUploadAt) : undefined} />
      <Row label="Positions pending" value={counts.pending} />
      <Row label="Uploaded" value={counts.done} />
      <Row label="Parked" value={counts.parked} />
      {lastError && <Text className="text-sm text-danger">Last error: {lastError}</Text>}
      <Button label={buttonText} tone="success" onPress={uploadNow} disabled={disabled} />
    </Card>
  );
}

function BackgroundCard() {
  if (Platform.OS !== "android") return null;
  return (
    <Card title="Background">
      <Text className="text-sm text-ink">
        While a device is paired, Track.Me keeps running when you leave the app or lock the screen. A
        "Track.Me is running" notification shows while it does.
      </Text>
      <Hint>
        Swiping Track.Me away from recent apps stops it. On Vivo and Oppo phones, set Battery to "Allow
        background activity" or "Unrestricted" in the app's settings.
      </Hint>
      <Button label="Open app settings" tone="plain" onPress={() => void Linking.openSettings()} />
    </Card>
  );
}

/** Base only: how long a hiker can send no position before the "Signal lost" alarm. Moved here
 * from the Connect tab (2026-12-18); changing it keeps the trip. */
function SignalLossCard() {
  const { pairing, setThresholdMinutes } = useDevice();
  const saved = pairing?.thresholdMinutes;
  const [text, setText] = useState(saved !== undefined ? String(saved) : "");
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    if (saved !== undefined) setText(String(saved));
  }, [saved]);
  if (pairing?.role !== "base") return null;

  const minutes = parseThreshold(text);
  const changed = minutes !== null && minutes !== saved;
  const save = async () => {
    if (minutes === null) return;
    try {
      await setThresholdMinutes(minutes);
      setNote(`Saved: ${minutes} min`);
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Card title="Signal-loss alert">
      <Text className="text-sm text-ink">
        When a hiker sends no position for this long, the base sounds the siren and shows "Signal lost".
      </Text>
      <View className="flex-row items-center gap-3">
        <TextInput
          value={text}
          onChangeText={(t) => {
            setText(t);
            setNote(null);
          }}
          keyboardType="number-pad"
          maxLength={3}
          accessibilityLabel="Signal-loss alert minutes"
          className="w-20 rounded-2xl border border-line bg-card-alt px-3 py-2 text-center text-ink"
        />
        <Text className="flex-1 text-ink">minutes</Text>
        <Button label="Save" tone="primary" disabled={!changed} onPress={() => void save()} />
      </View>
      {minutes === null && text.trim() !== "" ? (
        <Hint>
          Enter a whole number from {MIN_THRESHOLD} to {MAX_THRESHOLD}.
        </Hint>
      ) : null}
      {note ? <Hint>{note}</Hint> : null}
      <Hint>Positions come every 60 s, so 10 minutes is about 10 missed positions. Changing it doesn't reset the Log.</Hint>
    </Card>
  );
}

/** Hiker only: the "Are you OK?" check (5b-5). */
function OkCheckCard() {
  const ok = useOkCheck();
  if (!ok.enabled) return null;
  const paused = ok.pausedUntilMs !== null;
  return (
    <Card title="Are you OK? check">
      <Text className="text-sm text-ink">
        If you don't move for {ok.minutes} minutes, the phone asks "Are you OK?". No answer in 60 seconds
        sends an SOS to the base.
      </Text>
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
        <>
          <Row label="Paused until" value={new Date(ok.pausedUntilMs!).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} />
          <Button label="Resume now" tone="primary" onPress={ok.resume} />
        </>
      ) : (
        <Button label="Pause 1 hour" tone="plain" onPress={ok.pauseHour} />
      )}
      <Hint>Pause it for a long rest. It starts again by itself after an hour. It needs a GPS fix to work.</Hint>
    </Card>
  );
}

/** Dev builds only: shows the signal-loss and SOS boxes and map styles without waiting. */
function PreviewCard() {
  const { preview, previewMap } = useAlerts();
  const sos = useSos();
  const ok = useOkCheck();
  if (!__DEV__) return null;
  const onMap = (stage: "silent" | "lost" | "sos") => {
    if (!previewMap(stage)) Alert.alert("No node on the map yet", "Wait until a node has a GPS position.");
  };
  return (
    <Card title="Preview (dev only)">
      <Button label="Show signal-lost alert" tone="danger" icon="warning" onPress={preview} />
      <Button label="Map: Reconnecting…" tone="plain" icon="map" onPress={() => onMap("silent")} />
      <Button label="Map: Signal Lost" tone="plain" icon="map" onPress={() => onMap("lost")} />
      <Button label="Show SOS box" tone="danger" icon="warning" onPress={sos.preview} />
      <Button label="Map: SOS" tone="plain" icon="map" onPress={() => onMap("sos")} />
      {ok.enabled ? (
        <Button label="Ask Are you OK? now" tone="danger" icon="warning" onPress={ok.askNow} />
      ) : null}
      <Hint>
        The map styles show on a node for 30 seconds. "Ask Are you OK? now" is real: not answering sends
        an SOS.
      </Hint>
    </Card>
  );
}

export default function SettingsScreen() {
  return (
    <Screen title="Settings">
      <SyncCard />
      <SignalLossCard />
      <OkCheckCard />
      <BackgroundCard />
      <PreviewCard />
    </Screen>
  );
}
