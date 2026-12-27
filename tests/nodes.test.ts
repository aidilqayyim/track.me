import { test } from "node:test";
import assert from "node:assert/strict";
import { create, toBinary } from "@bufbuild/protobuf";
import { Config, Mesh, Portnums, Telemetry } from "@meshtastic/protobufs";
import {
  applyNodeUpdate,
  chatMemberCount,
  deviceRoleText,
  findNodes,
  formatHeard,
  loraSignal,
  deviceOfMessage,
  formatAgo,
  formatCoords,
  isRelay,
  nodeStatus,
  positionLogLine,
  type NodeTable,
} from "../src/lib/mesh/nodes.ts";

const NOW = 1_800_000_000;
const from = (payloadVariant: Mesh.FromRadio["payloadVariant"]) =>
  create(Mesh.FromRadioSchema, { payloadVariant });

function packet(fromNum: number, portnum: Portnums.PortNum, payload: Uint8Array, rxTime = 0) {
  return from({
    case: "packet",
    value: create(Mesh.MeshPacketSchema, {
      from: fromNum,
      rxTime,
      payloadVariant: { case: "decoded", value: create(Mesh.DataSchema, { portnum, payload }) },
    }),
  });
}
const pos = (lat: number, lon: number) =>
  toBinary(
    Mesh.PositionSchema,
    create(Mesh.PositionSchema, { latitudeI: Math.round(lat * 1e7), longitudeI: Math.round(lon * 1e7) }),
  );

test("nodeInfo fills name, position, battery, last heard and hops", () => {
  const t = applyNodeUpdate(
    {},
    from({
      case: "nodeInfo",
      value: create(Mesh.NodeInfoSchema, {
        num: 0xa1b2c3d4,
        user: create(Mesh.UserSchema, { longName: "Hiker A", shortName: "HA" }),
        position: create(Mesh.PositionSchema, { latitudeI: 30026100, longitudeI: 1017077200, altitude: 40 }),
        deviceMetrics: create(Telemetry.DeviceMetricsSchema, { batteryLevel: 77 }),
        lastHeard: NOW - 120,
        hopsAway: 1,
      }),
    }),
    NOW,
  );
  const n = t[0xa1b2c3d4];
  assert.equal(n.nodeId, "!a1b2c3d4");
  assert.equal(n.longName, "Hiker A");
  assert.equal(n.shortName, "HA");
  assert.ok(Math.abs(n.lat! - 3.00261) < 1e-9);
  assert.ok(Math.abs(n.lon! - 101.70772) < 1e-9);
  assert.equal(n.altitude, 40);
  assert.equal(n.batteryLevel, 77);
  assert.equal(n.lastHeard, NOW - 120);
  assert.equal(n.hopsAway, 1);
});

test("a position packet from an unknown node creates it with rx time", () => {
  const t = applyNodeUpdate({}, packet(5, Portnums.PortNum.POSITION_APP, pos(3.001, 101.7), NOW - 30), NOW);
  assert.equal(t[5].nodeId, "!00000005");
  assert.ok(Math.abs(t[5].lat! - 3.001) < 1e-7);
  assert.equal(t[5].lastHeard, NOW - 30);
});

test("a packet with rx time 0 uses the phone's time", () => {
  const t = applyNodeUpdate({}, packet(5, Portnums.PortNum.POSITION_APP, pos(3.001, 101.7)), NOW);
  assert.equal(t[5].lastHeard, NOW);
});

test("a 0,0 position (no GPS fix) sets no coordinates", () => {
  const t = applyNodeUpdate({}, packet(5, Portnums.PortNum.POSITION_APP, pos(0, 0), NOW), NOW);
  assert.equal(t[5].lat, undefined);
  assert.equal(t[5].lon, undefined);
});

