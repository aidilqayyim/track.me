# Phase 2 Bluetooth Pairing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The app pairs with a Heltec V4 over Bluetooth, shows its device info, saves role, threshold and pairing time, and shares the private channel by QR (base shows, hiker scans and writes).

**Architecture:** Pure, Node-testable modules encode and decode Meshtastic protobufs, build and parse the channel QR link, and fold the config dump into a `DeviceInfo`. A thin `react-native-ble-plx` link moves bytes. A React context owns the connection, the saved pairing and reconnects, and the Pairing screen uses it.

**Tech Stack:** Expo 58 dev build, React Native 0.88, TypeScript, NativeWind, `react-native-ble-plx` 3.5, `@meshtastic/protobufs` 2.8 + `@bufbuild/protobuf` 2, `expo-camera`, `react-native-qrcode-svg`, `expo-sqlite/kv-store`, `expo-crypto`.

**Spec:** `docs/superpowers/specs/2026-11-24-phase2-bluetooth-design.md` (and `PROJECT_BRIEF.md` Phase 2)

## Global Constraints

- Yarn classic only. Node 22 (`fnm use 22`). Real phone over USB plus the real Heltec, with no mocks of the device.
- No commits per task. CLAUDE.md says one commit per phase, and only when the user asks.
- Unit tests use Node's built-in runner, with no new test dependency: `node --test tests/` (Node 22 strips TS types). Files under test (`src/lib/mesh/*.ts` except `link.ts`, and `src/lib/backoff.ts`) import only npm packages, never `@/` or relative paths, so Node can load them. Exclude `tests` in `tsconfig.json`.
- BLE UUIDs: service `6ba1b218-15a8-461f-9fa8-5dcae273eafd`, ToRadio `f75c76d2-129e-4dad-a1dd-7866124401e7`, FromRadio `2c55e69e-4993-11ed-b878-0242ac120002`, FromNum `ed9da18b-2221-42ba-a3d3-e4891cc1bd7a`.
- QR link prefix exactly `https://meshtastic.org/e/#`, base64url without padding of `ChannelSet{settings:[channel0], loraConfig}`.
- Private PSK means a length of 16 or 32 bytes. "Make private channel" uses a 32-byte random key and the channel name `TrackMe`.
- Threshold: base only, default 10, whole minutes 1 to 120.
- `pairedAt` is set only by Save. Reconnecting never changes it.
- Backoff delays: 2000, 4000, 8000, 16000, then 30000 ms forever.
- The channel key is never written to phone storage or Supabase. No Supabase code in this phase.

## Review Focus

1. A QR that isn't a Meshtastic link, or is a Meshtastic link without LoRa config: the scanner shows "Not a Track.Me channel QR" and writes nothing. Pinned by `parseChannelUrl` tests in Task 2.
2. The base channel uses the default key (`psk = [1]`) or none (`psk = []`): it counts as not private, and the base sees the warning instead of a QR. Pinned by `isPrivatePsk` tests in Task 2.
3. Bluetooth or the camera permission is denied: the screen says which permission is missing and does not crash or scan. Checked on the phone in Task 6.
4. The Heltec reboots after a channel write and drops the link: the app reconnects by itself and re-reads, and `pairedAt` doesn't change. Checked on the phone in Task 6.
5. A FromRadio packet with an unknown variant, or a `node_info` of another node, doesn't overwrite our own info. Pinned by `applyFromRadio` tests in Task 1.

---

### Task 1: Protobuf codec and device-info reducer

**Files:**
- Create: `src/lib/mesh/codec.ts`, `src/lib/mesh/deviceInfo.ts`
- Test: `tests/codec.test.ts`, `tests/deviceInfo.test.ts`
- Modify: `tsconfig.json` (add `"exclude": ["tests", "node_modules"]`)

**Interfaces:**
- Produces (`codec.ts`):
  - `bytesToBase64(b: Uint8Array): string`, `base64ToBytes(s: string): Uint8Array` (ble-plx speaks base64)
  - `encodeWantConfig(id: number): Uint8Array`, which is `ToRadio{wantConfigId:id}`
  - `decodeFromRadio(b: Uint8Array): Mesh.FromRadio`
  - `encodeAdminToSelf(myNodeNum: number, admin: Admin.AdminMessage, packetId: number): Uint8Array`, which is `ToRadio{packet: MeshPacket{to:myNodeNum, from:0, id:packetId, wantAck:true, decoded:{portnum: ADMIN_APP, payload: toBinary(admin), wantResponse:true}}}`
