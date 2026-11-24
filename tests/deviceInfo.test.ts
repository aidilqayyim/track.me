import { test } from "node:test";
import assert from "node:assert/strict";
import { create, toBinary } from "@bufbuild/protobuf";
import { Channel, Config, Mesh, Portnums, Telemetry } from "@meshtastic/protobufs";
import {
  applyFromRadio,
  formatBattery,
  nodeIdFromNum,
  type DeviceInfo,
} from "../src/lib/mesh/deviceInfo.ts";

const from = (payloadVariant: Mesh.FromRadio["payloadVariant"]) =>
  create(Mesh.FromRadioSchema, { payloadVariant });

test("nodeIdFromNum gives ! plus 8 lowercase hex digits", () => {
  assert.equal(nodeIdFromNum(0xa1b2c3d4), "!a1b2c3d4");
  assert.equal(nodeIdFromNum(0x1), "!00000001");
});

test("applyFromRadio folds the config dump into our own device info", () => {
  const msgs = [
    from({ case: "myInfo", value: create(Mesh.MyNodeInfoSchema, { myNodeNum: 5 }) }),
    from({
      case: "nodeInfo",
      value: create(Mesh.NodeInfoSchema, {
        num: 9,
        user: create(Mesh.UserSchema, { longName: "Other", shortName: "OT" }),
      }),
    }),
    from({
      case: "nodeInfo",
      value: create(Mesh.NodeInfoSchema, {
        num: 5,
        user: create(Mesh.UserSchema, {
          longName: "Hiker A",
          shortName: "HA",
          hwModel: Mesh.HardwareModel.HELTEC_V4,
        }),
        deviceMetrics: create(Telemetry.DeviceMetricsSchema, { batteryLevel: 80 }),
      }),
    }),
    from({
      case: "metadata",
      value: create(Mesh.DeviceMetadataSchema, { firmwareVersion: "2.7.26.x" }),
    }),
    from({
      case: "channel",
      value: create(Channel.ChannelSchema, {
        index: 1,
        settings: create(Channel.ChannelSettingsSchema, { name: "Second" }),
      }),
    }),
    from({
      case: "channel",
      value: create(Channel.ChannelSchema, {
        index: 0,
        settings: create(Channel.ChannelSettingsSchema, { name: "TrackMe" }),
      }),
    }),
    from({
      case: "config",
      value: create(Config.ConfigSchema, {
        payloadVariant: {
          case: "lora",
          value: create(Config.Config_LoRaConfigSchema, {
            region: Config.Config_LoRaConfig_RegionCode.MY_919,
          }),
        },
      }),
    }),
    from({ case: "configCompleteId", value: 3 }),
  ];
  const info = msgs.reduce<DeviceInfo>(applyFromRadio, {});
  assert.equal(info.nodeNum, 5);
  assert.equal(info.nodeId, "!00000005");
  assert.equal(info.longName, "Hiker A");
  assert.equal(info.shortName, "HA");
  assert.equal(info.hwModel, "HELTEC_V4");
  // The node list's battery can be stale; only live telemetry sets it.
  assert.equal(info.batteryLevel, undefined);
  assert.equal(info.firmwareVersion, "2.7.26.x");
  assert.equal(info.channel0?.name, "TrackMe");
  assert.equal(info.lora?.region, Config.Config_LoRaConfig_RegionCode.MY_919);
  assert.equal(info.configCompleteId, 3);
});

const telemetryPacket = (fromNum: number, batteryLevel: number) =>
  from({
    case: "packet",
    value: create(Mesh.MeshPacketSchema, {
      from: fromNum,
      payloadVariant: {
        case: "decoded",
        value: create(Mesh.DataSchema, {
          portnum: Portnums.PortNum.TELEMETRY_APP,
          payload: toBinary(
            Telemetry.TelemetrySchema,
            create(Telemetry.TelemetrySchema, {
              variant: {
                case: "deviceMetrics",
                value: create(Telemetry.DeviceMetricsSchema, { batteryLevel }),
              },
            }),
          ),
        }),
      },
    }),
  });

test("applyFromRadio takes live battery from our own telemetry packets", () => {
  const after = applyFromRadio({ nodeNum: 5, batteryLevel: 40 }, telemetryPacket(5, 87));
  assert.equal(after.batteryLevel, 87);
});

test("applyFromRadio ignores telemetry from other nodes", () => {
  const after = applyFromRadio({ nodeNum: 5, batteryLevel: 40 }, telemetryPacket(9, 12));
  assert.equal(after.batteryLevel, 40);
});

test("formatBattery shows plugged in above 100 and percent otherwise", () => {
  assert.equal(formatBattery(undefined), undefined);
  assert.equal(formatBattery(0), "0%");
  assert.equal(formatBattery(87), "87%");
  assert.equal(formatBattery(100), "100%");
  assert.equal(formatBattery(101), "Plugged in");
});

test("applyFromRadio ignores unknown variants", () => {
  const before: DeviceInfo = { nodeNum: 5, longName: "Hiker A" };
  const after = applyFromRadio(before, from({ case: "rebooted", value: true }));
  assert.deepEqual(after, before);
});