test("a telemetry packet updates battery", () => {
  const telem = toBinary(
    Telemetry.TelemetrySchema,
    create(Telemetry.TelemetrySchema, {
      variant: { case: "deviceMetrics", value: create(Telemetry.DeviceMetricsSchema, { batteryLevel: 55 }) },
    }),
  );
  const t = applyNodeUpdate({ 5: { nodeNum: 5, nodeId: "!00000005" } }, packet(5, Portnums.PortNum.TELEMETRY_APP, telem, NOW), NOW);
  assert.equal(t[5].batteryLevel, 55);
});

test("a nodeinfo packet updates names", () => {
  const user = toBinary(Mesh.UserSchema, create(Mesh.UserSchema, { longName: "Base", shortName: "BS" }));
  const t = applyNodeUpdate({}, packet(7, Portnums.PortNum.NODEINFO_APP, user, NOW), NOW);
  assert.equal(t[7].longName, "Base");
  assert.equal(t[7].shortName, "BS");
});

test("an unrelated message returns the same table", () => {
  const table: NodeTable = { 5: { nodeNum: 5, nodeId: "!00000005" } };
  assert.equal(applyNodeUpdate(table, packet(5, Portnums.PortNum.TEXT_MESSAGE_APP, new Uint8Array([104])), NOW), table);
  assert.equal(applyNodeUpdate(table, from({ case: "configCompleteId", value: 1 }), NOW), table);
});

test("nodeStatus: you, online up to the threshold, silent after", () => {
  const n = { nodeNum: 5, nodeId: "!00000005", lastHeard: NOW - 600 };
  assert.equal(nodeStatus(n, 5, NOW, 10), "you");
  assert.equal(nodeStatus(n, 9, NOW, 10), "online");
  assert.equal(nodeStatus({ ...n, lastHeard: NOW - 601 }, 9, NOW, 10), "silent");
  assert.equal(nodeStatus({ ...n, lastHeard: undefined }, 9, NOW, 10), "silent");
});

test("formatCoords uses 5 decimals", () => {
  assert.equal(formatCoords(3.002611, 101.707729), "3.00261, 101.70773");
});

test("formatAgo", () => {
  assert.equal(formatAgo(undefined, NOW), "never");
  assert.equal(formatAgo(NOW - 59, NOW), "just now");
  assert.equal(formatAgo(NOW - 60, NOW), "1 min ago");
  assert.equal(formatAgo(NOW - 3599, NOW), "59 min ago");
  assert.equal(formatAgo(NOW - 7200, NOW), "2 h ago");
});

test("positionLogLine shows device ID, coordinates and a 12-hour clock time", () => {
  const rx = Math.floor(new Date(2026, 11, 16, 15, 47, 30).getTime() / 1000);
  const msg = from({
    case: "packet",
    value: create(Mesh.MeshPacketSchema, {
      from: 0xa35af074,
      rxTime: rx,
      payloadVariant: {
        case: "decoded",
        value: create(Mesh.DataSchema, { portnum: Portnums.PortNum.POSITION_APP, payload: pos(2.9922226, 101.7176808) }),
      },
    }),
  });
  assert.equal(positionLogLine(msg, NOW), "!a35af074  2.99222, 101.71768  3:47 pm");
});

test("positionLogLine falls back to now and handles midnight and noon", () => {
  const midnight = Math.floor(new Date(2026, 11, 16, 0, 5).getTime() / 1000);
  const noon = Math.floor(new Date(2026, 11, 16, 12, 0).getTime() / 1000);
  assert.equal(positionLogLine(packet(0x1, Portnums.PortNum.POSITION_APP, pos(3, 101)), midnight), "!00000001  3.00000, 101.00000  12:05 am");
  assert.equal(positionLogLine(packet(0x1, Portnums.PortNum.POSITION_APP, pos(3, 101)), noon), "!00000001  3.00000, 101.00000  12:00 pm");
});

