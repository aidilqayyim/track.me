# Phase 2: Bluetooth pairing (design)

Approved by the user on 2026-11-24. The brief (`PROJECT_BRIEF.md`, Phase 2) is the source of truth. This file holds the detail.

## Intent

A hiker or base phone pairs with its Heltec V4 (Meshtastic 2.7.26) over Bluetooth, shows the device info, saves role, threshold and pairing time, and shares the one private channel by QR. Done when the app pairs and shows device info.

## Goals

- Scan for Meshtastic devices, connect, handle the Android bond/PIN prompt.
- Read node info: node ID (`!xxxxxxxx`), node number, long and short name, hardware model, battery, firmware version.
- Pairing screen: role (hiker or base), threshold (base only, default 10 min), channel QR, Save, Forget device.
- Base shows channel 0 of its Heltec plus its LoRa config as a QR. Hiker scans it and the app writes it to the hiker's Heltec.
- Auto-reconnect to the saved device.

## Non-goals (later phases)

Map and other nodes (Phase 3), Supabase writes including `role` on `nodes` (Phase 4), alerts (Phase 5), messages (Phase 6), per-trip key rotation (future work).

## Approaches considered (channel QR)

1. **Base shows, hikers scan. Picked by the user.** Everything inside Track.Me. Needs a camera and a QR-drawing library.
2. Scan only, with the QR made in the official Meshtastic app. Less code, but setup needs a second app.
3. No QR in Track.Me. Least code, but drops "channel QR" from the brief.

Bluetooth stack: `@meshtastic/core` has no React Native BLE transport and lags the firmware, so the app uses `react-native-ble-plx` plus `@meshtastic/protobufs` 2.8.0 with a small transport of its own.

## Decisions

| Topic | Decision |
|---|---|
| Libraries | `react-native-ble-plx`, `@meshtastic/protobufs` + `@bufbuild/protobuf`, `expo-camera`, `react-native-svg` + `react-native-qrcode-svg`, `expo-sqlite` (key-value store only in Phase 2), `expo-crypto` for the random key |
| BLE protocol | Service `6ba1b218-15a8-461f-9fa8-5dcae273eafd`. ToRadio `f75c76d2-129e-4dad-a1dd-7866124401e7` (write), FromRadio `2c55e69e-4993-11ed-b878-0242ac120002` (read until empty), FromNum `ed9da18b-2221-42ba-a3d3-e4891cc1bd7a` (notify, then drain FromRadio). On connect: request MTU 512, send `ToRadio{want_config_id: random}`, drain until `config_complete_id` matches. |
| Device info | From the config dump: `my_info.my_node_num`, our own `node_info` (user names, hw model, battery from device metrics), `metadata.firmware_version`, `channel` index 0, `config.lora` |
| QR format | Standard Meshtastic link `https://meshtastic.org/e/#<base64url ChannelSet>`, holding channel 0 settings and the LoRa config (region, should be `MY_919`, and modem preset) |
| Private check | Channel 0 is private only if its PSK is 16 or 32 bytes. Otherwise (empty or the 1-byte default) the base sees a warning and a "Make private channel" button: random 32-byte key, channel name `TrackMe`, written to the base Heltec, then the QR is shown. |
| Writing settings | `AdminMessage` in a `MeshPacket` to our own node number, port `ADMIN_APP`, `want_response`: `begin_edit_settings`, `set_config{lora}`, `set_channel{index 0, PRIMARY}`, `commit_edit_settings`. The device may reboot. The app then reconnects and re-reads to confirm. |
| Threshold | Only shown for base. Default 10, whole minutes 1 to 120. |
| Saved on phone | `deviceId` (BLE id), `nodeId`, `role`, `thresholdMinutes`, `pairedAt` (ISO time). Set by Save only. Reconnecting never resets `pairedAt`. |
| Reconnect | On app open, and on unexpected disconnect, retry the saved device with backoff 2, 4, 8, 16, 30, 30 ... s. Banner shows the state. Forget device clears the saved data and disconnects. |
| Permissions | Android 12+: `BLUETOOTH_SCAN` (never for location) and `BLUETOOTH_CONNECT`, asked at runtime. Camera asked when the hiker opens the scanner. |
| Channel key | Never stored in Supabase or on the phone. Only on the devices and inside the QR. |

## Left to the builder

File layout under `src/`, the exact screen layout (NativeWind, kept plain), error text, and how the connection state reaches screens (a React context).
