// Rules for the Connect page. Pure, so Node's test runner can load it.
import { Config } from "@meshtastic/protobufs";

/** Bluetooth signal bars: 3 strong, 2 fair, 1 weak, 0 no reading. */
export function signalLevel(rssi: number | null | undefined): 0 | 1 | 2 | 3 {
  if (rssi === null || rssi === undefined || rssi >= 0) return 0;
  if (rssi > -65) return 3;
  return rssi > -85 ? 2 : 1;
}

/** The radio's speed setting, e.g. "Long Range - Fast". */
export function presetText(lora: Config.Config_LoRaConfig | undefined): string | undefined {
  if (!lora) return undefined;
  const name = Config.Config_LoRaConfig_ModemPreset[lora.modemPreset];
  if (!lora.usePreset || !name) return "Custom";
  const words = name.split("_").map((w) => w[0] + w.slice(1).toLowerCase());
  const speed = words.pop();
  return `${words.join(" ")} Range - ${speed}`;
}

/** Connected to a device this phone hasn't saved: ask for a role, which saves it. A saved device
 * reconnecting is never asked, because saving again would start a new trip. */
export function needsRole(status: string, nodeId: string | undefined, pairing: { nodeId: string } | null): boolean {
  return status === "ready" && nodeId !== undefined && pairing?.nodeId !== nodeId;
}
