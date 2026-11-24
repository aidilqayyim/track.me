// Folds the Meshtastic config dump (FromRadio messages) into our own device info.
// Imports npm packages only, so Node's test runner can load it.
import { fromBinary } from "@bufbuild/protobuf";
import { Mesh, Portnums, Telemetry } from "@meshtastic/protobufs";
import type { Channel, Config } from "@meshtastic/protobufs";

// The node list in the config dump can hold an old battery value, so it is not used.
// While connected the device sends its own live device metrics as TELEMETRY_APP packets.
function applyOwnTelemetry(info: DeviceInfo, packet: Mesh.MeshPacket): DeviceInfo {
  if (info.nodeNum === undefined || packet.from !== info.nodeNum) return info;
  if (packet.payloadVariant.case !== "decoded") return info;
  const data = packet.payloadVariant.value;
  if (data.portnum !== Portnums.PortNum.TELEMETRY_APP) return info;
  try {
    const t = fromBinary(Telemetry.TelemetrySchema, data.payload);
    if (t.variant.case !== "deviceMetrics" || t.variant.value.batteryLevel === undefined) return info;
    return { ...info, batteryLevel: t.variant.value.batteryLevel };
  } catch {
    return info;
  }
}

export type DeviceInfo = {
  nodeNum?: number;
  nodeId?: string;
  longName?: string;
  shortName?: string;
  hwModel?: string;
  batteryLevel?: number;
  firmwareVersion?: string;
  channel0?: Channel.ChannelSettings;
  lora?: Config.Config_LoRaConfig;
  configCompleteId?: number;
};

/** Meshtastic reports battery level 101 when the device runs on external power. */
export function formatBattery(level: number | undefined): string | undefined {
  if (level === undefined) return undefined;
  return level > 100 ? "Plugged in" : `${level}%`;
}

export function nodeIdFromNum(num: number): string {
  return "!" + (num >>> 0).toString(16).padStart(8, "0");
}

export function applyFromRadio(info: DeviceInfo, msg: Mesh.FromRadio): DeviceInfo {
  const v = msg.payloadVariant;
  switch (v.case) {
    case "myInfo":
      return { ...info, nodeNum: v.value.myNodeNum, nodeId: nodeIdFromNum(v.value.myNodeNum) };
    case "nodeInfo": {
      if (info.nodeNum === undefined || v.value.num !== info.nodeNum) return info;
      const user = v.value.user;
      const next = { ...info };
      if (user) {
        next.longName = user.longName;
        next.shortName = user.shortName;
        next.hwModel = Mesh.HardwareModel[user.hwModel];
      }
      return next;
    }
    case "metadata":
      return { ...info, firmwareVersion: v.value.firmwareVersion };
    case "channel":
      return v.value.index === 0 ? { ...info, channel0: v.value.settings } : info;
    case "config":
      return v.value.payloadVariant.case === "lora"
        ? { ...info, lora: v.value.payloadVariant.value }
        : info;
    case "configCompleteId":
      return { ...info, configCompleteId: v.value };
    case "packet":
      return applyOwnTelemetry(info, v.value);
    default:
      return info;
  }
}
