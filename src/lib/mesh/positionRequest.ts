// "Request position": ask one node for its position and recognise the answer.
// Imports npm packages only, so Node's test runner can load it.
import { create, fromBinary, toBinary } from "@bufbuild/protobuf";
import { Mesh, Portnums } from "@meshtastic/protobufs";

export const REQUEST_TIMEOUT_MS = 60_000;
// Meshtastic firmware 2.x answers position requests at most about once every 3 minutes.
export const COOLDOWN_MS = 180_000;
export const RESULT_SHOW_MS = 5_000;

export type OwnFix = { latitudeI: number; longitudeI: number; altitude?: number };

/** A position packet (ours, if known) to one node on channel 0, asking it to reply with its own. */
export function encodePositionRequest(to: number, packetId: number, mine?: OwnFix): Uint8Array {
  const position = create(Mesh.PositionSchema, mine ?? {});
  const data = create(Mesh.DataSchema, {
    portnum: Portnums.PortNum.POSITION_APP,
    payload: toBinary(Mesh.PositionSchema, position),
    wantResponse: true,
  });
  const packet = create(Mesh.MeshPacketSchema, {
    to,
    from: 0,
    id: packetId,
    channel: 0,
    wantAck: false,
    payloadVariant: { case: "decoded", value: data },
  });
  return toBinary(Mesh.ToRadioSchema, create(Mesh.ToRadioSchema, { payloadVariant: { case: "packet", value: packet } }));
}

/** The fix in a live position packet from `nodeNum`, or null (other node, other port, no fix). */
export function positionFrom(msg: Mesh.FromRadio, nodeNum: number): { lat: number; lon: number } | null {
  const v = msg.payloadVariant;
  if (v.case !== "packet" || v.value.from !== nodeNum) return null;
  const pv = v.value.payloadVariant;
  if (pv.case !== "decoded" || pv.value.portnum !== Portnums.PortNum.POSITION_APP) return null;
  try {
    const p = fromBinary(Mesh.PositionSchema, pv.value.payload);
    const latI = p.latitudeI ?? 0;
    const lonI = p.longitudeI ?? 0;
    if (latI === 0 && lonI === 0) return null;
    return { lat: latI * 1e-7, lon: lonI * 1e-7 };
  } catch {
    return null;
  }
}

export function cooldownLeftMs(lastAt: number | undefined, now: number): number {
  return lastAt === undefined ? 0 : Math.max(0, lastAt + COOLDOWN_MS - now);
}

export function formatWait(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