- Produces (`deviceInfo.ts`):
  - `type DeviceInfo = { nodeNum?: number; nodeId?: string; longName?: string; shortName?: string; hwModel?: string; batteryLevel?: number; firmwareVersion?: string; channel0?: Channel.ChannelSettings; lora?: Config.Config_LoRaConfig; configCompleteId?: number }`
  - `nodeIdFromNum(n: number): string`, giving `"!" + 8 lowercase hex digits`
  - `applyFromRadio(info: DeviceInfo, msg: Mesh.FromRadio): DeviceInfo` (pure, returns a new object). It handles `myInfo`, `nodeInfo` (only when `num === info.nodeNum`; `hwModel` is the `HardwareModel` enum name), `metadata`, `channel` (index 0 only), `config.lora` and `configCompleteId`, and ignores everything else.

- [ ] **Step 1: Write the failing tests**
  - `codec`: the base64 round trip of `[0,1,254,255]`. `decodeFromRadio(toBinary(FromRadio{configCompleteId:42}))` gives `configCompleteId === 42`. Decoding `encodeWantConfig(7)` as a ToRadio gives `wantConfigId === 7`. Decoding `encodeAdminToSelf(0x1234, AdminMessage{beginEditSettings:true}, 99)` gives `packet.to === 0x1234`, `packet.id === 99`, `portnum === ADMIN_APP`, and a payload that decodes back to `beginEditSettings === true`.
  - `deviceInfo`: `nodeIdFromNum(0xa1b2c3d4) === "!a1b2c3d4"` and `nodeIdFromNum(0x1) === "!00000001"`. Folding `[myInfo{myNodeNum:5}, nodeInfo{num:9,...}, nodeInfo{num:5, user{longName:"Hiker A", shortName:"HA", hwModel: HELTEC_V4}, deviceMetrics{batteryLevel:80}}, metadata{firmwareVersion:"2.7.26.x"}, channel{index:1}, channel{index:0, settings{name:"TrackMe"}}, config{lora{region: MY_919}}, configCompleteId:3]` gives `nodeId "!00000005"`, `longName "Hiker A"`, `batteryLevel 80`, `firmwareVersion "2.7.26.x"`, `channel0.name "TrackMe"`, `lora.region === MY_919`, `configCompleteId 3`. node 9 doesn't leak in, and an unknown variant leaves the info unchanged.
- [ ] **Step 2: Run `node --test tests/` and expect it to FAIL (modules missing)**
- [ ] **Step 3: Implement both modules, using `create`/`toBinary`/`fromBinary` from `@bufbuild/protobuf`, the schemas from `@meshtastic/protobufs`, and `atob`/`btoa` for base64**
- [ ] **Step 4: Run `node --test tests/` and expect PASS. Run `yarn typecheck` and expect no errors.**

### Task 2: Channel QR link and backoff

**Files:**
- Create: `src/lib/mesh/channelUrl.ts`, `src/lib/backoff.ts`
- Test: `tests/channelUrl.test.ts`, `tests/backoff.test.ts`

**Interfaces:**
- Produces:
  - `buildChannelUrl(channel0: Channel.ChannelSettings, lora: Config.Config_LoRaConfig): string`
  - `parseChannelUrl(url: string): { channel0: Channel.ChannelSettings; lora: Config.Config_LoRaConfig } | null`, which returns null for a wrong prefix, bad base64, no settings, or no `loraConfig`. It accepts `#` content with or without padding.
  - `isPrivatePsk(psk: Uint8Array | undefined): boolean`
  - `makePrivateChannel(randomKey: Uint8Array): Channel.ChannelSettings`, which throws unless `randomKey.length === 32` and gives `{name:"TrackMe", psk: randomKey}`
  - `backoffDelayMs(attempt: number): number` (attempt starts at 0)

