import { Button } from "@/components/ui/Button";
import { Card, Hint, Row, Screen } from "@/components/ui/layout";
import { Text } from "@/components/ui/Text";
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

export default function SettingsScreen() {
  return (
    <Screen title="Settings">
      <SyncCard />
    </Screen>
  );
}
