// The device bar: connecting, syncing, reconnecting or an error. On the base it also says the
// signal-loss alerts are paused while its own device isn't connected.
import { useDevice } from "@/context/DeviceContext";
import { connectionBarText } from "@/lib/barText";
import type { TopBar } from "@/components/TopBars";

export function useConnectionBar(): TopBar | null {
  const { status, error, pairing } = useDevice();
  const bar = connectionBarText(status, error ?? undefined, pairing?.role === "base");
  return bar ? { key: "device", text: bar.text, tone: bar.tone } : null;
}
