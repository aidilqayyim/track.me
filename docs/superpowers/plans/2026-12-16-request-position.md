# Request Position Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The base phone can ask one node for its position from the Nodes tab, and sees the request and its result on the Map.

**Architecture:** A pure module encodes the Meshtastic position request and recognises the answer, so it's testable with Node. A small React context, inside `NodesProvider`, owns the one active request: send, wait up to 60 s for a position from that node, then success or error, plus a 3-minute cooldown per node. The Nodes tab starts a request and switches to the Map, and the Map centres on the node and draws the status above its dot with a MapLibre `Marker`.

**Tech Stack:** Expo + React Native, TypeScript, NativeWind, `@meshtastic/protobufs` with `@bufbuild/protobuf`, `@maplibre/maplibre-react-native` 11.5.1 (`Marker`, `CameraRef.easeTo`), expo-router, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-16-request-position-design.md`

## Global Constraints

- Build only after the Phase 4 test and commit (brief, Phase 3 "Agreed addition").
- Yarn only. **No new packages.** Icons are text glyphs (✓, ✕) and React Native's `ActivityIndicator`.
- Button only when `pairing?.role === "base"`, never on the own node (`nodeNum === myNodeNum`). Shown for silent nodes too.
- Timeout `60_000` ms. Cooldown `180_000` ms per node. Result shown `5_000` ms.
- Copy, exact: button `Request position`, while cooling down `Wait m:ss`, pending `Requesting…`, success `Location updated!`, failure `Error`.
- Colours: success all green (`#16a34a`), failure all red (`#dc2626`), the icon and the text.
- Success = any decoded `POSITION_APP` packet from that node with a non-zero fix, received after sending and before the timeout.
- No database change, nothing new uploaded. No commit unless the user asks.

## Review Focus

1. Base taps while its Heltec is disconnected: expect `Error` right away, and the cooldown still starts. Task 3 pins it.
2. The node has no known position: the indicator shows at the top of the map, and on success the map centres on the new position. Task 4 pins it.
3. A second node is requested while the first is still pending: the new request replaces the old one, and the old one's timeout must not later mark the new one as an error. Task 3 pins it.
4. A regular broadcast from the node arrives instead of the reply: counts as success. A position from a *different* node doesn't. Task 1 pins it.
5. A `0,0` position (node without a GPS fix) doesn't count as success. Task 1 pins it.

---

### Task 1: Pure request helpers

**Files:**
- Create: `src/lib/mesh/positionRequest.ts` (npm imports only, like `codec.ts`)
- Test: `tests/positionRequest.test.ts`

**Interfaces:**
- Produces:
  - `export const REQUEST_TIMEOUT_MS = 60_000; export const COOLDOWN_MS = 180_000; export const RESULT_SHOW_MS = 5_000;`
  - `export type OwnFix = { latitudeI: number; longitudeI: number; altitude?: number };`
  - `export function encodePositionRequest(to: number, packetId: number, mine?: OwnFix): Uint8Array`: a `ToRadio` with a `MeshPacket` `{ to, id: packetId, channel: 0, decoded: Data { portnum: POSITION_APP, payload: Position(mine or empty), wantResponse: true } }`.
  - `export function positionFrom(msg: Mesh.FromRadio, nodeNum: number): { lat: number; lon: number } | null`
  - `export function cooldownLeftMs(lastAt: number | undefined, now: number): number`: `max(0, lastAt + COOLDOWN_MS - now)`, `0` when undefined.
  - `export function formatWait(ms: number): string`: whole seconds rounded up, `m:ss`.

