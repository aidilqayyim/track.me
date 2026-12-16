import { test } from "node:test";
import assert from "node:assert/strict";
import { create, toBinary } from "@bufbuild/protobuf";
import { AppOnly, Channel, Config } from "@meshtastic/protobufs";
import {
  buildChannelUrl,
  isPrivatePsk,
  makePrivateChannel,
  parseChannelUrl,
} from "../src/lib/mesh/channelUrl.ts";

const PREFIX = "https://meshtastic.org/e/#";
const key = (n: number) => new Uint8Array(n).map((_, i) => (i * 37 + 251) & 0xff);

const channel = create(Channel.ChannelSettingsSchema, { name: "TrackMe", psk: key(32) });
const lora = create(Config.Config_LoRaConfigSchema, {
  region: Config.Config_LoRaConfig_RegionCode.MY_919,
  modemPreset: Config.Config_LoRaConfig_ModemPreset.LONG_FAST,
  usePreset: true,
});

test("buildChannelUrl then parseChannelUrl keeps name, key, region and preset", () => {
  const url = buildChannelUrl(channel, lora);
  const parsed = parseChannelUrl(url);
  assert.ok(parsed);
  assert.equal(parsed.channel0.name, "TrackMe");
  assert.deepEqual(parsed.channel0.psk, key(32));
  assert.equal(parsed.lora.region, Config.Config_LoRaConfig_RegionCode.MY_919);
  assert.equal(parsed.lora.modemPreset, Config.Config_LoRaConfig_ModemPreset.LONG_FAST);
});

test("buildChannelUrl uses the Meshtastic prefix and base64url without padding", () => {
  const url = buildChannelUrl(channel, lora);
  assert.ok(url.startsWith(PREFIX));
  assert.doesNotMatch(url.slice(PREFIX.length), /[+/=]/);
});

test("parseChannelUrl rejects non-Meshtastic text and bad base64", () => {
  assert.equal(parseChannelUrl("hello"), null);
  assert.equal(parseChannelUrl(PREFIX + "!!!"), null);
});

test("parseChannelUrl rejects a channel set without LoRa config", () => {
  const set = create(AppOnly.ChannelSetSchema, { settings: [channel] });
  const b64 = Buffer.from(toBinary(AppOnly.ChannelSetSchema, set)).toString("base64url");
  assert.equal(parseChannelUrl(PREFIX + b64), null);
});

test("isPrivatePsk is true only for 16 or 32 byte keys", () => {
  assert.equal(isPrivatePsk(undefined), false);
  assert.equal(isPrivatePsk(new Uint8Array([])), false);
  assert.equal(isPrivatePsk(new Uint8Array([1])), false);
  assert.equal(isPrivatePsk(key(5)), false);
  assert.equal(isPrivatePsk(key(16)), true);
  assert.equal(isPrivatePsk(key(32)), true);
});

test("makePrivateChannel names the channel TrackMe and needs a 32 byte key", () => {
  const ch = makePrivateChannel(key(32));
  assert.equal(ch.name, "TrackMe");
  assert.deepEqual(ch.psk, key(32));
  assert.throws(() => makePrivateChannel(key(31)));
});

test("makePrivateChannel shares full-precision positions (32 bits)", () => {
  const ch = makePrivateChannel(key(32));
  assert.equal(ch.moduleSettings?.positionPrecision, 32);
});

test("the QR link carries the private channel's position precision", () => {
  const parsed = parseChannelUrl(buildChannelUrl(makePrivateChannel(key(32)), lora));
  assert.ok(parsed);
  assert.equal(parsed.channel0.moduleSettings?.positionPrecision, 32);
});
