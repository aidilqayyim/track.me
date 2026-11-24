// Meshtastic protobuf encode/decode for the BLE link.
// Imports npm packages only, so Node's test runner can load it.
import { create, fromBinary, toBinary } from "@bufbuild/protobuf";
import { Admin, Mesh, Portnums } from "@meshtastic/protobufs";

export function bytesToBase64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

export function base64ToBytes(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function encodeWantConfig(id: number): Uint8Array {
  return toBinary(
    Mesh.ToRadioSchema,
    create(Mesh.ToRadioSchema, {
      payloadVariant: { case: "wantConfigId", value: id },
    }),
  );
}

export function decodeFromRadio(bytes: Uint8Array): Mesh.FromRadio {
  return fromBinary(Mesh.FromRadioSchema, bytes);
}

export function encodeAdminToSelf(
  myNodeNum: number,
  admin: Admin.AdminMessage,
  packetId: number,
): Uint8Array {
  const data = create(Mesh.DataSchema, {
    portnum: Portnums.PortNum.ADMIN_APP,
    payload: toBinary(Admin.AdminMessageSchema, admin),
    wantResponse: true,
  });
  const packet = create(Mesh.MeshPacketSchema, {
    to: myNodeNum,
    from: 0,
    id: packetId,
    wantAck: true,
    payloadVariant: { case: "decoded", value: data },
  });
  return toBinary(
    Mesh.ToRadioSchema,
    create(Mesh.ToRadioSchema, {
      payloadVariant: { case: "packet", value: packet },
    }),
  );
}
