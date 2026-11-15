# Track.Me: Project Brief

*Handoff for new sessions*

> **Source:** grilling session, 2026-11-14/15. Nothing has been built yet.
>
> ⚠️ **Rule: create or install nothing until the user says "go".** Ask before each phase.

---

## Contents

1. [What it is](#1-what-it-is)
2. [How it works](#2-how-it-works)
3. [Decisions](#3-decisions-all-settled)
4. [Draft database columns](#4-draft-database-columns)
5. [Plan](#5-plan)
6. [Environment facts](#6-environment-facts-checked-2026-11-14)
7. [Open items](#7-open-items)
8. [Risks](#8-risks)

---

## 1. What it is

Track.Me is an IoT hiker tracking system for dense Malaysian forest, built as a Final-Year Project.

| | |
|---|---|
| **University** | UPM |
| **Supervisor** | Dr Shafinah Binti Kamarudin |
| **Deadline** | Next month (Dec 2026). The user wants it done this month if possible. |
| **Users** | Mobile app for **hikers** and the **base station** |
| **Release** | Not public, so no store release |

**Reference files**

- Full proposal: `C:\Users\aidilqayyim\Downloads\FYP Proposal (10).pdf`
- Extracted text (may be cleared): `C:\Users\aidilqayyim\.claude\projects\C--Users-aidilqayyim-track-me\857bdfbd-1b80-4dad-9e5b-851bf91552eb\tool-results\bi1n4d7yf.txt`

---

## 2. How it works

- **Hiker device:** each hiker carries a **Heltec V4** (ESP32-S3, SX1262 LoRa, GNSS, Bluetooth 5, OLED) running **stock Meshtastic firmware**. No custom firmware.
- **Phone to device:** the hiker's phone connects to their device over **Bluetooth**.
- **Device to device:** devices pass positions over a **LoRa mesh** (multi-hop).
- **Relay:** out-of-range hikers are relayed through other devices or a **relay station**. The relay is just a device and has **no app**.
- **Base station:** a phone plus a device. It sees all hikers in real time over LoRa, with no internet.
- **Internet:** **Wi-Fi/internet is only used to store data in Supabase.**
- **Shared view:** hikers and base can both see their own and others' locations and can message over a channel.

---

## 3. Decisions (all settled)

### Product

| Topic | Decision |
|---|---|
| **Roles** | Two: `hiker` and `base`. Chosen in a setting during device pairing. Relay has no app. |
| **Screens** | Pairing/Setup, Map, Nodes, Messages, Settings |
| **Channel** | One shared private channel, shared by QR at pairing. |
| **Signal-loss alert** | Setting during pairing, default **10 minutes**. Only the base is alerted (banner + local notification). Base has a manual **"Alert nearby hikers"** button that sends a channel message. |
| **Position interval** | About 30 s, set by the user via Meshtastic tools. Out of v1 app scope. |
| **Feature order** | Scaffold, Bluetooth pairing, live map, Supabase sync, signal-loss alert, messaging. Feature by feature, with a go before each. |

### Technical

| Topic | Decision |
|---|---|
| **Platform** | Android first, as an Expo **development build** (not Expo Go: BLE and map libs are native). iPhone later only if EAS + paid Apple account or a Mac is available. xtool was checked and won't build React Native. |
| **Stack** | Expo + React Native, TypeScript, NativeWind (Tailwind), **Yarn classic 1.x**, Node 22 LTS, MapLibre, local SQLite cache |
| **Firmware** | Meshtastic only (MeshCore out of scope) |
| **Backend** | Supabase (Postgres, Storage). User creates the project and `.env` themselves. |
| **Accounts** | None for now. Anon key, node ID is the identity. Open access is a known limitation to document. |
| **Upload** | Any phone with internet uploads. Offline queue, dedupe by `(node_id, packet_id)`. |
| **Maps** | OpenStreetMap data. Tiles from **PMTiles regional extracts** hosted in Supabase Storage (OSM's public tile server forbids bulk download). Downloaded once over internet at pairing time, with a big radius covering the trail, then offline. First map uses online tiles. |
| **Testing** | Real Android phone over USB plus the real Heltec V4. **No emulator, no mock device.** |

### Identity

| Item | Value |
|---|---|
| **App name** | Track.Me |
| **Android package** | `com.trackme.app` |
| **Git** | `git init` in `C:\Users\aidilqayyim\track.me` |
| **Expo project** | In the root of that folder |

---

## 4. Draft database columns

> ⚠️ The user will send an updated list. **Do NOT write SQL yet.**

### `nodes`

| Column | Type / notes |
|---|---|
| `node_id` | text, **PK** (e.g. `!a1b2c3d4`) |
| `node_num` | bigint |
| `long_name` | |
| `short_name` | |
| `role` | `hiker` \| `base` |
| `hw_model` | |
| `battery_level` | int |
| `last_heard_at` | timestamptz |
| `created_at` | |
| `updated_at` | |

### `positions`

Unique `(node_id, packet_id)`.

| Column | Type / notes |
|---|---|
| `id` | bigint, **PK** |
| `node_id` | **FK** |
| `packet_id` | bigint |
| `latitude` | double |
| `longitude` | double |
| `altitude_m` | real |
| `ground_speed` | real |
| `satellites` | int |
| `recorded_at` | GPS time |
| `received_at` | |
| `uploaded_by` | text |
| `hop_count` | int |
| `snr` | real |
| `rssi` | int |

### `messages`

Unique `(sender_node_id, packet_id)`.

| Column | Type / notes |
|---|---|
| `id` | bigint, **PK** |
| `packet_id` | bigint |
| `sender_node_id` | |
| `to_node_id` | null = channel |
| `channel_index` | int |
| `text` | |
| `sent_at` | |
| `received_at` | |
| `uploaded_by` | |

### `alerts`

| Column |
|---|
| `id` |
| `node_id` |
| `raised_at` |
| `resolved_at` |
| `threshold_minutes` |
| `raised_by` |

---

## 5. Plan

> **Priority:** Phases 1 to 5 matter most. Phase 6 is the first to cut if time runs short.

| Phase | Name | Done when |
|---|---|---|
| 0 | Environment | — |
| 1 | Scaffold | The app opens with five empty screens |
| 2 | Bluetooth | It pairs and shows device info |
| 3 | Live map | Nodes update in real time |
| 4 | Supabase sync | Offline-collected positions appear in Supabase |
| 5 | Signal-loss alert | Powering off a node triggers the alert and the message reaches the other phone |
| 6 | Messaging | Two devices exchange messages over LoRa |
| 7 | Testing and FYP evidence | — |

### Phase 0: Environment

- Install Node 22 LTS (fnm or nvm-windows), keep Yarn 1.22
- Set `ANDROID_HOME` to the existing SDK and add `platform-tools` to PATH
- Enable USB debugging on the phone and check `adb devices`
- `git init` with a `.gitignore` covering `.env` and native build folders
- User creates the Supabase project and `.env`

### Phase 1: Scaffold

- Expo TS project via yarn
- NativeWind
- expo-dev-client
- Five placeholder screens
- First dev build installed over USB

✅ **Done when** the app opens with five empty screens.

### Phase 2: Bluetooth

- Scan and connect to the Heltec V4
- Read node info and firmware version
- Pairing screen (role, threshold, channel QR)
- Reconnect handling

✅ **Done when** it pairs and shows device info.

### Phase 3: Live map

- MapLibre with nodes heard
- Nodes screen (status, battery, last heard)
- Online tiles first, then PMTiles offline download

✅ **Done when** nodes update in real time (a second node is needed to see others).

### Phase 4: Supabase sync

- User sends final columns, then migration SQL (user runs it)
- SQLite cache and upload queue
- Dedupe
- Trail replay data

✅ **Done when** offline-collected positions appear in Supabase.

### Phase 5: Signal-loss alert

- Local last-heard computation on base
- Banner and notification
- `alerts` rows
- "Alert nearby hikers" button

✅ **Done when** powering off a node triggers the alert and the message reaches the other phone.

### Phase 6: Messaging

- Channel send/receive
- Delivery status
- Sync via the same queue

✅ **Done when** two devices exchange messages over LoRa.

### Phase 7: Testing and FYP evidence

- GPS accuracy
- LoRa range under canopy
- Battery
- Reconnect stability (`snr`/`rssi` help)
- Finish Settings
- Write down known limitations (including open anon access)

---

## 6. Environment facts (checked 2026-11-14)

| Item | State |
|---|---|
| **OS / shell** | Windows 11, PowerShell |
| **Project folder** | `C:\Users\aidilqayyim\track.me` was **empty and not a git repo** |
| **Node** | v25.9.0 (to be replaced by 22 LTS) |
| **Yarn** | 1.22.22 |
| **npm** | 11.12.1 |
| **Java** | 17 (Microsoft OpenJDK) |
| **git** | 2.54 |
| **Android SDK** | `C:\Users\aidilqayyim\AppData\Local\Android\Sdk` (has platform-tools, build-tools, emulator). `ANDROID_HOME` is unset and `adb` is not on PATH. |
| **Skills** | `~/.claude/skills` holds the Superpowers copies plus `grill-me` and `grilling`. The user wants Superpowers **kept**. Do not delete it. |

---

## 7. Open items

- [ ] User's updated database columns (pending).
- [ ] Whether the user has a second Meshtastic node for testing the mesh, alerts and messaging (asked, unanswered).
- [ ] Whether the user has access to a Mac or an Apple Developer account (only matters for iPhone).
- [ ] Heltec V4 firmware version, to check before Phase 2.

---

## 8. Risks

- Real-time vs battery at 30 s intervals
- Meshtastic BLE protocol versions
- Map download size for a large trail radius
- A single device limits mesh testing
- The deadline is tight
