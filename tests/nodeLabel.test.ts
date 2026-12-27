import assert from "node:assert/strict";
import test from "node:test";
import { nodeLabel } from "../src/lib/mesh/nodeLabel.ts";
import { drawRank, type MeshNode } from "../src/lib/mesh/nodes.ts";

const heard = Math.floor(new Date(2026, 11, 28, 0, 3).getTime() / 1000);
const hiker: MeshNode = {
  nodeNum: 2,
  nodeId: "!a35af074",
  longName: "Meshtastic f074",
  shortName: "f074",
  lastHeard: heard,
  deviceRole: 0,
  batteryLevel: 63,
  snr: 6,
  rssi: -80,
  lat: 3,
  lon: 101,
};

test("a screen reader hears everything the row shows", () => {
  assert.equal(
    nodeLabel(hiker, "silent", undefined),
    "Meshtastic f074, Silent, last heard 28/12/2026, 12:03 AM, radio role Client, battery 63%, signal good",
  );
});

test("what isn't known is said, and your own device has no signal", () => {
  assert.equal(
    nodeLabel({ nodeNum: 3, nodeId: "!0000000b" }, "silent", undefined),
    "!0000000b, Silent, last heard unknown, radio role unknown, battery unknown, no signal reading, no GPS position yet",
  );
  assert.ok(!nodeLabel(hiker, "you", undefined).includes("signal"));
});

test("a node heard through others says how many hops", () => {
  assert.ok(nodeLabel({ ...hiker, hopsAway: 2 }, "online", undefined).includes("2 hops away, no signal reading"));
});

test("on the map a hiker in trouble is drawn over you, and you over everyone else", () => {
  const me = { nodeNum: 1 };
  const other = { nodeNum: 2 };
  assert.ok(drawRank(me, false, 1) > drawRank(other, false, 1));
  assert.ok(drawRank(other, true, 1) > drawRank(me, false, 1));
});
