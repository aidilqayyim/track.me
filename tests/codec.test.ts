import { test } from "node:test";
import assert from "node:assert/strict";
import { create, fromBinary, toBinary } from "@bufbuild/protobuf";
import { Admin, Mesh, Portnums } from "@meshtastic/protobufs";
import {
  base64ToBytes,
  bytesToBase64,
  decodeFromRadio,
  encodeAdminToSelf,
  encodeWantConfig,
} from "../src/lib/mesh/codec.ts";

test("base64 round trip keeps every byte", () => {
  const bytes = new Uint8Array([0, 1, 254, 255]);
  assert.deepEqual(base64ToBytes(bytesToBase64(bytes)), bytes);
});

test("decodeFromRadio reads config_complete_id", () => {
  const msg = create(Mesh.FromRadioSchema, {
    payloadVariant: { case: "configCompleteId", value: 42 },
  });
  const decoded = decodeFromRadio(toBinary(Mesh.FromRadioSchema, msg));
  assert.equal(decoded.payloadVariant.case, "configCompleteId");
  assert.equal(decoded.payloadVariant.value, 42);
});

test("encodeWantConfig sets want_config_id", () => {
  const radio = fromBinary(Mesh.ToRadioSchema, encodeWantConfig(7));
  assert.equal(radio.payloadVariant.case, "wantConfigId");
  assert.equal(radio.payloadVariant.value, 7);
});

test("encodeAdminToSelf wraps an admin message for our own node", () => {
  const admin = create(Admin.AdminMessageSchema, {
    payloadVariant: { case: "beginEditSettings", value: true },
  });
  const radio = fromBinary(
    Mesh.ToRadioSchema,
    encodeAdminToSelf(0x1234, admin, 99),
  );
  assert.equal(radio.payloadVariant.case, "packet");
  const packet = radio.payloadVariant.value as Mesh.MeshPacket;
  assert.equal(packet.to, 0x1234);
  assert.equal(packet.id, 99);
  assert.equal(packet.payloadVariant.case, "decoded");
  const data = packet.payloadVariant.value as Mesh.Data;
  assert.equal(data.portnum, Portnums.PortNum.ADMIN_APP);
  assert.equal(data.wantResponse, true);
  const inner = fromBinary(Admin.AdminMessageSchema, data.payload);
  assert.equal(inner.payloadVariant.case, "beginEditSettings");
  assert.equal(inner.payloadVariant.value, true);
});
