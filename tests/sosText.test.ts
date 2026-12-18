import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_TEXT_BYTES, byteLength, parseSos, sosText } from "../src/lib/sos/text.ts";

const HIKER = { name: "Hiker A", nodeId: "!a35af074" };

test("the SOS carries the name, ID and position", () => {
  assert.equal(
    sosText("sos", HIKER, { lat: 2.992224, lon: 101.717681 }),
    "[SOS] Hiker A (!a35af074) needs help at 2.99222, 101.71768",
  );
  assert.equal(sosText("sos", HIKER), "[SOS] Hiker A (!a35af074) needs help. Position unknown");
});

test("the base's receipt, I'm coming and the hiker's safe message", () => {
  assert.equal(sosText("received", HIKER), "[RECEIVED] Base got the SOS from Hiker A (!a35af074)");
  assert.equal(sosText("coming", HIKER), "[COMING] Base is coming to Hiker A (!a35af074)");
  assert.equal(sosText("safe", HIKER), "[SAFE] Hiker A (!a35af074) is safe");
});

test("every kind parses back to its hiker", () => {
  for (const kind of ["sos", "received", "coming", "safe"] as const) {
    assert.deepEqual(parseSos(sosText(kind, HIKER)), { kind, nodeId: "!a35af074" });
  }
  assert.deepEqual(parseSos(sosText("sos", HIKER, { lat: -2.5, lon: 101.71768 })), {
    kind: "sos",
    nodeId: "!a35af074",
    lat: -2.5,
    lon: 101.71768,
  });
});

test("plain chat and unknown tags are not SOS messages", () => {
  assert.equal(parseSos("hello"), null);
  assert.equal(parseSos("[ALERT] Hiker A (!a35af074) lost signal"), null);
  assert.equal(parseSos("[SOS] no id here"), null);
});

test("a long name is cut so the text stays within 200 bytes", () => {
  const long = { name: "Ä".repeat(150), nodeId: "!a35af074" };
  for (const kind of ["sos", "received", "coming", "safe"] as const) {
    const t = sosText(kind, long, { lat: 2.99222, lon: 101.71768 });
    assert.ok(byteLength(t) <= MAX_TEXT_BYTES, `${kind}: ${byteLength(t)}`);
    assert.equal(parseSos(t)?.nodeId, "!a35af074");
  }
});

test("an SOS sent by the Are you OK? check says there was no response", () => {
  const t = sosText("sos", HIKER, { lat: 2.99222, lon: 101.71768 }, { noResponse: true });
  assert.equal(t, "[SOS] Hiker A (!a35af074) no response at 2.99222, 101.71768");
  assert.deepEqual(parseSos(t), { kind: "sos", nodeId: "!a35af074", lat: 2.99222, lon: 101.71768, noResponse: true });
  assert.equal(sosText("sos", HIKER, undefined, { noResponse: true }), "[SOS] Hiker A (!a35af074) no response. Position unknown");
  assert.equal(parseSos(sosText("sos", HIKER))?.noResponse, undefined);
});
