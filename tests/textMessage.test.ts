import { test } from "node:test";
import assert from "node:assert/strict";
import { create, fromBinary, toBinary } from "@bufbuild/protobuf";
import { Mesh, Portnums } from "@meshtastic/protobufs";
import { BROADCAST, encodeChannelText, encodeText, routingFrom, textFrom } from "../src/lib/mesh/textMessage.ts";

test("encodeChannelText sends text to everyone on channel 0 with our packet ID", () => {
  const toRadio = fromBinary(Mesh.ToRadioSchema, encodeChannelText("[SOS] hi", 1234));
  assert.equal(toRadio.payloadVariant.case, "packet");
  const pk = toRadio.payloadVariant.value as Mesh.MeshPacket;
  assert.equal(pk.to, BROADCAST);
  assert.equal(pk.id, 1234);
  assert.equal(pk.channel, 0);
  const data = pk.payloadVariant.value as Mesh.Data;
  assert.equal(data.portnum, Portnums.PortNum.TEXT_MESSAGE_APP);
  assert.equal(new TextDecoder().decode(data.payload), "[SOS] hi");
});

const heard = (portnum: Portnums.PortNum, text: string, extra: Partial<Mesh.MeshPacket> = {}) =>
  create(Mesh.FromRadioSchema, {
    payloadVariant: {
      case: "packet",
      value: create(Mesh.MeshPacketSchema, {
        from: 0xa35af074,
        to: BROADCAST,
        id: 99,
        channel: 0,
        rxTime: 1_800_000_000,
        ...extra,
        payloadVariant: {
          case: "decoded",
          value: create(Mesh.DataSchema, { portnum, payload: new TextEncoder().encode(text) }),
        },
      }),
    },
  });

test("textFrom reads a heard text message", () => {
  assert.deepEqual(textFrom(heard(Portnums.PortNum.TEXT_MESSAGE_APP, "[SAFE] x")), {
    fromId: "!a35af074",
    packetId: 99,
    to: BROADCAST,
    channel: 0,
    text: "[SAFE] x",
    rxTime: 1_800_000_000,
  });
});

test("textFrom ignores other ports and packets with no ID", () => {
  assert.equal(textFrom(heard(Portnums.PortNum.POSITION_APP, "x")), null);
  assert.equal(textFrom(heard(Portnums.PortNum.TEXT_MESSAGE_APP, "x", { id: 0 })), null);
});

test("encodeText to a node asks for an ack", () => {
  const toRadio = fromBinary(Mesh.ToRadioSchema, encodeText({ text: "On my way", packetId: 1234, to: 0x0000000a, wantAck: true }));
  const pk = toRadio.payloadVariant.value as Mesh.MeshPacket;
  assert.equal(pk.to, 0x0000000a);
  assert.equal(pk.wantAck, true);
  assert.equal(pk.channel, 0);
  assert.equal(pk.id, 1234);
  const data = pk.payloadVariant.value as Mesh.Data;
  assert.equal(data.portnum, Portnums.PortNum.TEXT_MESSAGE_APP);
  assert.equal(new TextDecoder().decode(data.payload), "On my way");
});

test("encodeText to everyone uses BROADCAST", () => {
  const toRadio = fromBinary(Mesh.ToRadioSchema, encodeText({ text: "hi", packetId: 5, to: BROADCAST, wantAck: true }));
  assert.equal((toRadio.payloadVariant.value as Mesh.MeshPacket).to, 0xffffffff);
});

const routing = (requestId: number, errorReason: Mesh.Routing_Error, fromNum = 0x0a) =>
  create(Mesh.FromRadioSchema, {
    payloadVariant: {
      case: "packet",
      value: create(Mesh.MeshPacketSchema, {
        from: fromNum,
        to: 0x01,
        id: 777,
        payloadVariant: {
          case: "decoded",
          value: create(Mesh.DataSchema, {
            portnum: Portnums.PortNum.ROUTING_APP,
            requestId,
            payload: toBinary(Mesh.RoutingSchema, create(Mesh.RoutingSchema, { variant: { case: "errorReason", value: errorReason } })),
          }),
        },
      }),
    },
  });

test("routingFrom reads an ack", () => {
  assert.deepEqual(routingFrom(routing(1234, Mesh.Routing_Error.NONE)), { requestId: 1234, from: 10, errorReason: 0 });
});

test("routingFrom reads a failure", () => {
  assert.equal(routingFrom(routing(1234, Mesh.Routing_Error.MAX_RETRANSMIT))?.errorReason, 5);
});

test("routingFrom ignores text packets and routing with no requestId", () => {
  assert.equal(routingFrom(heard(Portnums.PortNum.TEXT_MESSAGE_APP, "x")), null);
  assert.equal(routingFrom(routing(0, Mesh.Routing_Error.NONE)), null);
});
