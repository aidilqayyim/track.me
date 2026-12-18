// Text messages on the mesh: sending one to everyone on channel 0, and reading heard ones.
// Imports npm packages only, so Node's test runner can load it.
import { create, toBinary } from "@bufbuild/protobuf";
import { Mesh, Portnums } from "@meshtastic/protobufs";

export const BROADCAST = 0xffffffff;

export type HeardText = {
  fromId: string;
  packetId: number;
  to: number;
  channel: number;
  text: string;
  /** The device's receive time (seconds), when it has one. */
  rxTime?: number;
};

const idOf = (num: number) => "!" + (num >>> 0).toString(16).padStart(8, "0");

/** A text message to every device on channel 0. The app picks the packet ID, so it can store the row. */
export function encodeChannelText(text: string, packetId: number): Uint8Array {
  const data = create(Mesh.DataSchema, {
    portnum: Portnums.PortNum.TEXT_MESSAGE_APP,
    payload: new TextEncoder().encode(text),
  });
  const packet = create(Mesh.MeshPacketSchema, {
    to: BROADCAST,
    from: 0,
    id: packetId,
    channel: 0,
    wantAck: false,
    payloadVariant: { case: "decoded", value: data },
  });
  return toBinary(Mesh.ToRadioSchema, create(Mesh.ToRadioSchema, { payloadVariant: { case: "packet", value: packet } }));
}

export function textFrom(msg: Mesh.FromRadio): HeardText | null {
  const v = msg.payloadVariant;
  if (v.case !== "packet" || !v.value.id) return null;
  const pv = v.value.payloadVariant;
  if (pv.case !== "decoded" || pv.value.portnum !== Portnums.PortNum.TEXT_MESSAGE_APP) return null;
  const out: HeardText = {
    fromId: idOf(v.value.from),
    packetId: v.value.id >>> 0,
    to: v.value.to >>> 0,
    channel: v.value.channel,
    text: new TextDecoder().decode(pv.value.payload),
  };
  if (v.value.rxTime) out.rxTime = v.value.rxTime;
  return out;
}
