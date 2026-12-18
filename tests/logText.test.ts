import { test } from "node:test";
import assert from "node:assert/strict";
import { countUnread, liveSuffix, logLine, type LogEntry } from "../src/lib/alerts/logText.ts";

const entry = (kind: LogEntry["kind"], minutes: number, threshold = 10): LogEntry => ({
  id: 1,
  at: "2026-12-17T08:00:00.000Z",
  kind,
  nodeId: "!a35af074",
  minutes,
  threshold,
});

test("silent lines show the count out of the threshold", () => {
  assert.equal(logLine(entry("silent", 1), "Hiker A"), "Hiker A silent 1/10 min");
  assert.equal(logLine(entry("silent", 5), "Hiker A"), "Hiker A silent 5/10 min");
});

test("the threshold line says the alert was raised", () => {
  assert.equal(logLine(entry("raised", 10), "Hiker A"), "Hiker A silent 10/10 min · alert raised");
});

test("heard again shows how long the node was silent", () => {
  assert.equal(logLine(entry("heard", 12), "Hiker A"), "Hiker A heard again after 12 min");
});

test("the live count shows out of the threshold, then plain minutes past it", () => {
  assert.equal(liveSuffix(7, 10), " · now 7/10");
  assert.equal(liveSuffix(10, 10), " · now 10/10");
  assert.equal(liveSuffix(14, 10), " · now 14 min");
});

test("stopping the watch says the hiker checked in", () => {
  assert.equal(logLine(entry("stopped", 0), "Hiker A"), "Hiker A checked in · stopped watching");
});

test("countUnread counts silent and alert lines newer than the last one seen", () => {
  const log: LogEntry[] = [
    { ...entry("stopped", 0), id: 5 },
    { ...entry("heard", 3), id: 4 },
    { ...entry("raised", 10), id: 3 },
    { ...entry("silent", 2), id: 2 },
    { ...entry("silent", 1), id: 1 },
  ];
  assert.equal(countUnread(log, 0), 3);
  assert.equal(countUnread(log, 2), 1);
  assert.equal(countUnread(log, 5), 0);
  assert.equal(countUnread([], 0), 0);
});

test("SOS lines on the base", () => {
  assert.equal(logLine(entry("sos", 0), "Hiker A"), "Hiker A sent SOS");
  assert.equal(logLine(entry("coming", 0), "Hiker A"), "I'm coming sent to Hiker A");
  assert.equal(logLine(entry("safe", 0), "Hiker A"), "Hiker A is safe");
});

test("SOS lines on the hiker", () => {
  assert.equal(logLine(entry("sos-sent", 0), "Me"), "You sent SOS");
  assert.equal(logLine(entry("sos-reached", 0), "Me"), "SOS reached base station");
  assert.equal(logLine(entry("sos-coming", 0), "Me"), "Base responded · help is coming");
  assert.equal(logLine(entry("sos-safe", 0), "Me"), "You marked yourself safe");
});

test("an SOS and the base's answers count as unread", () => {
  const log: LogEntry[] = [
    { ...entry("sos-coming", 0), id: 4 },
    { ...entry("sos-reached", 0), id: 3 },
    { ...entry("sos", 0), id: 2 },
    { ...entry("safe", 0), id: 1 },
  ];
  assert.equal(countUnread(log, 0), 3);
});


test("Are you OK? lines", () => {
  assert.equal(logLine(entry("sos-noresponse", 0), "Hiker A"), "Hiker A sent SOS · no response from hiker");
  assert.equal(logLine(entry("ok-answered", 0), "Me"), "Are you OK? · answered");
  assert.equal(logLine(entry("ok-noresponse", 0), "Me"), "No response · SOS sent");
  const log: LogEntry[] = [
    { ...entry("sos-noresponse", 0), id: 2 },
    { ...entry("ok-answered", 0), id: 1 },
  ];
  assert.equal(countUnread(log, 0), 1);
});
