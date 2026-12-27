import { useEffect, useState } from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/Button";
import { Card, INFO_TEXT, Note, Screen, type NoteTone } from "@/components/ui/layout";
import { Text, TextInput } from "@/components/ui/Text";
import { useDevice } from "@/context/DeviceContext";
import { MAX_THRESHOLD, MIN_THRESHOLD, parseThreshold } from "@/lib/signalLossSetting";

/** Base only: how long a hiker can send no position before the "Signal lost" alarm. Moved here
 * from the Connect page (2026-12-18); changing it keeps the trip. */
function SignalLossCard() {
  const { pairing, setThresholdMinutes } = useDevice();
  const saved = pairing?.thresholdMinutes;
  const [text, setText] = useState(saved !== undefined ? String(saved) : "");
  const [note, setNote] = useState<{ tone: NoteTone; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (saved !== undefined) setText(String(saved));
  }, [saved]);
  if (pairing?.role !== "base") return null;

  const minutes = parseThreshold(text);
  const changed = minutes !== null && minutes !== saved;
  const save = async () => {
    if (minutes === null) return;
    setSaving(true);
    try {
      await setThresholdMinutes(minutes);
      setNote({ tone: "ok", text: `Saved: ${minutes} min` });
    } catch (e) {
      setNote({ tone: "alert", text: e instanceof Error ? e.message : String(e) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <Text className={`${INFO_TEXT} text-ink`}>
        When a hiker sends no position for this long, the base sounds the siren and shows "Signal lost".
      </Text>
      <View className="gap-3">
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
          <Button label="Save" busyLabel="Saving…" tone="primary" disabled={!changed} busy={saving} onPress={() => void save()} />
        </View>
        {minutes === null && text.trim() !== "" ? (
          <Note tone="alert">
            Enter a whole number from {MIN_THRESHOLD} to {MAX_THRESHOLD}.
          </Note>
        ) : null}
        {note ? <Note tone={note.tone}>{note.text}</Note> : null}
      </View>
      <Note tone="info">Positions come every 60 s, so 10 minutes is about 10 missed positions.</Note>
      <Note tone="info">Changing it doesn't reset the Log.</Note>
    </Card>
  );
}

export default function SignalLossScreen() {
  return (
    <Screen title="Signal-loss alert" back>
      <SignalLossCard />
    </Screen>
  );
}
