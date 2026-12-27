import { Button } from "@/components/ui/Button";
import { Card, Note, Row, Screen } from "@/components/ui/layout";
import { useSync } from "@/context/SyncContext";
import { formatHeard } from "@/lib/mesh/nodes";

function SyncCard() {
  const { enabled, online, counts, lastUploadAt, lastError, uploading, uploadNow } = useSync();

  if (!enabled) {
    return (
      <Card>
        <Note tone="warn">Sync is off: Supabase settings missing</Note>
      </Card>
    );
  }

  const status = uploading ? "Uploading…" : online ? "Online" : "Offline";
  return (
    <Card>
      <Row label="Status" value={status} />
      <Row label="Last upload" value={lastUploadAt ? formatHeard(Date.parse(lastUploadAt) / 1000) : "None yet"} />
      <Row label="Positions waiting" value={counts.pending} />
      <Row label="Positions uploaded" value={counts.done} />
      <Row label="Positions that couldn't upload" value={counts.parked} />
      {lastError && <Note tone="alert">Last error: {lastError}</Note>}
      <Button
        label={online ? "Upload now" : "No internet"}
        tone="success"
        onPress={uploadNow}
        disabled={!online}
        busy={online && uploading}
        busyLabel="Uploading…"
      />
    </Card>
  );
}

export default function SyncScreen() {
  return (
    <Screen title="Sync" back>
      <SyncCard />
    </Screen>
  );
}