test("positionLogLine ignores no-fix positions and other packets", () => {
  assert.equal(positionLogLine(packet(0x1, Portnums.PortNum.POSITION_APP, pos(0, 0)), NOW), null);
  assert.equal(positionLogLine(packet(0x1, Portnums.PortNum.TELEMETRY_APP, pos(3, 101)), NOW), null);
});

const myInfo = (num: number) => from({ case: "myInfo", value: create(Mesh.MyNodeInfoSchema, { myNodeNum: num }) });

test("deviceOfMessage reads the connected device's node number from myInfo", () => {
  assert.equal(deviceOfMessage(myInfo(0xf66fa0ac)), 0xf66fa0ac);
  assert.equal(deviceOfMessage(packet(5, Portnums.PortNum.POSITION_APP, pos(3, 101))), undefined);
});

test("a reconnect to the same device keeps every dot, even when the device re-sends a node without a position", () => {
  let t = applyNodeUpdate({}, packet(0xf66fa0ac, Portnums.PortNum.POSITION_APP, pos(3.0, 101.7), NOW), NOW);
  // After a power-off the Heltec re-sends itself with no GPS fix yet.
  t = applyNodeUpdate(t, from({ case: "nodeInfo", value: create(Mesh.NodeInfoSchema, { num: 0xf66fa0ac }) }), NOW + 60);
  assert.ok(Math.abs((t[0xf66fa0ac].lat ?? 0) - 3.0) < 1e-6);
  assert.ok(Math.abs((t[0xf66fa0ac].lon ?? 0) - 101.7) < 1e-6);
});

test("nodeInfo keeps the device role", () => {
  const t = applyNodeUpdate(
    {},
    from({
      case: "nodeInfo",
      value: create(Mesh.NodeInfoSchema, {
        num: 0x0b,
        user: create(Mesh.UserSchema, { longName: "Relay", shortName: "RL", role: Config.Config_DeviceConfig_Role.ROUTER }),
      }),
    }),
    NOW,
  );
  assert.equal(t[0x0b].deviceRole, Config.Config_DeviceConfig_Role.ROUTER);
});

test("isRelay is true for ROUTER, ROUTER_LATE and REPEATER only", () => {
  const R = Config.Config_DeviceConfig_Role;
  const n = (deviceRole?: number) => ({ nodeNum: 1, nodeId: "!00000001", deviceRole });
  assert.equal(isRelay(n(R.ROUTER)), true);
  assert.equal(isRelay(n(R.ROUTER_LATE)), true);
  assert.equal(isRelay(n(R.REPEATER)), true);
  assert.equal(isRelay(n(R.CLIENT)), false);
  assert.equal(isRelay(n(undefined)), false);
});

test("chatMemberCount counts this phone's device plus the devices heard since pairing", () => {
  const R = Config.Config_DeviceConfig_Role;
  const since = NOW - 600;
  const nodes = [
    { nodeNum: 1, nodeId: "!00000001", lastHeard: NOW - 5000 }, // own, heard before pairing: still counted
    { nodeNum: 2, nodeId: "!00000002", lastHeard: NOW - 10 }, // hiker heard since pairing
    { nodeNum: 3, nodeId: "!00000003", lastHeard: NOW - 5000 }, // heard before pairing
    { nodeNum: 4, nodeId: "!00000004", lastHeard: NOW - 10, deviceRole: R.ROUTER }, // relay: no app, can't chat
    { nodeNum: 5, nodeId: "deleted_00000005", lastHeard: NOW - 10 },
    { nodeNum: 6, nodeId: "!00000006" }, // never heard
  ];
  assert.equal(chatMemberCount(nodes, 1, since), 2);
  assert.equal(chatMemberCount([], 1, since), 1);
});

function heardPacket(hopStart: number, hopLimit: number, rxSnr: number, rxRssi: number) {
  return from({
    case: "packet",
    value: create(Mesh.MeshPacketSchema, {
      from: 7,
      hopStart,
      hopLimit,
      rxSnr,
      rxRssi,
      payloadVariant: {
        case: "decoded",
        value: create(Mesh.DataSchema, { portnum: Portnums.PortNum.POSITION_APP, payload: pos(3, 101) }),
      },
    }),
  });
}