- [ ] **Step 1: Write the failing tests**: the build→parse round trip keeps `name`, `psk` bytes, `region` and `modemPreset`. The url starts with `https://meshtastic.org/e/#` and has no `+`, `/` or `=` after `#`. `parseChannelUrl` returns null for `"hello"`, for `"https://meshtastic.org/e/#!!!"`, and for a valid ChannelSet with no `loraConfig`. `isPrivatePsk`: `[]`, `[1]`, `undefined` and 5 bytes are false; 16 and 32 bytes are true. `makePrivateChannel` with 31 bytes throws. `backoffDelayMs` for 0..6 gives `[2000,4000,8000,16000,30000,30000,30000]`.
- [ ] **Step 2: Run `node --test tests/` and expect FAIL**
- [ ] **Step 3: Implement the modules (base64url: replace `+/` with `-_`, strip `=`; re-pad when parsing)**
- [ ] **Step 4: Run `node --test tests/` and expect PASS, then `yarn typecheck` and expect clean**

### Task 3: Native config, permissions and saved pairing

**Files:**
- Modify: `app.json` plugins: `["react-native-ble-plx", {"isBackgroundEnabled": false, "neverForLocation": true}]` and `["expo-camera", {"cameraPermission": "Track.Me uses the camera to scan the channel QR code.", "microphonePermission": false, "recordAudioAndroid": false}]`. Keep `expo-router` and `expo-sqlite`.
- Create: `src/lib/permissions.ts`, `src/lib/pairingStore.ts`

**Interfaces:**
- Produces:
  - `requestBlePermissions(): Promise<boolean>`, which asks for `BLUETOOTH_SCAN` and `BLUETOOTH_CONNECT` through `PermissionsAndroid.requestMultiple` and returns true only if both are granted
  - `type Role = "hiker" | "base"`
  - `type SavedPairing = { deviceId: string; nodeId: string; role: Role; thresholdMinutes: number; pairedAt: string }`
  - `loadPairing(): Promise<SavedPairing | null>`, `savePairing(p: SavedPairing): Promise<void>`, `clearPairing(): Promise<void>`. These store one JSON value under the key `pairing` with `Storage` from `expo-sqlite/kv-store`, and a corrupt value loads as null.

- [ ] **Step 1: Make the edits**
- [ ] **Step 2: `yarn typecheck` gives no errors, and `yarn expo prebuild --platform android --no-install` finishes without plugin errors** (it regenerates the git-ignored `android/`)

### Task 4: Meshtastic BLE link

**Files:**
- Create: `src/lib/mesh/link.ts`

**Interfaces:**
- Consumes: `encodeWantConfig`, `decodeFromRadio`, `bytesToBase64`, `base64ToBytes` (Task 1)
- Produces:
  - `type FoundDevice = { id: string; name: string; rssi: number | null }`
  - `scanForMeshtastic(onFound: (d: FoundDevice) => void): () => void`, which filters by service UUID, dedupes by id, and returns a stop function
  - `class MeshtasticLink` with:
    - `static connect(deviceId: string, handlers: { onFromRadio(msg: Mesh.FromRadio): void; onDisconnect(error: unknown | null): void }): Promise<MeshtasticLink>`. It connects, requests MTU 512, discovers services, subscribes to FromNum, and on each notify drains FromRadio until it reads an empty value. It reads one drain right after subscribing.
    - `requestConfig(): Promise<number>`, which sends want_config with a random uint32 id, drains, and returns the id
    - `sendToRadio(bytes: Uint8Array): Promise<void>`, written with response
    - `disconnect(): Promise<void>`
  - Uses one shared `BleManager` and a drain lock so two drains never overlap.

- [ ] **Step 1: Implement**
- [ ] **Step 2: `yarn typecheck` gives no errors** (the behaviour is verified on the phone in Task 6)

### Task 5: Device context, reconnect and banner

**Files:**
- Create: `src/context/DeviceContext.tsx`, `src/components/ConnectionBanner.tsx`
- Modify: `src/app/_layout.tsx` (wrap the tabs in `DeviceProvider`, render `ConnectionBanner` above them)