- [ ] **Step 1: Write the failing tests** (build `FromRadio` with `create(Mesh.FromRadioSchema, …)` as in `tests/nodes.test.ts`):
  - `encodePositionRequest targets the node and asks for a reply`: decode the bytes with `fromBinary(Mesh.ToRadioSchema, …)`; packet `to === 0x1234`, `id === 77`, `channel === 0`; data `portnum === POSITION_APP`, `wantResponse === true`; the payload decodes to a `Position` with `latitudeI === 29922400` when `mine = { latitudeI: 29922400, longitudeI: 1017177700 }`.
  - `encodePositionRequest without an own fix sends an empty position`: payload decodes with `latitudeI` 0 or undefined.
  - `positionFrom returns the fix from that node`: a POSITION_APP packet `from: 0x1234` with `latitudeI 29922400, longitudeI 1017177700` → `{ lat ≈ 2.99224, lon ≈ 101.71777 }`.
  - `positionFrom ignores other nodes, other ports and no-fix positions`: `from: 0x9999` → null; a `TELEMETRY_APP` packet from `0x1234` → null; a position `0,0` from `0x1234` → null; a `nodeInfo` message → null.
  - `cooldownLeftMs counts down from 3 minutes`: `(undefined, 5) → 0`; `(1000, 1000) → 180000`; `(1000, 181000) → 0`; `(1000, 200000) → 0`.
  - `formatWait rounds up to whole seconds`: `180000 → "3:00"`, `161001 → "2:42"`, `1 → "0:01"`, `0 → "0:00"`.

- [ ] **Step 2: Run and see them fail**
  Run: `node --test tests/positionRequest.test.ts`
  Expected: FAIL, module not found.

- [ ] **Step 3: Implement `src/lib/mesh/positionRequest.ts`** with the signatures above. `encodePositionRequest` follows `encodeAdminToSelf` in `codec.ts`. Use `from: 0`, `wantAck: false`. `positionFrom` decodes the payload in a `try`, and returns null on a decode error.

- [ ] **Step 4: Run and see them pass**
  Run: `node --test tests/*.test.ts` then `yarn typecheck`
  Expected: all pass, no type errors.

### Task 2: Send a mesh packet from the device context

**Files:**
- Modify: `src/context/DeviceContext.tsx` (type `DeviceContextValue` at about line 30, and the value object)

**Interfaces:**
- Produces: `sendToMesh(bytes: Uint8Array): Promise<void>` on `useDevice()`. It throws `Error("Connect to your device first")` when there's no link or `status !== "ready"`, otherwise `await link.sendToRadio(bytes)`.

- [ ] **Step 1: Add `sendToMesh`** as a `useCallback` next to `writeChannel`, using `linkRef` and the current status, and add it to the context value and type.
- [ ] **Step 2: Verify**
  Run: `yarn typecheck` and `node --test tests/*.test.ts`
  Expected: no type errors, all pass. (Sending is checked on the phone in Task 5.)

### Task 3: Request state context

**Files:**
- Create: `src/context/PositionRequestContext.tsx`
- Modify: `src/app/_layout.tsx` (wrap the tabs in `PositionRequestProvider`, inside `NodesProvider`)

**Interfaces:**
- Consumes: Task 1 helpers, `useDevice().sendToMesh` and `subscribe` (Task 2), `useNodes()` (`nodes`, `myNodeNum`).
- Produces:
  ```ts
  export type RequestPhase = "pending" | "success" | "error";
  export type ActiveRequest = { nodeNum: number; phase: RequestPhase; seq: number; fix?: { lat: number; lon: number } };
  export function usePositionRequest(): {
    active: ActiveRequest | null;
    lastRequestAt: Record<number, number>;
    request(nodeNum: number): void; // no-op while that node is cooling down
  };
  ```

