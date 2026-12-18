import { test } from "node:test";
import assert from "node:assert/strict";
import { create, toBinary } from "@bufbuild/protobuf";
import { Mesh, Portnums, Telemetry } from "@meshtastic/protobufs";
import { ownNodePatch, rowsFromRadio, toUpsertNodeParams } from "../src/lib/sync/rows.ts";

const NOW_MS = 1_800_000_000_000;
const iso = (s: number) => new Date(s * 1000).toISOString();
const NODE = 0xa1b2c3d4;

const from = (payloadVariant: Mesh.FromRadio["payloadVariant"]) =>
  create(Mesh.FromRadioSchema, { payloadVariant });

type PacketOpts = Partial<{
  id: number;
  rxTime: number;
  rxSnr: number;
  rxRssi: number;
  hopStart: number;
  hopLimit: number;
}>;

function packet(portnum: Portnums.PortNum, payload: Uint8Array, o: PacketOpts = {}) {
  return from({
    case: "packet",
    value: create(Mesh.MeshPacketSchema, {
      from: NODE,
      id: o.id ?? 77,
      rxTime: o.rxTime ?? 1_799_999_990,
      rxSnr: o.rxSnr ?? 6.5,
      rxRssi: o.rxRssi ?? -90,
      hopStart: o.hopStart ?? 3,
      hopLimit: o.hopLimit ?? 1,
      payloadVariant: { case: "decoded", value: create(Mesh.DataSchema, { portnum, payload }) },
    }),
  });
}

const position = (p: Partial<Mesh.Position> = {}) =>
  toBinary(
    Mesh.PositionSchema,
    create(Mesh.PositionSchema, {
      latitudeI: 30000000,
      longitudeI: 1017000000,
      altitude: 40,
      groundSpeed: 2,
      satsInView: 9,
      time: 1_799_999_980,
      ...p,
    }),
  );

test("position packet gives node and row", () => {
  const w = rowsFromRadio(packet(Portnums.PortNum.POSITION_APP, position()), NOW_MS);
  assert.deepEqual(w.position, {
    node_id: "!a1b2c3d4",
    packet_id: 77,
    latitude: 3,
    longitude: 101.7,
    altitude_m: 40,
    ground_speed: 2,
    satellites: 9,
    recorded_at: iso(1_799_999_980),
    received_at: iso(1_799_999_990),
    hop_count: 2,
    snr: 6.5,
    rssi: -90,
  });
  assert.deepEqual(w.node, { nodeId: "!a1b2c3d4", nodeNum: NODE, lastHeardAt: iso(1_799_999_990) });
});

test("same packet at a later phone time gives the same row", () => {
  const msg = packet(Portnums.PortNum.POSITION_APP, position());
  assert.deepEqual(rowsFromRadio(msg, NOW_MS + 60_000).position, rowsFromRadio(msg, NOW_MS).position);
});

test("no GPS time falls back to rxTime, then phone time", () => {
  const a = rowsFromRadio(packet(Portnums.PortNum.POSITION_APP, position({ time: 0 })), NOW_MS);
  assert.equal(a.position?.recorded_at, iso(1_799_999_990));
  assert.equal(a.position?.recorded_at, a.position?.received_at);
  const b = rowsFromRadio(
    packet(Portnums.PortNum.POSITION_APP, position({ time: 0 }), { rxTime: 0 }),
    NOW_MS,
  );
  const now = new Date(NOW_MS).toISOString();
  assert.equal(b.position?.recorded_at, now);
  assert.equal(b.position?.received_at, now);
  assert.equal(b.node?.lastHeardAt, now);
});

test("no fix or packet id 0 gives no position", () => {
  const noFix = rowsFromRadio(
    packet(Portnums.PortNum.POSITION_APP, position({ latitudeI: 0, longitudeI: 0 })),
    NOW_MS,
  );
  assert.equal(noFix.position, undefined);
  assert.equal(noFix.node?.lastHeardAt, iso(1_799_999_990));
  const noId = rowsFromRadio(packet(Portnums.PortNum.POSITION_APP, position(), { id: 0 }), NOW_MS);
  assert.equal(noId.position, undefined);
});

test("missing optional fields become null", () => {
  const payload = toBinary(
    Mesh.PositionSchema,
    create(Mesh.PositionSchema, { latitudeI: 30000000, longitudeI: 1017000000, satsInView: 0, time: 1 }),
  );
  const w = rowsFromRadio(
    packet(Portnums.PortNum.POSITION_APP, payload, { hopStart: 0, rxSnr: 0, rxRssi: 0 }),
    NOW_MS,
  );
  assert.equal(w.position?.hop_count, null);
  assert.equal(w.position?.snr, null);
  assert.equal(w.position?.rssi, null);
  assert.equal(w.position?.altitude_m, null);
  assert.equal(w.position?.ground_speed, null);
  assert.equal(w.position?.satellites, 0);
});

