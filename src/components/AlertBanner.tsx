// The red bar while an SOS or signal-loss alert is open and its box is closed. Tap to reopen.
// An SOS comes first.
import type { TopBar } from "@/components/TopBars";
import { useAlerts } from "@/context/AlertsContext";
import { useNodes } from "@/context/NodesContext";
import { useSos } from "@/context/SosContext";
import { silentMinutes } from "@/lib/alerts/watch";

export function useAlertBar(): TopBar | null {
  const { enabled, openAlerts, dialog, watch, reopenDialog } = useAlerts();
  const { nodes, nowSec } = useNodes();
  const sos = useSos();
  if (!enabled || sos.dialog.length > 0 || dialog.length > 0) return null;
  const nameOf = (id: string) => {
    const n = nodes.find((x) => x.nodeId === id);
    return n?.longName || n?.shortName || id;
  };

  if (sos.open.length > 0) {
    const name = nameOf(sos.open[0].nodeId);
    return {
      key: "alert",
      text: sos.open.length === 1 ? `SOS · ${name} needs help` : `SOS · ${sos.open.length} hikers need help`,
      tone: "danger",
      icon: "warning",
      label: "Show SOS",
      onPress: sos.reopenDialog,
    };
  }
  if (openAlerts.length > 0) {
    const first = openAlerts[0];
    const name = nameOf(first.nodeId);
    const minutes = silentMinutes(watch[first.nodeId], nowSec * 1000);
    return {
      key: "alert",
      text:
        openAlerts.length === 1
          ? `${name} silent · ${minutes} min`
          : `${openAlerts.length} hikers silent · ${name} and others`,
      tone: "danger",
      icon: "warning",
      label: "Show signal-loss alerts",
      onPress: reopenDialog,
    };
  }
  return null;
}
