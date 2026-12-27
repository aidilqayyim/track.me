// Node table: every node our Heltec knows or hears, folded from FromRadio messages.
// Imports npm packages only, so Node's test runner can load it.
import { fromBinary } from "@bufbuild/protobuf";
import { Config, Mesh, Portnums, Telemetry } from "@meshtastic/protobufs";

export type MeshNode = {
  nodeNum: number;
  nodeId: string;
  longName?: string;
  shortName?: string;
  lat?: number;
  lon?: number;
  altitude?: number;
  lastHeard?: number;
  batteryLevel?: number;
  hopsAway?: number;
  /** LoRa signal (dB and dBm) of the last packet heard straight from this node, not through others. */
  snr?: number;
  rssi?: number;
  /** Meshtastic device role (`Config.Config_DeviceConfig_Role`), from the node's user info. */
  deviceRole?: number;
};

export type NodeTable = Record<number, MeshNode>;
export type NodeStatus = "you" | "online" | "silent";
export const STATUS_LABEL: Record<NodeStatus, string> = { you: "You", online: "Online", silent: "Silent" };

/** Which map dot lies on top when several are at one place: a hiker in trouble, then you, then the others. */
export function drawRank(node: { nodeNum: number }, inTrouble: boolean, myNodeNum: number | undefined): number {
  if (inTrouble) return 2;
  return node.nodeNum === myNodeNum ? 1 : 0;
}

const idOf = (num: number) => "!" + (num >>> 0).toString(16).padStart(8, "0");

function withNode(table: NodeTable, num: number, patch: Partial<MeshNode>): NodeTable {
  const prev = table[num] ?? { nodeNum: num, nodeId: idOf(num) };
  return { ...table, [num]: { ...prev, ...patch } };
}

function positionPatch(p: Mesh.Position | undefined): Partial<MeshNode> {
  if (!p) return {};
  const latI = p.latitudeI ?? 0;
  const lonI = p.longitudeI ?? 0;
  if (latI === 0 && lonI === 0) return {}; // no GPS fix
  return { lat: latI * 1e-7, lon: lonI * 1e-7, altitude: p.altitude };
}

function userPatch(u: Mesh.User | undefined): Partial<MeshNode> {
  return u ? { longName: u.longName, shortName: u.shortName, deviceRole: u.role } : {};
}

/** How a packet reached us: hops, and the signal when it came straight from the sender. */
function linkPatch(p: Mesh.MeshPacket): Partial<MeshNode> {
  if (!p.hopStart || p.hopStart < p.hopLimit) return {}; // Not known.
  const hopsAway = p.hopStart - p.hopLimit;
  if (hopsAway > 0) return { hopsAway, snr: undefined, rssi: undefined };
  return p.rxRssi ? { hopsAway, snr: p.rxSnr, rssi: p.rxRssi } : { hopsAway };
}

/** The connected device's own node number, from the myInfo message it sends first on connect. */
export function deviceOfMessage(msg: Mesh.FromRadio): number | undefined {
  return msg.payloadVariant.case === "myInfo" ? msg.payloadVariant.value.myNodeNum : undefined;
}

export function applyNodeUpdate(table: NodeTable, msg: Mesh.FromRadio, nowSec: number): NodeTable {
  const v = msg.payloadVariant;
  if (v.case === "nodeInfo") {
    const n = v.value;
    return withNode(table, n.num, {
      ...userPatch(n.user),
      ...positionPatch(n.position),
      ...(n.deviceMetrics?.batteryLevel !== undefined ? { batteryLevel: n.deviceMetrics.batteryLevel } : {}),
      ...(n.lastHeard ? { lastHeard: n.lastHeard } : {}),
      ...(n.hopsAway !== undefined ? { hopsAway: n.hopsAway } : {}),
      ...(n.hopsAway ? { snr: undefined, rssi: undefined } : n.snr ? { snr: n.snr } : {}),
    });
  }
  if (v.case !== "packet" || v.value.payloadVariant.case !== "decoded") return table;
  const packet = v.value;
  const data = v.value.payloadVariant.value;
  const heard = { lastHeard: packet.rxTime || nowSec, ...linkPatch(packet) };
  try {
    switch (data.portnum) {
      case Portnums.PortNum.POSITION_APP:
        return withNode(table, packet.from, {
          ...heard,
          ...positionPatch(fromBinary(Mesh.PositionSchema, data.payload)),
        });
      case Portnums.PortNum.NODEINFO_APP:
        return withNode(table, packet.from, {
          ...heard,
          ...userPatch(fromBinary(Mesh.UserSchema, data.payload)),
        });
      case Portnums.PortNum.TELEMETRY_APP: {
        const t = fromBinary(Telemetry.TelemetrySchema, data.payload);
        const battery =
          t.variant.case === "deviceMetrics" && t.variant.value.batteryLevel !== undefined
            ? { batteryLevel: t.variant.value.batteryLevel }
            : {};
        return withNode(table, packet.from, { ...heard, ...battery });
      }
      default:
        return table;
    }
  } catch {
    return table;
  }
}

