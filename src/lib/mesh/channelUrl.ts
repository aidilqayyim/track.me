// Channel QR link in the standard Meshtastic format:
// https://meshtastic.org/e/#<base64url ChannelSet{settings:[channel0], loraConfig}>
// Imports npm packages only, so Node's test runner can load it.
import { create, fromBinary, toBinary } from "@bufbuild/protobuf";
import { AppOnly, Channel } from "@meshtastic/protobufs";
import type { Config } from "@meshtastic/protobufs";

const URL_BASE = "https://meshtastic.org/e/";
const PRIVATE_CHANNEL_NAME = "TrackMe";
const FULL_POSITION_PRECISION = 32;

function toBase64Url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array {
  let b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  while (b64.length % 4 !== 0) b64 += "=";
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function buildChannelUrl(
  channel0: Channel.ChannelSettings,
  lora: Config.Config_LoRaConfig,
): string {
  const set = create(AppOnly.ChannelSetSchema, { settings: [channel0], loraConfig: lora });
  return URL_BASE + "#" + toBase64Url(toBinary(AppOnly.ChannelSetSchema, set));
}

export function parseChannelUrl(
  url: string,
): { channel0: Channel.ChannelSettings; lora: Config.Config_LoRaConfig } | null {
  const text = url.trim();
  const hash = text.indexOf("#");
  if (!text.startsWith(URL_BASE) || hash < 0) return null;
  try {
    const set = fromBinary(AppOnly.ChannelSetSchema, fromBase64Url(text.slice(hash + 1)));
    const channel0 = set.settings[0];
    if (!channel0 || !set.loraConfig) return null;
    return { channel0, lora: set.loraConfig };
  } catch {
    return null;
  }
}

export function isPrivatePsk(psk: Uint8Array | undefined): boolean {
  return psk !== undefined && (psk.length === 16 || psk.length === 32);
}

export function makePrivateChannel(randomKey: Uint8Array): Channel.ChannelSettings {
  if (randomKey.length !== 32) throw new Error("Private channel key must be 32 bytes");
  return create(Channel.ChannelSettingsSchema, {
    name: PRIVATE_CHANNEL_NAME,
    psk: randomKey,
    // Exact positions over LoRa. Unset means 0, which shares no position on the channel.
    moduleSettings: { positionPrecision: FULL_POSITION_PRECISION },
  });
}
