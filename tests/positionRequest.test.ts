import { test } from "node:test";
import assert from "node:assert/strict";
import { create, fromBinary, toBinary } from "@bufbuild/protobuf";
import { Mesh, Portnums } from "@meshtastic/protobufs";
import {
  cooldownLeftMs,
  encodePositionRequest,
  formatWait,
  positionFrom,
} from "../src/lib/mesh/positionRequest.ts";

const from = (payloadVariant: Mesh.FromRadio["payloadVariant"]) =>
  create(Mesh.FromRadioSchema, { payloadVariant });

function packet(fromNum: number, portnum: Portnums.PortNum, payload: Uint8Array) {
  return from({
    case: "packet",
    value: create(Mesh.MeshPacketSchema, {
      from: fromNum,
      payloadVariant: { case: "decoded", value: create(Mesh.DataSchema, { portnum, payload }) },
    }),
  });
}
const posBytes = (latitudeI: number, longitudeI: number) =>
  toBinary(Mesh.PositionSchema, create(Mesh.PositionSchema, { latitudeI, longitudeI }));

function decodeRequest(bytes: Uint8Array) {
  const toRadio = fromBinary(Mesh.ToRadioSchema, bytes);
  assert.equal(toRadio.payloadVariant.case, "packet");
  const pk = toRadio.payloadVariant.value as Mesh.MeshPacket;
  assert.equal(pk.payloadVariant.case, "decoded");
  const data = pk.payloadVariant.value as Mesh.Data;
  return { pk, data, position: fromBinary(Mesh.PositionSchema, data.payload) };
}

test("encodePositionRequest targets the node and asks for a reply", () => {
  const { pk, data, position } = decodeRequest(
    encodePositionRequest(0x1234, 77, { latitudeI: 29922400, longitudeI: 1017177700 }),
  );
  assert.equal(pk.to, 0x1234);
  assert.equal(pk.id, 77);
  assert.equal(pk.channel, 0);
  assert.equal(data.portnum, Portnums.PortNum.POSITION_APP);
  assert.equal(data.wantResponse, true);
  assert.equal(position.latitudeI, 29922400);
  assert.equal(position.longitudeI, 1017177700);
});

test("encodePositionRequest without an own fix sends an empty position", () => {
  const { position } = decodeRequest(encodePositionRequest(0x1234, 78));
  assert.ok(!position.latitudeI);
  assert.ok(!position.longitudeI);
});

test("positionFrom returns the fix from that node", () => {
  const fix = positionFrom(packet(0x1234, Portnums.PortNum.POSITION_APP, posBytes(29922400, 1017177700)), 0x1234);
  assert.ok(fix);
  assert.ok(Math.abs(fix.lat - 2.99224) < 1e-6);
  assert.ok(Math.abs(fix.lon - 101.71777) < 1e-6);
});

test("positionFrom ignores other nodes, other ports and no-fix positions", () => {
  const good = posBytes(29922400, 1017177700);
  assert.equal(positionFrom(packet(0x9999, Portnums.PortNum.POSITION_APP, good), 0x1234), null);
  assert.equal(positionFrom(packet(0x1234, Portnums.PortNum.TELEMETRY_APP, good), 0x1234), null);
  assert.equal(positionFrom(packet(0x1234, Portnums.PortNum.POSITION_APP, posBytes(0, 0)), 0x1234), null);
  assert.equal(
    positionFrom(from({ case: "nodeInfo", value: create(Mesh.NodeInfoSchema, { num: 0x1234 }) }), 0x1234),
    null,
  );
});

test("cooldownLeftMs counts down from 3 minutes", () => {
  assert.equal(cooldownLeftMs(undefined, 5), 0);
  assert.equal(cooldownLeftMs(1000, 1000), 180000);
  assert.equal(cooldownLeftMs(1000, 181000), 0);
  assert.equal(cooldownLeftMs(1000, 200000), 0);
});

test("formatWait rounds up to whole seconds", () => {
  assert.equal(formatWait(180000), "3:00");
  assert.equal(formatWait(161001), "2:42");
  assert.equal(formatWait(1), "0:01");
  assert.equal(formatWait(0), "0:00");
});