**Interfaces:**
- Consumes: Tasks 1 to 4
- Produces `useDevice()` returning:
  - `status: "idle" | "connecting" | "syncing" | "ready" | "reconnecting" | "error"`
  - `error: string | null`
  - `info: DeviceInfo`
  - `pairing: SavedPairing | null`
  - `connect(deviceId: string): Promise<void>`: connect, then `requestConfig`, then `status "ready"` once `info.configCompleteId` equals the returned id
  - `savePairingSettings(role: Role, thresholdMinutes: number): Promise<void>`: needs `ready` and `info.nodeId`, and writes `pairedAt = new Date().toISOString()`
  - `forget(): Promise<void>`: clear the saved pairing, stop retries, disconnect, and set `status "idle"`
  - `writeChannel(channel0: Channel.ChannelSettings, lora: Config.Config_LoRaConfig): Promise<void>`: send in order `beginEditSettings`, `setConfig{lora}`, `setChannel{index:0, role:PRIMARY, settings:channel0}`, `commitEditSettings`, each with `encodeAdminToSelf`, then re-run `requestConfig` (or rely on reconnect if the device reboots)
- Behaviour: on mount, `loadPairing()`, and if there is a saved pairing, connect to it. On an unexpected disconnect with a saved pairing, retry with `backoffDelayMs(attempt)` (`status "reconnecting"`), and reset the attempt count when ready. A `forget` or deliberate disconnect never retries. The banner shows "Connecting…", "Syncing device…", "Reconnecting…" or the error text, and nothing when ready or idle.

- [ ] **Step 1: Implement**
- [ ] **Step 2: `yarn typecheck` gives no errors, and `node --test tests/` still passes**

### Task 6: Pairing screen, channel QR and phone verification

**Files:**
- Modify: `src/app/pairing.tsx` (replace the placeholder)
- Create: `src/components/ChannelQr.tsx`, `src/components/QrScanner.tsx`

**Interfaces:**
- Consumes: `useDevice()` (Task 5), `scanForMeshtastic`, `requestBlePermissions`, `buildChannelUrl`, `parseChannelUrl`, `isPrivatePsk`, `makePrivateChannel`, `getRandomBytes(32)` from `expo-crypto`
- Produces: `ChannelQr({ url }: { url: string })` (QR size 240), `QrScanner({ onScanned, onCancel }: { onScanned(data: string): void; onCancel(): void })` (asks for camera permission, QR barcode type only, fires once)

Screen sections, top to bottom:
1. **Device:** "Scan for devices" button, a list of found devices (name and rssi), and tap to connect. When ready, show the node ID, long and short name, hardware model, battery % and firmware version.
2. **Role:** hiker/base toggle. Threshold minutes input (base only, 1 to 120, default 10).
3. **Channel:**
   - Base, private: `ChannelQr`.
   - Base, not private: a warning plus a "Make private channel" button, which runs `writeChannel(makePrivateChannel(getRandomBytes(32)), info.lora)`.
   - Hiker: a "Scan channel QR" button opens `QrScanner`. A valid link runs `writeChannel` and then shows "Channel set: <name>". An invalid one shows "Not a Track.Me channel QR".
4. **Save** (enabled when ready) and **Forget device**. The saved pairing shows the pairing time.

If permission is denied, show which one is missing ("Bluetooth permission is needed to find your device" or "Camera permission is needed to scan the QR"), with no crash.

- [ ] **Step 1: Implement**
- [ ] **Step 2: `yarn typecheck` and `node --test tests/` pass**
- [ ] **Step 3: User rebuilds (`yarn expo run:android`), then over USB runs `adb reverse tcp:8081 tcp:8081` and `yarn expo start --dev-client --localhost`**
- [ ] **Step 4: Phone checks, each reported by the user:**
  - scan finds the Heltec, and the PIN prompt appears on first connect
  - device info shows firmware 2.7.26
  - Save, then kill and reopen the app: it reconnects automatically and the pairing time is unchanged
  - power the Heltec off and on: banner shows "Reconnecting…", then it recovers
  - base: QR appears, or "Make private channel" appears and is followed by the QR
  - hiker (second device): scanning the base QR sets the same channel name
  - Forget device: back to idle
- [ ] **Step 5: Update `PROJECT_BRIEF.md` section 6 phase status (Phase 2 done) and ask the user whether to commit Phase 2**