export function nodeStatus(
  node: MeshNode,
  myNodeNum: number | undefined,
  nowSec: number,
  thresholdMinutes: number,
): NodeStatus {
  if (node.nodeNum === myNodeNum) return "you";
  if (node.lastHeard === undefined) return "silent";
  return nowSec - node.lastHeard <= thresholdMinutes * 60 ? "online" : "silent";
}

export function formatCoords(lat: number, lon: number): string {
  return `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
}

export function formatAgo(lastHeard: number | undefined, nowSec: number): string {
  if (lastHeard === undefined) return "never";
  const s = Math.max(0, nowSec - lastHeard);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  return `${Math.floor(s / 3600)} h ago`;
}

const RELAY_ROLES: number[] = [
  Config.Config_DeviceConfig_Role.ROUTER,
  Config.Config_DeviceConfig_Role.ROUTER_LATE,
  Config.Config_DeviceConfig_Role.REPEATER,
];

/** A device set up as a router or repeater: the relay station, with no app on it. */
export function isRelay(n: MeshNode): boolean {
  return n.deviceRole !== undefined && RELAY_ROLES.includes(n.deviceRole);
}

/** Devices in the "Everyone" chat: this phone's own device plus every other device heard since
 * pairing, leaving out relays (no app) and deleted nodes. */
export function chatMemberCount(nodes: MeshNode[], myNodeNum: number | undefined, sinceSec: number): number {
  const others = nodes.filter(
    (n) =>
      n.nodeNum !== myNodeNum && !n.nodeId.startsWith("deleted_") && !isRelay(n) && (n.lastHeard ?? 0) >= sinceSec,
  );
  return others.length + 1;
}

/** "3:47 pm" in the phone's local time. */
export function formatClock(epochSec: number): string {
  const d = new Date(epochSec * 1000);
  const h = d.getHours();
  return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

/** One terminal line per live position: "!a35af074  2.99222, 101.71768  3:47 pm". Null for anything else. */
export function positionLogLine(msg: Mesh.FromRadio, nowSec: number): string | null {
  const v = msg.payloadVariant;
  if (v.case !== "packet" || v.value.payloadVariant.case !== "decoded") return null;
  const data = v.value.payloadVariant.value;
  if (data.portnum !== Portnums.PortNum.POSITION_APP) return null;
  try {
    const p = positionPatch(fromBinary(Mesh.PositionSchema, data.payload));
    if (p.lat === undefined || p.lon === undefined) return null;
    return `${idOf(v.value.from)}  ${formatCoords(p.lat, p.lon)}  ${formatClock(v.value.rxTime || nowSec)}`;
  } catch {
    return null;
  }
}

export type LoraSignal = "Good" | "Fair" | "Bad";

const P = Config.Config_LoRaConfig_ModemPreset;
/** The weakest signal (SNR, dB) each preset can still decode; -17.5 for the rest. */
const SNR_LIMIT: Record<number, number> = {
  [P.VERY_LONG_SLOW]: -20,
  [P.LONG_SLOW]: -20,
  [P.MEDIUM_SLOW]: -15,
  [P.MEDIUM_FAST]: -12.5,
  [P.SHORT_SLOW]: -10,
  [P.SHORT_FAST]: -7.5,
  [P.SHORT_TURBO]: -7.5,
};

/** Signal in words, close to the Meshtastic app's rule. null: no reading. */
export function loraSignal(snr: number | undefined, rssi: number | undefined, preset: number | undefined): LoraSignal | null {
  if (snr === undefined) return null;
  const limit = (preset !== undefined ? SNR_LIMIT[preset] : undefined) ?? -17.5;
  const dbm = rssi ?? 0; // The device's own node list has no RSSI.
  if (snr > limit && dbm > -115) return "Good";
  return snr <= limit - 7.5 || dbm <= -120 ? "Bad" : "Fair";
}

/** Meshtastic device role in words, e.g. "Client" or "Router". */
export function deviceRoleText(role: number | undefined): string | undefined {
  const name = role === undefined ? undefined : Config.Config_DeviceConfig_Role[role];
  return name
    ?.split("_")
    .map((w) => w[0] + w.slice(1).toLowerCase())
    .join(" ");
}

/** "28/12/2026, 12:04 AM" in the phone's local time. */
export function formatHeard(epochSec: number): string {
  const d = new Date(epochSec * 1000);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()}, ${formatClock(epochSec).toUpperCase()}`;
}

/** Nodes whose name, short name or ID contains the search text. */
export function findNodes(nodes: MeshNode[], search: string): MeshNode[] {
  const q = search.trim().toLowerCase();
  if (!q) return nodes;
  return nodes.filter((n) => [n.longName, n.shortName, n.nodeId].some((t) => t?.toLowerCase().includes(q)));
}
