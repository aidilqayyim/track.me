import { Alert, Linking, Platform } from "react-native";
import { Button } from "@/components/ui/Button";
import { Card, Hint, Row, Screen } from "@/components/ui/layout";
import { Text } from "@/components/ui/Text";
import { useAlerts } from "@/context/AlertsContext";
import { useSos } from "@/context/SosContext";
import { useSync } from "@/context/SyncContext";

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

/** Dev builds only: shows the signal-loss and SOS boxes and map styles without waiting. */
function PreviewCard() {
  const { preview, previewMap } = useAlerts();
  const sos = useSos();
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
      <Hint>The map styles show on a node for 30 seconds.</Hint>
    </Card>
  );
}

export default function SettingsScreen() {
  return (
    <Screen title="Settings">
      <SyncCard />
      <BackgroundCard />
      <PreviewCard />
    </Screen>
  );
}