test("config dump node_info gives a node and never a position", () => {
  const info = (lastHeard: number) =>
    from({
      case: "nodeInfo",
      value: create(Mesh.NodeInfoSchema, {
        num: NODE,
        user: create(Mesh.UserSchema, {
          longName: "Ali",
          shortName: "ALI",
          hwModel: Mesh.HardwareModel.HELTEC_V4,
        }),
        position: create(Mesh.PositionSchema, { latitudeI: 30000000, longitudeI: 1017000000 }),
        deviceMetrics: create(Telemetry.DeviceMetricsSchema, { batteryLevel: 80 }),
        lastHeard,
      }),
    });
  const w = rowsFromRadio(info(1_799_999_000), NOW_MS);
  assert.equal(w.position, undefined);
  assert.deepEqual(w.node, {
    nodeId: "!a1b2c3d4",
    nodeNum: NODE,
    longName: "Ali",
    shortName: "ALI",
    hwModel: "HELTEC_V4",
    batteryLevel: 80,
    lastHeardAt: iso(1_799_999_000),
  });
  const never = rowsFromRadio(info(0), NOW_MS);
  assert.equal("lastHeardAt" in (never.node ?? {}), false);
});

test("NODEINFO_APP and TELEMETRY_APP give node patches", () => {
  const user = toBinary(
    Mesh.UserSchema,
    create(Mesh.UserSchema, { longName: "Ali", shortName: "ALI", hwModel: Mesh.HardwareModel.HELTEC_V4 }),
  );
  assert.deepEqual(rowsFromRadio(packet(Portnums.PortNum.NODEINFO_APP, user), NOW_MS), {
    node: {
      nodeId: "!a1b2c3d4",
      nodeNum: NODE,
      longName: "Ali",
      shortName: "ALI",
      hwModel: "HELTEC_V4",
      lastHeardAt: iso(1_799_999_990),
    },
  });
  const tel = toBinary(
    Telemetry.TelemetrySchema,
    create(Telemetry.TelemetrySchema, {
      variant: { case: "deviceMetrics", value: create(Telemetry.DeviceMetricsSchema, { batteryLevel: 55 }) },
    }),
  );
  assert.deepEqual(rowsFromRadio(packet(Portnums.PortNum.TELEMETRY_APP, tel), NOW_MS), {
    node: { nodeId: "!a1b2c3d4", nodeNum: NODE, batteryLevel: 55, lastHeardAt: iso(1_799_999_990) },
  });
});

test("a text message marks its sender heard, so the sender exists when the message uploads", () => {
  const text = packet(Portnums.PortNum.TEXT_MESSAGE_APP, new TextEncoder().encode("hi"));
  const w = rowsFromRadio(text, NOW_MS);
  assert.equal(w.node?.nodeId, "!a1b2c3d4");
  assert.equal(w.node?.nodeNum, NODE);
  assert.equal(w.position, undefined);
});

test("other messages give nothing", () => {
  const myInfo = from({ case: "myInfo", value: create(Mesh.MyNodeInfoSchema, { myNodeNum: 5 }) });
  assert.deepEqual(rowsFromRadio(myInfo, NOW_MS), {});
  const broken = packet(Portnums.PortNum.POSITION_APP, new Uint8Array([0xff, 0xff, 0xff]));
  assert.deepEqual(rowsFromRadio(broken, NOW_MS), {});
});

test("ownNodePatch", () => {
  const info = {
    nodeNum: 5,
    nodeId: "!00000005",
    longName: "Base",
    shortName: "BS",
    hwModel: "HELTEC_V4",
    batteryLevel: 90,
  };
  const pairing = {
    deviceId: "dev",
    nodeId: "!00000005",
    role: "base" as const,
    thresholdMinutes: 10,
    pairedAt: "2026-11-25T00:00:00.000Z",
  };
  assert.deepEqual(ownNodePatch(info, pairing), {
    nodeId: "!00000005",
    nodeNum: 5,
    longName: "Base",
    shortName: "BS",
    hwModel: "HELTEC_V4",
    batteryLevel: 90,
    role: "base",
  });
  assert.equal("role" in (ownNodePatch(info, null) ?? {}), false);
  assert.equal(ownNodePatch({ nodeId: "!00000005" }, pairing), null);
  assert.equal(ownNodePatch({ nodeNum: 5 }, pairing), null);
});

test("toUpsertNodeParams", () => {
  assert.deepEqual(
    toUpsertNodeParams({
      nodeId: "!00000005",
      nodeNum: 5,
      longName: "Base",
      shortName: "BS",
      role: "base",
      hwModel: "HELTEC_V4",
      batteryLevel: 90,
      lastHeardAt: "2026-11-25T00:00:00.000Z",
    }),
    {
      p_node_id: "!00000005",
      p_node_num: 5,
      p_long_name: "Base",
      p_short_name: "BS",
      p_role: "base",
      p_hw_model: "HELTEC_V4",
      p_battery_level: 90,
      p_last_heard_at: "2026-11-25T00:00:00.000Z",
    },
  );
  assert.deepEqual(toUpsertNodeParams({ nodeId: "!00000005", nodeNum: 5 }), {
    p_node_id: "!00000005",
    p_node_num: 5,
  });
});
