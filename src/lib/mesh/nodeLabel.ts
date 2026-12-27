// What a screen reader says for a node's row: everything the row shows. Pure, so Node's test runner can load it.
import { formatBattery } from "./deviceInfo.ts";
import { STATUS_LABEL, deviceRoleText, formatHeard, loraSignal, type MeshNode, type NodeStatus } from "./nodes.ts";

export function nodeLabel(n: MeshNode, status: NodeStatus, preset: number | undefined): string {
  const parts = [
    n.longName || n.nodeId,
    STATUS_LABEL[status],
    `last heard ${n.lastHeard === undefined ? "unknown" : formatHeard(n.lastHeard)}`,
    `radio role ${deviceRoleText(n.deviceRole) ?? "unknown"}`,
    `battery ${formatBattery(n.batteryLevel) ?? "unknown"}`,
  ];
  if (n.hopsAway) parts.push(n.hopsAway === 1 ? "1 hop away" : `${n.hopsAway} hops away`);
  if (status !== "you") {
    const signal = n.hopsAway ? null : loraSignal(n.snr, n.rssi, preset);
    parts.push(signal ? `signal ${signal.toLowerCase()}` : "no signal reading");
  }
  if (n.lat === undefined) parts.push("no GPS position yet");
  return parts.join(", ");
}