test("a packet heard directly gives the signal, and a relayed one gives the hops instead", () => {
  let t = applyNodeUpdate({}, heardPacket(3, 3, 6.5, -80), NOW);
  assert.deepEqual([t[7].hopsAway, t[7].snr, t[7].rssi], [0, 6.5, -80]);
  // Relayed: the reading belongs to the relay, not to this node.
  t = applyNodeUpdate(t, heardPacket(3, 1, 9, -60), NOW);
  assert.deepEqual([t[7].hopsAway, t[7].snr, t[7].rssi], [2, undefined, undefined]);
  // A replayed or own packet has no reading: keep what we know.
  t = applyNodeUpdate(applyNodeUpdate({}, heardPacket(3, 3, 6.5, -80), NOW), heardPacket(0, 0, 0, 0), NOW);
  assert.deepEqual([t[7].hopsAway, t[7].snr, t[7].rssi], [0, 6.5, -80]);
});

test("the device's own node list gives the signal of a direct neighbour", () => {
  const info = (hopsAway: number, snr: number) =>
    applyNodeUpdate({}, from({ case: "nodeInfo", value: create(Mesh.NodeInfoSchema, { num: 7, hopsAway, snr }) }), NOW)[7].snr;
  assert.equal(info(0, 5.25), 5.25);
  assert.equal(info(2, 5.25), undefined);
  assert.equal(info(0, 0), undefined);
});

test("LoRa signal in words, by Meshtastic's rule", () => {
  const LONG_FAST = Config.Config_LoRaConfig_ModemPreset.LONG_FAST;
  assert.equal(loraSignal(6, -80, LONG_FAST), "Good");
  assert.equal(loraSignal(6, -117, LONG_FAST), "Fair");
  assert.equal(loraSignal(-19, -110, LONG_FAST), "Fair");
  assert.equal(loraSignal(-26, -110, LONG_FAST), "Bad");
  assert.equal(loraSignal(6, -121, LONG_FAST), "Bad");
  assert.equal(loraSignal(6, undefined, LONG_FAST), "Good");
  assert.equal(loraSignal(-10, -80, Config.Config_LoRaConfig_ModemPreset.SHORT_FAST), "Fair");
  assert.equal(loraSignal(undefined, undefined, LONG_FAST), null);
});

test("device role in words", () => {
  const R = Config.Config_DeviceConfig_Role;
  assert.equal(deviceRoleText(R.CLIENT), "Client");
  assert.equal(deviceRoleText(R.ROUTER_LATE), "Router Late");
  assert.equal(deviceRoleText(undefined), undefined);
});

test("last heard as a date and time", () => {
  const at = (h: number, m: number) => Math.floor(new Date(2026, 11, 8, h, m).getTime() / 1000);
  assert.equal(formatHeard(at(0, 4)), "08/12/2026, 12:04 AM");
  assert.equal(formatHeard(at(15, 30)), "08/12/2026, 3:30 PM");
});

test("find a node by name, short name or ID, in any letter case", () => {
  const list = [
    { nodeNum: 1, nodeId: "!a35aa0ac", longName: "Meshtastic a0ac", shortName: "a0ac" },
    { nodeNum: 2, nodeId: "!a35af074", longName: "Ali", shortName: "ALI" },
  ];
  const ids = (q: string) => findNodes(list, q).map((n) => n.nodeNum);
  assert.deepEqual(ids("  "), [1, 2]);
  assert.deepEqual(ids("MESH"), [1]);
  assert.deepEqual(ids("ali "), [2]);
  assert.deepEqual(ids("f074"), [2]);
  assert.deepEqual(ids("zz"), []);
});