- [ ] **Step 1: Implement `PositionRequestProvider`**:
  - `request(n)`: return if `cooldownLeftMs(lastRequestAt[n], Date.now()) > 0`. Otherwise record `lastRequestAt[n] = Date.now()`, increment `seq`, set `active = { nodeNum: n, phase: "pending", seq }`, and clear any timers from an earlier request.
  - Send `encodePositionRequest(n, random id 1..0xfffffffe, own fix)`. Take the own fix from the own node in `useNodes()` (`lat`/`lon` × 1e7, rounded), if it has one. If sending throws, finish with `error`.
  - While pending, a `subscribe` listener checks `positionFrom(msg, active.nodeNum)`. A fix finishes with `success` and `fix`.
  - Start a `REQUEST_TIMEOUT_MS` timer that finishes with `error`.
  - Finishing: only if `active.seq` is still the same request (Review Focus 3). Set the phase, then after `RESULT_SHOW_MS` set `active = null`, again only for the same `seq`.
  - Clear all timers on unmount.
- [ ] **Step 2: Add the provider to `_layout.tsx`.**
- [ ] **Step 3: Verify**
  Run: `yarn typecheck` and `node --test tests/*.test.ts`
  Expected: no type errors, all pass.

### Task 4: Nodes button and Map indicator

**Files:**
- Modify: `src/app/nodes.tsx`
- Modify: `src/app/index.tsx`

**Interfaces:**
- Consumes: `usePositionRequest()` (Task 3), `cooldownLeftMs`, `formatWait`, `COOLDOWN_MS` (Task 1), `useDevice().pairing`.

- [ ] **Step 1: Nodes tab.** For each node, when `pairing?.role === "base"` and `n.nodeNum !== myNodeNum`, show a button under the row:
  - Ready: `Request position`. Pressing it calls `request(n.nodeNum)`, then `router.navigate("/")`.
  - Cooling down: disabled, shows `Wait ${formatWait(left)}`.
  - While any cooldown is running, re-render every 1 s with a local interval, and stop it when none is left.
- [ ] **Step 2: Map tab.** When `active` changes to a new `seq`, `easeTo` the node's last known position (zoom 16, 600 ms) if it has one. When the phase becomes `success`, `easeTo` `active.fix`.
  - Draw the status in a `Marker` at the node's current position (`anchor="bottom"`, offset about 14 px above the dot):
    - pending: `ActivityIndicator` + `Requesting…`
    - success: green `✓` + `Location updated!`
    - error: red `✕` + `Error`
    - White rounded background, colours from Global Constraints.
  - If the node has no position, show the same content as a banner at the top of the map instead (Review Focus 2).
- [ ] **Step 3: Verify**
  Run: `yarn typecheck` and `node --test tests/*.test.ts`
  Expected: no type errors, all pass.

### Task 5: Test on the phones, update the docs

**Files:**
- Modify: `PROJECT_BRIEF.md`, and `docs/ISSUES_AND_LIMITATIONS.md` if anything new turns up

- [ ] **Step 1: Run** with the saved run command on the base phone (a0ac). Take only the f074 Heltec, on a power bank, outside with a GPS fix. **First set f074's position broadcast interval back to 900 s and turn smart position off** (Meshtastic website), so its regular 60 s broadcasts can't make a request look successful. Restore the settings after the test.
- [ ] **Step 2: Hiker phone check.** A hiker-role phone shows no button. The base's own node shows no button.
- [ ] **Step 3: Success.** Tap `Request position` on f074. Expected: the Map opens centred on f074 with `Requesting…`, then a green `Location updated!` within 60 s, and the dot at f074's new spot.
- [ ] **Step 4: Cooldown.** The button shows `Wait 2:5x` and counts down. It's pressable again after 3 minutes.
- [ ] **Step 5: Failure.** Turn f074 off and request after the cooldown. Expected: red `Error` after 60 s. With the base Heltec disconnected: `Error` straight away.
- [ ] **Step 6: Firmware limit.** Note whether a request about 1 minute after a successful one (temporarily lower `COOLDOWN_MS` for this one check, then restore it) gets an answer. Record the result in the brief, and in the issues log if it differs from 3 minutes.
- [ ] **Step 7: Update the brief.** Mark the addition done with the date and what was verified. Leave the commit to the user.
