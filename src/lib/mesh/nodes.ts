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
  /** Meshtastic device role (`Config.Config_DeviceConfig_Role`), from the node's user info. */
  deviceRole?: number;
};

export type NodeTable = Record<number, MeshNode>;
export type NodeStatus = "you" | "online" | "silent";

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
    });
  }
  if (v.case !== "packet" || v.value.payloadVariant.case !== "decoded") return table;
  const packet = v.value;
  const data = v.value.payloadVariant.value;
  const heard = { lastHeard: packet.rxTime || nowSec };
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
