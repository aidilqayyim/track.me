// Turns FromRadio messages into rows for the local cache and the Supabase upload.
// Imports npm packages only (plus erased types), so Node's test runner can load it.
import { fromBinary } from "@bufbuild/protobuf";
import { Mesh, Portnums, Telemetry } from "@meshtastic/protobufs";
import type { DeviceInfo } from "@/lib/mesh/deviceInfo";
import type { SavedPairing } from "@/lib/pairingStore";

export type NodePatch = {
  nodeId: string;
  nodeNum: number;
  longName?: string;
  shortName?: string;
  role?: "hiker" | "base";
  hwModel?: string;
  batteryLevel?: number;
  lastHeardAt?: string;
};

export type PositionRow = {
  node_id: string;
  packet_id: number;
  latitude: number;
  longitude: number;
  altitude_m: number | null;
  ground_speed: number | null;
  satellites: number | null;
  recorded_at: string;
  received_at: string;
  hop_count: number | null;
  snr: number | null;
  rssi: number | null;
};

export type CacheWrite = { node?: NodePatch; position?: PositionRow };

const idOf = (num: number) => "!" + (num >>> 0).toString(16).padStart(8, "0");
const isoSec = (s: number) => new Date(s * 1000).toISOString();
const nonZero = (v: number | undefined) => (v ? v : null);

function userFields(u: Mesh.User | undefined): Partial<NodePatch> {
  if (!u) return {};
  const out: Partial<NodePatch> = {};
  if (u.longName) out.longName = u.longName;
  if (u.shortName) out.shortName = u.shortName;
  if (u.hwModel) out.hwModel = Mesh.HardwareModel[u.hwModel];
  return out;
}

function nodeFromInfo(n: Mesh.NodeInfo): NodePatch {
  const node: NodePatch = { nodeId: idOf(n.num), nodeNum: n.num >>> 0, ...userFields(n.user) };
  const battery = n.deviceMetrics?.batteryLevel;
  if (battery !== undefined) node.batteryLevel = battery;
  if (n.lastHeard) node.lastHeardAt = isoSec(n.lastHeard);
  return node;
}

function positionRow(packet: Mesh.MeshPacket, p: Mesh.Position, receivedAt: string): PositionRow | undefined {
  const latI = p.latitudeI ?? 0;
  const lonI = p.longitudeI ?? 0;
  if ((latI === 0 && lonI === 0) || !packet.id) return undefined;
  return {
    node_id: idOf(packet.from),
    packet_id: packet.id >>> 0,
    latitude: latI / 1e7,
    longitude: lonI / 1e7,
    altitude_m: p.altitude ?? null,
    ground_speed: p.groundSpeed ?? null,
    satellites: p.satsInView ?? null,
    recorded_at: p.time ? isoSec(p.time) : receivedAt,
    received_at: receivedAt,
    hop_count: packet.hopStart > 0 ? packet.hopStart - packet.hopLimit : null,
    snr: nonZero(packet.rxSnr),
    rssi: nonZero(packet.rxRssi),
  };
}

export function rowsFromRadio(msg: Mesh.FromRadio, nowMs: number): CacheWrite {
  const v = msg.payloadVariant;
  if (v.case === "nodeInfo") return { node: nodeFromInfo(v.value) };
  if (v.case !== "packet" || v.value.payloadVariant.case !== "decoded") return {};
  const packet = v.value;
  const data = packet.payloadVariant.value as Mesh.Data;
  const receivedAt = packet.rxTime ? isoSec(packet.rxTime) : new Date(nowMs).toISOString();
  const heard: NodePatch = { nodeId: idOf(packet.from), nodeNum: packet.from >>> 0, lastHeardAt: receivedAt };
  try {
    switch (data.portnum) {
      case Portnums.PortNum.POSITION_APP: {
        const p = fromBinary(Mesh.PositionSchema, data.payload);
        const position = positionRow(packet, p, receivedAt);
        return position ? { node: heard, position } : { node: heard };
      }
      case Portnums.PortNum.NODEINFO_APP: {
        const u = fromBinary(Mesh.UserSchema, data.payload);
        return { node: { nodeId: heard.nodeId, nodeNum: heard.nodeNum, ...userFields(u), lastHeardAt: receivedAt } };
      }
      case Portnums.PortNum.TELEMETRY_APP: {
        const t = fromBinary(Telemetry.TelemetrySchema, data.payload);
        const battery = t.variant.case === "deviceMetrics" ? t.variant.value.batteryLevel : undefined;
        return battery === undefined
          ? { node: heard }
          : { node: { nodeId: heard.nodeId, nodeNum: heard.nodeNum, batteryLevel: battery, lastHeardAt: receivedAt } };
      }
      // The message itself is stored by the SOS code (5b-4); here only its sender is heard.
      case Portnums.PortNum.TEXT_MESSAGE_APP:
        return { node: heard };
      default:
        return {};
    }
  } catch {
    return {};
  }
}

/** This phone's own device. Never carries a heard time; only it carries the role. */
export function ownNodePatch(info: DeviceInfo, pairing: SavedPairing | null): NodePatch | null {
  if (info.nodeNum === undefined || info.nodeId === undefined) return null;
  const node: NodePatch = { nodeId: info.nodeId, nodeNum: info.nodeNum >>> 0 };
  if (info.longName) node.longName = info.longName;
  if (info.shortName) node.shortName = info.shortName;
  if (info.hwModel) node.hwModel = info.hwModel;
  if (info.batteryLevel !== undefined) node.batteryLevel = info.batteryLevel;
  if (pairing) node.role = pairing.role;
  return node;
}

/** Arguments for the upsert_node RPC. Missing fields are left out, so the stored value stays. */
export function toUpsertNodeParams(n: NodePatch): Record<string, string | number> {
  const p: Record<string, string | number> = { p_node_id: n.nodeId, p_node_num: n.nodeNum };
  if (n.longName !== undefined) p.p_long_name = n.longName;
  if (n.shortName !== undefined) p.p_short_name = n.shortName;
  if (n.role !== undefined) p.p_role = n.role;
  if (n.hwModel !== undefined) p.p_hw_model = n.hwModel;
  if (n.batteryLevel !== undefined) p.p_battery_level = n.batteryLevel;
  if (n.lastHeardAt !== undefined) p.p_last_heard_at = n.lastHeardAt;
  return p;
}
