import { Alert } from "react-native";
import { Button } from "@/components/ui/Button";
import { Card, Hint, Screen } from "@/components/ui/layout";
import { useAlerts } from "@/context/AlertsContext";
import { useOkCheck } from "@/context/OkCheckContext";
import { useSos } from "@/context/SosContext";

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
    <Card>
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

export default function PreviewScreen() {
  return (
    <Screen title="Preview (dev only)" back>
      <PreviewCard />
    </Screen>
  );
}
