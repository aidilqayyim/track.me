# Track.Me: project brief

*Handoff for new sessions*

> Source: grilling session, 2026-11-14/15. The Expo scaffold exists (see section 6). No features are built yet.
>
> Rule: create or install nothing until the user says "go", and ask before each phase.

## Contents

1. [What it is](#1-what-it-is)
2. [How it works](#2-how-it-works)
3. [Decisions](#3-decisions-all-settled)
4. [Draft database columns](#4-draft-database-columns)
5. [Plan](#5-plan)
6. [Environment facts](#6-environment-facts-checked-2026-11-15)
7. [Open items](#7-open-items)
8. [Risks](#8-risks)
9. [Messaging concepts](#9-messaging-concepts-meshtastic)
10. [Column roles](#10-column-roles)
11. [Other facts to remember](#11-other-facts-to-remember)

## 1. What it is

Track.Me is an IoT hiker tracking system for dense Malaysian forest, built as a Final-Year Project.

| | |
|---|---|
| University | UPM |
| Supervisor | Dr Shafinah Binti Kamarudin |
| Deadline | Next month (Dec 2026). The user wants it done this month if possible. |
| Users | Mobile app for hikers and the base station |
| Release | Not public, so no store release |

Reference files:

- Full proposal: `C:\Users\aidilqayyim\Downloads\FYP Proposal (10).pdf`
- Extracted text (may be cleared): `C:\Users\aidilqayyim\.claude\projects\C--Users-aidilqayyim-track-me\857bdfbd-1b80-4dad-9e5b-851bf91552eb\tool-results\bi1n4d7yf.txt`

## 2. How it works

Each hiker carries a Heltec V4 (ESP32-S3, SX1262 LoRa, GNSS, Bluetooth 5, OLED) running stock Meshtastic firmware, with no custom firmware. The hiker's phone connects to that device over Bluetooth, and the devices pass positions to each other over a LoRa mesh (multi-hop). A hiker who is out of range is relayed through other devices or through a relay station, which is just a device with no app.

The base station is a phone plus a device. It sees every hiker in real time over LoRa, without internet. Wi-Fi or internet is used only to store data in Supabase.

Hikers and the base can all see their own and each other's locations, and can message over a channel.

## 3. Decisions (all settled)

### Product

| Topic | Decision |
|---|---|
| Roles | Two: `hiker` and `base`. Chosen in a setting during device pairing and stored on the device's `nodes` row. Relay has no app and no role. |
| Screens | Pairing/Setup, Map, Nodes, Messages, Settings |
| Channel | One shared private channel, shared by QR at pairing. The base app reads channel 0 and the LoRa config from its Heltec and shows them as a standard Meshtastic QR link. Hikers scan it in Track.Me, and the app writes it to their Heltec. If the base channel still uses the default public key, the base app offers "Make private channel" (random 256-bit key) first (settled 2026-11-24). |
| Messaging model | Two conversation types only: direct messages (hiker to hiker, hiker to base, base to hiker) and the one shared private channel that every device joins at pairing. There are no extra group chats (removed 2026-11-15, because direct messages and the shared channel already cover it). |
| Messaging design (Phase 6) | Quick-reply canned messages, SOS button, message types (chat, alert, SOS), per-message status (pending, sent, delivered, failed) with retry, chat shown only since pairing, rate limit and character cap. Free text stays available. |
| Device reuse | Devices are fixed but different people use them, and a hike is a one-time trip. The phone saves its pairing time and shows only messages since then, so a new trip starts with an empty chat and old SOS or alerts never show. The base can browse all history. No `sessions` table (dropped 2026-11-15). |
| Key rotation | No per-trip channel key rotation in v1. Listed as future work. |
| Triangulation | Not needed (user, 2026-12-28): positions come from each device's own GPS. Recorded as limitation 47 and under "Future ideas" in `docs/ISSUES_AND_LIMITATIONS.md`. |
| Signal-loss alert | Setting during pairing, default 10 minutes. Only the base is alerted (banner + local notification). Base has a manual "Alert nearby hikers" button that sends a channel message. |
| Position interval | 60 s with smart position on, set by the user via Meshtastic tools (confirmed 2026-12-16; not the 15 min firmware default). Out of v1 app scope. With a 10-minute signal-loss limit, that is about 10 missed broadcasts, matching the 1/10 to 10/10 log. |
| Feature order | Scaffold, Bluetooth pairing, live map, Supabase sync, signal-loss alert, messaging. Feature by feature, with a go before each. |

### Technical

| Topic | Decision |
|---|---|
| Platform | Android first, as an Expo development build (not Expo Go: BLE and map libs are native). iPhone later only if EAS + paid Apple account or a Mac is available. xtool was checked and won't build React Native. |
| Stack | Expo + React Native, TypeScript, NativeWind (Tailwind), Yarn classic 1.x, Node 22 LTS, Mapbox (`@rnmapbox/maps`; MapLibre until 2026-12-28), local SQLite cache |
| Firmware | Meshtastic only (MeshCore out of scope) |
| Backend | Supabase (Postgres, Storage, Realtime). User creates the project and `.env` themselves. |
| Accounts | None for now. Anon key, node ID is the identity. Open access is a known limitation to document. |
| Upload | Any phone with internet uploads. Offline queue that follows section 7 of `DATABASE_SQL.md` (order, error handling). Dedupe keys: positions `(node_id, packet_id, recorded_at)`, messages `(sender_node_id, packet_id)`, alerts `(node_id, raised_at)`. |
| Maps | Changed 2026-12-28 (user): Mapbox, style **Mapbox Outdoors** (`outdoors-v12`: trails, contour lines, hill shading; OpenStreetMap data plus Mapbox's terrain), online and offline. Offline: Mapbox's own download of that style, once in the app, for a 50 km square around UPM at zoom 0 to 16 (user's choice; about 50 of the 750 tile packs Mapbox allows on a phone). Free up to 25,000 monthly users. The public token is `EXPO_PUBLIC_MAPBOX_TOKEN` in `.env`. The user also tried Mapbox Streets the same day and chose Outdoors. Before that: MapLibre with OpenFreeMap's Liberty style (2026-12-16), and PMTiles files in Supabase Storage, which stay in the bucket unused. OSM's public tile server is still never bulk downloaded. |
| Testing | Real Android phone over USB plus the real Heltec V4. No emulator, no mock device. |

### Identity

| Item | Value |
|---|---|
| App name | Track.Me |
| Android package | `com.trackme.app` |
| Git | `git init` in `C:\Users\aidilqayyim\track.me` |
| Expo project | In the root of that folder |

## 4. Draft database columns

> The full SQL draft (tables, indexes, functions, triggers, views, RLS, realtime) is in `DATABASE_SQL.md`. The user ran it in their Supabase project on 2026-11-15. Its section 0 lists the choices it makes beyond this brief, which the user has accepted, so they are settled too.
> Revised 2026-11-15: no `sessions` table. `role` is on `nodes`, and chats are filtered on the phone by pairing time.
> Foreign key and delete rules below are settled. If the columns change, update both this section and `DATABASE_SQL.md`.

### `nodes` (one row per physical device)

| Column | Type | Null? | Key / notes |
|---|---|---|---|
| `node_id` | text | no | PK, e.g. `!a1b2c3d4` |
| `node_num` | bigint | no | numeric form of the ID |
| `long_name` | text | yes | the name shown on the map and in chats |
| `short_name` | text | yes | 4 characters |
| `role` | text | yes | `hiker` or `base`, set at pairing; empty for relays |
| `hw_model` | text | yes | e.g. Heltec V4 |
| `battery_level` | int | yes | percent |
| `last_heard_at` | timestamptz | yes | drives signal-loss alert |
| `created_at` | timestamptz | no | default now |
| `updated_at` | timestamptz | no | |

### `positions` (one row per received position)

Unique `(node_id, packet_id, recorded_at)`. The GPS time is included because Meshtastic packet IDs are 32-bit and can repeat after a reboot.

| Column | Type | Null? | Key / notes |
|---|---|---|---|
| `id` | bigint | no | PK |
| `node_id` | text | no | FK to `nodes` |
| `packet_id` | bigint | no | Meshtastic packet ID |
| `latitude` | double | no | |
| `longitude` | double | no | |
| `altitude_m` | real | yes | |
| `ground_speed` | real | yes | |
| `satellites` | int | yes | |
| `recorded_at` | timestamptz | no | GPS time on the device |
| `received_at` | timestamptz | no | when a phone got it; always sent by the app (no default) |
| `uploaded_by` | text | yes | FK to `nodes` |
| `hop_count` | int | yes | |
| `snr` | real | yes | range testing |
| `rssi` | int | yes | range testing |

### `messages` (one row per message)

Unique `(sender_node_id, packet_id)`.

| Column | Type | Null? | Key / notes |
|---|---|---|---|
| `id` | bigint | no | PK |
| `packet_id` | bigint | no | |
| `sender_node_id` | text | no | FK to `nodes` |
| `to_node_id` | text | yes | FK to `nodes`; null = channel message |
| `channel_index` | int | yes | for channel messages (0 = the shared channel) |
| `message_type` | text | no | `chat`, `alert` or `sos` |
| `text` | text | no | at most 237 bytes in the database; the app caps it at 200 |
| `status` | text | yes | `pending`, `sent`, `delivered`, `failed` |
| `sent_at` | timestamptz | no | |
| `received_at` | timestamptz | yes | |
| `uploaded_by` | text | yes | FK to `nodes` |

### `alerts` (signal-loss events)

| Column | Type | Null? | Key / notes |
|---|---|---|---|
| `id` | bigint | no | PK |
| `node_id` | text | no | FK to `nodes` (the silent node) |
| `raised_at` | timestamptz | no | always sent by the app (no default) |
| `resolved_at` | timestamptz | yes | may already be set on upload |
| `threshold_minutes` | int | no | default 10 |
| `raised_by` | text | yes | FK to `nodes` (the base) |

Unique `(node_id, raised_at)`, so queue retries are ignored. The base usually raises and resolves alerts while offline, so an alert can be uploaded already resolved. Two bases may each raise their own alert.

Never store a channel key in Supabase. With open anon access anyone could read it. The shared channel's key stays on the devices and in the pairing QR code.

### Chat visibility (settled)

- When a phone pairs with a device, the phone saves the pairing time locally. The Messages screen shows only messages newer than that time (`chat_for(node, since)` in `DATABASE_SQL.md`). `sent_at` is the sending phone's time, or the device's receive time for messages heard over LoRa.
- Re-pairing resets the time, so every new trip starts with an empty chat, and old SOS or alert messages never show.
- The base can still browse all history (`chat_for(node)` with no time).
- This decides only what the screen shows. With open anon access every row is still readable, so it isn't security.
- Dropped on 2026-11-15 as too complex for a one-time hike: `sessions` (per-trip check-in and check-out), `display_name`, `phone_id` in packets, and per-phone message receipts.

### Foreign keys and delete rules (settled)

| Child table | Column | Parent | On update | On delete |
|---|---|---|---|---|
| `positions` | `node_id` | `nodes.node_id` | CASCADE | RESTRICT |
| `positions` | `uploaded_by` | `nodes.node_id` | CASCADE | RESTRICT |
| `messages` | `sender_node_id` | `nodes.node_id` | CASCADE | RESTRICT |
| `messages` | `to_node_id` | `nodes.node_id` | CASCADE | RESTRICT |
| `messages` | `uploaded_by` | `nodes.node_id` | CASCADE | RESTRICT |
| `alerts` | `node_id` | `nodes.node_id` | CASCADE | RESTRICT |
| `alerts` | `raised_by` | `nodes.node_id` | CASCADE | RESTRICT |

### Deleting a node = renaming it (settled)

- A node is never really deleted. "Delete" renames `node_id` from `!a1b2c3d4` to `deleted_!a1b2c3d4`. `ON UPDATE CASCADE` carries the new ID into every table, including `uploaded_by`, `to_node_id` and `raised_by`.
- A BEFORE DELETE trigger on `nodes` does the rename and cancels the real delete, so a plain `DELETE` can't destroy history. `ON DELETE RESTRICT` is the backstop.
- If a node is deleted, re-registered under the same ID and deleted again, the second rename would collide, so add a numeric suffix only on collision.
- A re-registered device gets a fresh `nodes` row under its original ID. Its old history stays under the `deleted_` ID.
- The app hides `deleted_` nodes from the map and Nodes screen. The base's history view can still show them.
- With open anon access, restrict delete permission in Supabase so the app can insert and read but not delete.

### Storage bucket `maps` (added 2026-11-24, Phase 3)

- Public bucket for offline map files, one folder per area (`upm/` first): `upm.pmtiles`, `style.json`, `fonts/`, `sprites/`, `manifest.json`. SQL in `DATABASE_SQL.md` section 10.
- Public read only. The app can't upload or delete, and only the user uploads, through the dashboard. Never store channel keys, QR images or personal data in it.

## 5. Plan

> Priority: Phases 1 to 5 matter most. Phase 6 is the first to cut if time runs short.

| Phase | Name | Done when |
|---|---|---|
| 0 | Environment | (none) |
| 1 | Scaffold | The app opens with five empty screens |
| 2 | Bluetooth | It pairs and shows device info |
| 3 | Live map | Nodes update in real time (a second node is needed to see others) |
| 4 | Supabase sync | Offline-collected positions appear in Supabase |
| 5 | Signal-loss alert | Powering off a node triggers the alert and the message reaches the other phone |
| 6 | Messaging | Two devices exchange messages over LoRa |
| 7 | Testing and FYP evidence | (none) |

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

### Phase 2: Bluetooth

- Scan and connect to the Heltec V4
- Read node info and firmware version
- Pairing screen (role, threshold, channel QR). The threshold moved to a base-only "Signal-loss alert" card in Settings (user, 2026-12-18): 1 to 120 minutes, default 10, with its own Save that keeps the pairing time, so changing it mid-trip doesn't reset the Log or chat. Confirming a role on the Connect page uses the current value, or 10 for a new device.
- Reconnect handling
- Design detail (approved 2026-11-24): `docs/superpowers/specs/2026-11-24-phase2-bluetooth-design.md`. Libraries: `react-native-ble-plx`, `@meshtastic/protobufs`, `expo-camera`, `react-native-qrcode-svg`, `expo-sqlite` (key-value store for device, role, threshold, pairing time), `expo-crypto`. Threshold shown for base only. Reconnecting never resets the pairing time.
- Position precision (fixed 2026-12-16): the private TrackMe channel is created with `moduleSettings.positionPrecision = 32` (exact positions over LoRa), and the QR carries it to the hiker. Found with two phones: on Meshtastic's default channel each phone saw the other Heltec rounded to a ~5.8 km grid (precision 13). Left unset, the value is 0, which shares no position on the channel.
- FromNum UUID (fixed 2026-12-16): the app subscribed to a wrong FromNum UUID (`ed9da18b-2221-…`), so the subscription failed silently and the phone only read data when it connected (dots froze, then jumped on reconnect). The real one on firmware 2.7.26 is `ed9da18c-a800-4f66-a670-aa7547e34453`. The link now refuses to connect if FromNum is missing, and a later notify error drops the link so the normal reconnect runs.

### Phase 3: Live map

- MapLibre with nodes heard
- Nodes screen (status, battery, last heard)
- Online tiles first, then PMTiles offline download
- Changed 2026-12-16 (user's choice, option A): the offline map becomes a MapLibre offline pack (`OfflineManager.createPack`) of the online Liberty style, so it looks the same online and offline. Area: a 50 km square centred on UPM (101.715, 3.0), zoom 0 to 14. Built 2026-12-16 (`src/lib/offlineArea.ts`, `src/lib/offlinePack.ts`, the Offline map card on the Connect tab). The Map always loads the Liberty style, and MapLibre serves the saved pack when offline. Not yet checked on the phones. (Replaced by Mapbox 2026-12-28, see "Mapbox" in section 5.)
- Design detail (approved 2026-11-24): `docs/superpowers/specs/2026-11-24-phase3-live-map-design.md`. Nodes come from the Bluetooth link (NodeDB plus live packets), kept in memory. Tapping a dot shows name, coordinates, last heard and battery. Online tiles from OpenFreeMap. First offline area is UPM Serdang (bbox 101.685,2.975,101.745,3.025), cut with the `pmtiles` CLI and hosted in a public Supabase Storage bucket `maps`. Starts with a throwaway test that `pmtiles://` works on the phone.

- Agreed addition (2026-12-16): "Request position" on the Nodes tab, base phone only (off the Nodes page since 2026-12-28, still on the map's node card). Opens the Map centred on the node with a spinner, then a green "Location updated!" or a red "No answer from the device" (60 s timeout; "Not sent" when it can't be handed over). Cooldown off for now: buttons are disabled only while a request is waiting (changed 2026-12-16). Every live position is also logged to the Metro terminal (device ID, coordinates, time like 3:47 pm). Design: `docs/superpowers/specs/2026-12-16-request-position-design.md`. Built before the Phase 4 commit, at the user's request (2026-12-16). Tested on the phones by the user (2026-12-16): no problems found. The firmware's reply limit for repeated requests was not measured.

### Phase 4: Supabase sync

- User runs `DATABASE_SQL.md` sections 1 to 6 and its section 8 test (done 2026-11-15)
- SQLite cache and upload queue, following the rules in section 7 of `DATABASE_SQL.md`
- Dedupe
- Trail replay data
- Design detail (approved 2026-11-25): `docs/superpowers/specs/2026-11-25-phase4-supabase-sync-design.md`. Trail replay is data only (full position history locally and in Supabase, no display). Local SQLite tables mirror Supabase `nodes` and `positions` with a per-row upload state (pending, done, parked). Only live `POSITION_APP` packets become position rows. Upload only, no Realtime or read-back. Libraries: `@supabase/supabase-js`, `expo-network`. Sync status on the Settings screen. No database change.

### Interface restyle (agreed 2026-12-16, before Phase 5)

- The user's own reference design (Michibiki, a zip they supplied) gives the look only: no code, data or logic is copied. Cream background `#ede3d0`, white cards with 24 px corners, warm borders `#dccfb8`, espresso text `#2b2118`, soft pill buttons, round floating map buttons, line icons drawn with `react-native-svg`.
- Font: **Inter** (SIL licence), because the reference's SF Pro may only be used on Apple devices. The five weights (400 to 800) are in `assets/fonts/` and built into the app through the `expo-font` plugin in `app.json`, so `font-bold` and friends use the real Inter file on Android. All text goes through `src/components/ui/Text.tsx`.
- Built (2026-12-16): shared pieces in `src/components/ui/` (theme, Text, Icon, layout, Button, MapControl) and `src/components/TabBar.tsx`. The map renders as a TextureView (`androidView="texture"`) so the tab bar's glass can blur it. Needs one native rebuild (`expo-blur`, built-in fonts). Not yet checked on the phones.
- Tab bar shape (user, 2026-12-20, after a reference picture, in the app's colours and glass): a rounded bar (corner radius 26) with a curved dip in its top edge; Map is a raised solid-blue circle with a white icon sitting in the dip; the other four tabs (Chat, Nodes, Connect, Settings) are icons only, grey, and the active one turns blue with a short blue line above it that slides between tabs. Same glass as before (blur, sheen, bright rim), cut to the shape with `@react-native-masked-view/masked-view` 0.3.2 (already in the build through expo-router; added to `package.json`, no native rebuild); the shadow is drawn in SVG so it follows the dip. Shape maths in `src/components/tabBarShape.ts` (tested). The sliding pill highlight and the labels are gone. Pressing the Map circle (user, 2026-12-20): the circle stays put and turns a darker blue (`#1e3a8a`) while the icon shrinks and springs back like the other tab icons. Grain (user, 2026-12-20): the blur library (Dimezis BlurView 3.1.0, used by expo-blur) lays a noise texture over the blur by default, and expo-blur has no option for it. expo-blur is patched to set up the blur without it (`setupWith(target, 4f, false)` in `ExpoBlurView.kt`), saved as `patches/expo-blur+58.0.6.patch` and re-applied by `patch-package` on every install (`postinstall` script; `patch-package` is a dev dependency). Needs a native rebuild. A white veil was tried first and dropped. Blur lowered (user, 2026-12-20): 1 px over the map, 3 px over the cream screens (was 2 and 5). Bar height 60 (`TAB_BAR_HEIGHT` in `layout.tsx`, set by the user 2026-12-20; was 70). If expo-blur is upgraded, the patch must be redone. (Still the bar in use: other designs were tried on 2026-12-27 and dropped. Labels, easing and what changed: "Navigation redesign" below.)
- Motion (2026-12-16): the tab highlight slides with a light spring, and the blue icon and label travel with it. The slide is **off in development builds and on in release builds** (`ANIMATE_TABS = !__DEV__` in `TabBar.tsx`; user, 2026-12-16: it must be on in any release build). Every button, tab and tappable row shrinks slightly while pressed and springs back (`src/components/ui/PressableScale.tsx`). Glass (2026-12-16): lighter over the map (blur radius about 12, white veil about 16%) and stronger over the cream screens, with a top-lit sheen and a bright inner rim for a liquid-glass look. All tabs are built at startup (`lazy: false`) so a tab change only swaps screens. Unused files removed: `src/lib/offlineMap.ts`, `src/lib/mapStyle.ts`, `tests/mapStyle.test.ts`, `assets/splash-icon.png` (all in git history). (Replaced 2026-12-27, see "Navigation redesign" below.)
- Tab bar: a floating frosted pill (`expo-blur`) with a sliding highlight. Tabs renamed and reordered to **Chat · Nodes · Map · Connect · Settings** (Chat was Messages, Connect was Pairing). The route files keep their names. (Replaced 2026-12-27, see "Navigation redesign" below.)
- Map buttons in the new style: logo top left, legend (list) and log (bell) bottom left, centre-on-me (crosshair) and emergency (warning, hikers only) bottom right. The reference's "Safety" button is left out. The legend works now (tap a node to centre on it), and the node info card gets Request position. The log and emergency buttons are placeholders until Phase 5 builds the alerts. (2026-12-27: the logo is gone; the map has no title.)

### Mapbox (user, 2026-12-28)

- The map moved from MapLibre to Mapbox: `@rnmapbox/maps` 10.3.19, the React Native package around Mapbox's Android Maps SDK (11.33.0). MapLibre is removed: both define a native `NativeMapViewModule`, so they can't be in one build.
- The token is set in `src/lib/mapbox.ts`, and everything that uses Mapbox waits for it (`mapboxReady`). A public token (`pk.`) with the default scopes is enough.
- The Mapbox logo and credits button are required on the map (they may be moved, not hidden), so they sit at the top left, under the status bar or top bar (user, 2026-12-28), and the map's messages start below them. The background picture behind the other pages has no logo.
- Download failures ("No internet" bar) come from Mapbox's log messages (`src/lib/mapNetwork.ts`). When the server does answer, for example about a wrong token, it stays a red error.
- The offline download reads Mapbox's events directly (`src/lib/offlinePack.ts`), because the package's own listeners stop at a "complete" that also comes while it is still counting files. The saved map belongs to one style, so another style means a new download and a new `OFFLINE_AREA.name`.

### Navigation redesign (user, 2026-12-27)

- First step of the UI/UX redesign. Design: `docs/superpowers/specs/2026-12-27-navigation-redesign-design.md`; plan: `docs/superpowers/plans/2026-12-27-navigation-redesign.md`. **Built 2026-12-27, first look on the Oppo done, committed as Phase 7a (2026-12-28), full phone check still to do.**
- Tab bar: **the original bar of 2026-12-20** (see "Tab bar shape" above): curved dip, raised Map circle, the open page's icon blue with a short blue line above it, icons only, and see-through glass on every page (blur 1 px over the map, 3 px elsewhere). Changed 2026-12-27 (user): the Map circle is solid blue with a white icon on the map, and see-through glass with a blue icon on the other pages. The line slides between the other tabs (passing behind the circle), fades out where it is when the map opens, and fades in at the new tab when leaving the map (`lineMove` in `tabs.ts`). Order Messages · Nodes · Map · Connect · Settings. Hidden in an open chat and while typing. `src/components/TabBar.tsx`; tab order and when it shows in `src/lib/nav/tabs.ts` (tested).
- Tried and dropped the same day (user): round glass buttons in the screen corners; a glass pill; the pill in solid blue away from the map; a solid white bar with Map as a blue circle inside it.
- **Every animation eases in and out** (user, 2026-12-27): `EASE` in `src/components/ui/motion.ts`, used by the page slide, fades, pressed buttons and the bar's blue line (no more spring), the pulsing rings and the new-message sheet. The Signal lost, SOS and "Are you OK?" boxes fade through `src/components/ui/FadeModal.tsx`, which skips the fade when the app isn't on screen, so an alert is fully there when the phone is unlocked. Opening a chat uses Android's `slide_from_right`, which also eases in and out.
- Lighter blue (user, 2026-12-27): `info` is `#3b82f6` (was `#1d4ed8`) for icons and backgrounds, `info-text` `#2563eb` for blue text, your own chat bubbles and the unread count, so small text stays readable outdoors; `info-soft` is `#dbe8fe`.
- The Offline map card moved from Connect to Settings, under Sync (user, 2026-12-27).
- **Connect page redesigned** (user, 2026-12-28, after the Meshtastic app's Connect page, in our own colours). A device card on top (`src/components/DeviceCard.tsx`): "No device connected", connecting, reconnecting, or the device's round short name, battery, name, Bluetooth name, signal bars (read every 5 s while the page is open), firmware, radio preset and role, with "Forget device" as its last row. Below it "Available radios" with a Scan button, only while no device is connected. No Role card, Pairing card or Save button any more. Node ID, hardware and the pairing time are no longer shown here.
  - When a new device has connected, a box says "Please choose a role" (`src/components/RoleDialog.tsx`, over any page): Hiker or Base (the chosen one is solid blue, `info`, with white text; Confirm is the same blue), nothing chosen at first, and Confirm saves the pairing. A saved device that reconnects is never asked, so the pairing time stays (`needsRole` in `src/lib/mesh/connectView.ts`, tested). To change role or start a new trip: Forget device, then connect again.
  - "Forget device" asks first (`src/components/ForgetDialog.tsx`; user, 2026-12-28). Cancelling a connection that isn't saved yet doesn't ask.
  - The Channel card appears only after the role is saved.
  - In the radio list the signal bars are at the right edge. Three bars are light green, two yellow, one red, and no signal is all three near-black (user, 2026-12-28). The top bar no longer shows "Connecting…" or "Syncing device…"; it still shows "Reconnecting…" until a lost link is back, and errors (user, 2026-12-28).
- **Nodes page redesigned** (user, 2026-12-28, after the Meshtastic app's node list). Title with the count, a "Find a node" search (name, short name or ID), and a flat list on the page's own background with lines between the nodes (`src/components/NodeRow.tsx`): round short name with the battery under it (an empty battery and "?" when unknown), name, status, last heard as date and time, Meshtastic device role, and the LoRa signal of a node heard directly or the hops of one heard through others (`loraSignal` and `linkPatch` in `src/lib/mesh/nodes.ts`, tested). Not shown, because Track.Me has nothing behind them: the padlock, star and Logs icons. Pressing a row dims the page faintly, keeps that row bright and offers only "Show location on map" (`src/components/NodeMenu.tsx`). "Request position" is therefore only on the map's node card now. Every node shows last heard and role, and every node but your own shows signal (your device never hears itself); what isn't known is "Unknown" or empty signal bars (the Connect page's bars, not the Meshtastic slider), and the rows have 12 px more space at the left and right than the lines between them (user, 2026-12-28).
- **Settings redesigned** (user, 2026-12-28, after the Meshtastic app's Settings): a "Search settings" box and a list of rows, each opening its own page with a round back button (`src/app/settings/`; the navigation bar stays, and leaving Settings closes the open page). The pages slide exactly like the main tabs, easing in and out over 250 ms (user, 2026-12-28): `_layout.tsx` is a second tab navigator without a bar, because a native stack builds the page while it slides and loses the frames that show the easing (a JS stack would need `react-native-gesture-handler`, not installed). About Track.Me and Help & Documentation first, then Safety (Signal-loss alert on the base, Are you OK? check on a hiker's phone), App (Offline map, Sync, Background) and, in development builds, Preview. The cards themselves are the same as before, now without a title of their own.
  - **About** (`about.tsx`): what Track.Me is, the Heltec V4, the project (Final-Year Project, UPM; made by Muhammad Aidil Qayyim Din, user 2026-12-28), the version from `app.json`, and links to Meshtastic, OpenStreetMap and Mapbox. No supervisor's name and no GitHub link.
  - **Help & Documentation**: 12 topics with a search over their text. All text is in `src/lib/help.ts` (tested), kept on the phone so it works without internet, with times and limits taken from the code. Change it together with the app.
  - **Coloured notes** (user, 2026-12-28, after the Meshtastic app's Settings): on the Settings pages, About and help, each paragraph stands on its own with a small gap. Lines between them were tried and removed (user, 2026-12-28: "looks horrendous"); only rows that can be tapped have lines. Notes have their own colour (`Note`): orange for a warning (`warnText`), red for an alert or error, green for something that worked, grey for extra information. Explanations are 13 px and notes 12 px, against 14 px for normal text, with tight line spacing (`INFO_TEXT`, `NOTE_TEXT`). In `src/lib/help.ts` a paragraph gets one with `{ tone, text }`.
  - The grey top bar says "showing the saved offline map" only when the whole map is on the phone; otherwise "No internet · no offline map saved" (user, 2026-12-28; `useOfflineMapSaved` in `src/lib/offlinePack.ts`).
- **Message box** (user, 2026-12-28, after WhatsApp's): one long frosted pill with the round send button inside it at the right (when the text needs more than one line, it takes the full width and the button gets its own row under it, at the right; the quick replies then fade out above the box and fade in in that row, beside the button, where they slide sideways, and the other way round), floating over the page as high above the bottom edge as the navigation bar. No strip behind it. WhatsApp's plus, sticker, camera and microphone are left out, since the app only sends text (`src/components/chat/Composer.tsx`).
- **Pages under a top bar** (user, 2026-12-28): with a bar showing, such as "No internet", a page leaves only 2 px under it instead of the status bar's height again. The chat counts the bar's height when the keyboard opens, so the message box stays above it (`src/context/TopBarsContext.tsx`).
- **Glass cards and map buttons** (user, 2026-12-28): cards over the blurred map picture are see-through glass (40% white instead of 78%, light at the top, no outline, a very soft shadow; `CARD_GLASS` in `src/components/ui/Glass.tsx`). The map's round buttons use the navigation bar's glass, with no shadow and a faint blue line around them (1 px, `info` at 35%; tried and kept by the user, 2026-12-28). The navigation bar and its Map circle have no outline (their bright rim is gone), but keep their soft shadow. The map's cards (Legend, Log, node card, messages) use a stronger blur so the text stays readable. The map's buttons and cards blur only the map, through a blur target of its own in `src/app/index.tsx`. Pop-up boxes stay white.
- **Liquid glass** (user, 2026-12-28; only on the navigation bar, its Map circle and the map's round buttons; replaces "no outline" and "no white veil" for these): 45% white inside so it is less see-through (`GLASS_WHITE`), a curved shine under the top edge, a soft darker inside edge at the bottom, a fine light grain (`GRAIN`, `assets/grain.png`; tried and kept, replaces "no grain" of 2026-12-20 for these), and a thin rim that is bright at the top left and fades (`GlassLight` in `src/components/ui/Glass.tsx`). The bar's blue line stretches a little (30%) while it slides, easing in and out (user: 120% was too much). On Android 13 and newer the map also bends at the glass's edge (`roundLens`/`barLens` in `tabBarShape.ts`, drawn by `GlassLens.kt` in `patches/expo-blur+58.0.6.patch`; needs a native build). The Vivo (Android 12) shows everything but the bend. Panning the map on the Oppo takes about 31 ms a frame with the bend on or off (development build). Pop-up boxes stay plain white. The same look on the cards, search boxes, chat bubbles and message box was tried and dropped the same day (user): they keep their earlier glass, 40% white with no rim, shine or grain.
- **After `yarn remove`, run `yarn patch-package`**: Yarn restores the original library files and doesn't re-apply the patches. That brought the blur's grain back in the first Mapbox build (2026-12-28); fixed in the build after it.
- **Fixes from the Unslop review** (user, 2026-12-28: "fix 1-6, 8-10"; report in `.unslop-anything/visits/`):
  - The SOS, Signal lost and "Are you OK?" boxes keep the red header and the bottom button in place, and only the part between scrolls. Seen on the Oppo with four hikers at twice the normal text size.
  - Text wraps at large text sizes instead of being cut (titles, names, top bar, menus). The short name in the round picture keeps its size, so it stays in its circle.
  - The Nodes page says "Radio role: Client" (the device's Meshtastic role). "Role: Base" on Connect is the person's role.
  - Map dots at one place: a hiker in trouble on top, then you, then the others (`drawRank` in `src/lib/mesh/nodes.ts`). A name moves to another side of its dot when the place under it is taken.
  - Sync keeps the last upload's time across restarts (local `app_state`, `lastUploadAt`) and says "Positions waiting", "Positions uploaded" and "Positions that couldn't upload".
  - Errors say what failed: "No answer from the device", "Not sent. Check your device's connection", and a sentence for each Connect action.
  - A refused camera offers "Open app settings" in the QR scanner. Screen readers hear a node's status, last heard, radio role, battery and signal (`src/lib/mesh/nodeLabel.ts`).
  - Changing Android's text size while the app is open no longer breaks it: `plugins/withFontScale.js`, and text fields are built again at the new size (`TextInput` in `src/components/ui/Text.tsx`). Installed and tested on the Oppo (2026-12-28); the Vivo needs the new build too. Changed without leaving the app (a quick-settings switch), a page can keep the old size until the app is left and opened again.
  - Native changes: `expo prebuild --no-clean --no-install --platform android` updates the `android/` folder (plain `prebuild` clears it), then `gradlew :app:assembleDebug -PreactNativeArchitectures=arm64-v8a` and `adb install -r`.
  - Left as they are: online and silent map dots differing only by colour, the Sync button's "No internet" label, the violet centre-on-me icon and the pale blue links.
- **Buttons show when they're still working** (user, 2026-12-28): the words change, such as "Confirming…", with the three dots fading in one by one (`src/components/ui/LoadingText.tsx`; `busy` and `busyLabel` on `Button`). Only after 0.2 s, so quick taps don't flash, and the button takes no second tap meanwhile. Used by Confirm, Scan, Forget, Make private channel, Scan channel QR, Upload now, Save, Delete offline map, Request position, I'm coming, the emergency button and I'm safe. New buttons that wait for something use it too.
- White page background instead of cream (user, 2026-12-27). Behind every page but the map is the map as it was left, heavily blurred (user, 2026-12-27, after a reference photo; "style 1": frosted cards, 78% white until 2026-12-28, now glass, dark text). It stays still while the pages move over it. The blur is `BLUR` in `src/components/MapBackdrop.tsx`, set to 6 by the user (2026-12-27; 25 at most on their phones, 14 to be safe on others).
  - The picture is a small off-screen one (`snapshotManager.takeSnap`, a quarter of the screen each way, two zoom levels out), taken 0.6 s after the map loads or stops moving, or on leaving if it isn't ready. A picture of the live map (`createStaticMapImage`) froze the Oppo for about 0.7 s. Android can blur by at most 25 px, on at most 2048 px of height, so the small one is blurred and then stretched. Only the newest file is kept, and it is shown again right after a restart, or when the map can't load, until a new one is taken (user, 2026-12-28).
  - With no picture (none taken yet, or the phone cleared the app's cache) the pages are plain white with mist grey cards (`panel`, `#f0f3f7`). `usePanel()` picks the glass or `panel`. `card` (white) stays for things floating over the map and pop-ups.
  - It adds no measurable time to a page change (Oppo, 12 changes: 2.25 s average with and without). Device markers aren't in the picture.
- The map's four round buttons are 50 px (were 48) with a shadow at the bottom only and no outline.
- The bar, and the map's own four buttons when a card opens, fade over 250 ms (`src/components/ui/Fade.tsx`). To and from the Map, pages fade in place over 250 ms (user, 2026-12-27): the page fades in while the sharp map fades to its blurred picture, and back again on return. The other pages slide over 250 ms and follow the tabs' places in the bar (user, 2026-12-27): to a tab further right they slide left, and the other way round (`src/components/usePageMotion.tsx`; the direction comes from the order of the `Tabs.Screen`s, which a test keeps the same as the bar). The Map page fades itself (`src/components/useMapFade.ts`): its view needs `needsOffscreenAlphaCompositing`, or Android shows black behind a half see-through map, and on return it waits for the map's first new frame (about 0.3 s on the Oppo, 0.8 s at most by design). On in development and release builds; instant with Android's "reduce motion".
- The Chat page is now called **Messages** (user, 2026-12-27).
- Page titles at the top middle, except on the map, which has none (its messages moved up into that space); no "TRACK.ME" line and no logo inside the app. Leaving Messages closes an open chat, so its tab always opens the list. The title strip is 56 px plus a 4 px gap above and below (`TITLE_GAP` in `layout.tsx`, set by the user 2026-12-27).
- Font: **Inter** again (user, 2026-12-27), after trying Lexend the same day. Final (user, 2026-12-28): no more font trials. Set up as described in "Interface restyle" above.

### Phase 5: Signal-loss alert

- Local last-heard computation on base
- Banner and notification
- `alerts` rows
- "Alert nearby hikers" button
- Agreed additions (2026-12-16), split into two parts, each tested and committed on its own. More additions may still come before the design.
  - **Base is the hub.** Every emergency goes to the base first (siren, dialog over any tab, notification when in the background). The base then taps "Show on map" or "Alert hikers". Hikers get a siren and a dialog naming the hiker in trouble, and "Show on map" centres on the position sent inside the alert.
  - **Scenario 1, out of range:** 10 minutes with no new position raises the signal-loss alert on the base.
  - **Scenario 2, hurt but responding:** an emergency button on the hiker phone (with confirmation) sends the alert to the base. It repeats every 30 s with the latest position until the hiker taps "I'm safe". The hiker sees "Reached base station" (the firmware's delivery receipt) and "Base responded" when the base taps "I'm coming".
  - **Scenario 3, unresponsive:** if the hiker hasn't moved in 15 minutes (changed 2026-12-18 from "25 m": the averages of the first and last 5 minutes of the window are less than 50 m apart; evidence in `docs/NO_MOVEMENT_THRESHOLD.md`), their phone sounds an alarm and asks "Are you OK?" with a 60 s countdown. With no answer, it sends the emergency alert by itself, marked "No response from hiker". 15 minutes is a setting. No fall detection.
  - **Format:** alerts are plain text channel messages with a tag (for example `[SOS] ...`), readable in the official Meshtastic app too. Rows go into `messages` with type `sos` or `alert` (no database change).
  - **5a (built and committed 2026-12-16):** a legend button on the Map (tap a node to centre on it and open its card), Request position in the node's info card, and the Log button with an empty "No alerts yet" card. Together with the interface restyle and the 50 km Liberty offline map. Everything else moved to 5b (user, 2026-12-16).
  - **5b (moved from 5a, 2026-12-16):** keeping the app running in the background, the signal-loss alert on the base (siren, dialog over any tab, notification, clearing when heard again), "Alert hikers" with the hiker-side siren and dialog, `alerts` rows, `alert` message rows (and the message upload they need), and the Log entries: newest first, a line for each silent node every minute from 1/10 to 10/10 (ending in "alert raised", which then counts up live; changed 2026-12-17), "heard again" lines, emergencies, "Alert hikers" sends and "I'm coming" replies. Tapping a line centres on the node. The base sees everything. Hikers see the alerts they received and their own emergency sends. Saved on the phone, showing only entries since pairing. Logging the hiker's own location broadcasts (sent or not heard) was considered and dropped by the user (2026-12-16): the phone only gets its own fix from the Heltec's broadcast, so it can't confirm delivery without changing how positions are sent.
  - **5b (as before):** the emergency button, the "Are you OK?" check, delivery confirmation and "I'm coming", `sos` message rows. Phase 6 no longer needs its own SOS button.
  - **5b steps (user, 2026-12-16), each tested on the phones before the next:** 5b-1 background running; 5b-2 signal-loss alert, Log entries and `alerts` rows; 5b-3 "Alert hikers" and the message upload; 5b-4 emergency button with "I'm safe", "I'm coming" and `sos` rows; 5b-5 the "Are you OK?" check. **5b-3 shelved by the user (2026-12-17):** "Alert hikers" is kept aside for later and the work goes on with 5b-4; the message upload moves to 5b-4, which needs it for `sos` rows. Plan kept for when it comes back: an "Alert hikers" button in the Signal lost box and on the alerted node's card, sending `[ALERT] <name> (<id>) lost signal N min. Last seen <lat>, <lon> at <time>` on channel 0; hikers get a siren, a red box and "Show on map" to the position inside the alert; open questions then were an automatic `[CLEAR]` when the hiker is heard again, and automatic repeats. **5b-4 "Reached base station" (user chose option b, 2026-12-17):** the SOS stays a channel 0 message, and the base app replies automatically when it receives one; that reply is what the hiker sees as "Reached base station". No base ID in the pairing QR (option a, a direct message with the firmware's delivery receipt, was not chosen). This replaces "the firmware's delivery receipt" in scenario 2.
  - **5b-4 emergency button (built 2026-12-17, to test on the phones):**
    - **Hiker:** the Map's ⚠ button asks "Send emergency to base?", then sends `[SOS] <name> (<id>) needs help at <lat>, <lon>` (or "Position unknown") on channel 0, again every 30 s with the latest position from its Heltec. A red panel at the top shows "Sending to base…", then "Reached base station" (the base's automatic answer), then "Base responded · help is coming", the number of sends, and "I'm safe" (with a confirm), which sends `[SAFE] <name> (<id>) is safe` and ends it. If the Heltec can't be reached it says so and keeps retrying. The SOS survives an app restart.
    - **Base:** each SOS gets an automatic answer, `[RECEIVED] Base got the SOS from <name> (<id>)`, or `[COMING] Base is coming to <name> (<id>)` once "I'm coming" is tapped. The first SOS opens a red "SOS" box over any tab (siren; "I'm coming", "Show on map", ✕ and "Dismiss"; it comes before the Signal lost box), a notification that rings while locked (with Dismiss), the red top bar ("SOS · <name> needs help"), and the hiker's dot gets the double red ring with "SOS" above it. `[SAFE]` closes it. Other hikers' phones ignore SOS messages.
    - **Log:** base "<name> sent SOS · still sending", "I'm coming sent to <name>", "<name> is safe"; hiker "You sent SOS", "SOS reached base station", "Base responded · help is coming", "You marked yourself safe". The hikers' Log is now active too, with the unread dot.
    - **Supabase:** every SOS, RECEIVED, COMING and SAFE message sent or heard is a `messages` row (`message_type = 'sos'`, `channel_index = 0`, no `to_node_id`, `packet_id` set by the sending app, `status = 'sent'` for its own sends). Uploaded after positions and before alerts, with `ignoreDuplicates` on `(sender_node_id, packet_id)` (section 7). No database change. On the phone: local table `messages` (migration 3), stored once per sender and packet ID so replays are ignored.
    - **Dev preview:** Settings has "Show SOS box" and "Map: SOS".
  - **5b-5 "Are you OK?" check (user approved the 50 m rule and the defaults 2026-12-18, built and committed 2026-12-18):** hiker phone only.
    - **Rule:** the phone keeps its own Heltec's GPS fixes (stamped with the phone's clock). When a whole window (15 min by default) has passed since the last reset and the average of the first 5 minutes is less than 50 m from the average of the last 5 minutes, it asks. No fix at either end of the window means no question (no GPS, or the Heltec isn't connected).
    - **Asking:** the app switches to the Map tab and opens a red "Are you OK?" box in the Signal lost box's style (user, 2026-12-18): "Not moved for", "SOS sent in" countdown, "Your position" and a green "I'm OK" button (the back button doesn't close it), and the siren while the app is open; when it isn't, an alarm notification with an "I'm OK" button. "I'm OK" starts a new window and logs "Are you OK? · answered".
    - **No answer:** sends the SOS by itself as `[SOS] <name> (<id>) no response at <lat>, <lon>` (or "no response. Position unknown"), resent every 30 s like a normal SOS, and logs "No response · SOS sent". The hiker's panel says "SOS sent · no response"; "I'm safe" ends it as usual.
    - **Base:** the SOS box shows "No response from hiker · sent by Are you OK?", the notification is titled "No response from <name>", and the Log line is "<name> sent SOS · no response from hiker". No database change (still an `sos` message row).
    - **Ringing on lock, all boxes (user, 2026-12-18):** Signal lost, SOS and "Are you OK?" share one rule. On screen: box and siren, no notification. Locking or leaving the app with a box open: its notification rings. Back on screen: the notification is cleared before the siren starts, so they never overlap. Several at once: only the first rings, the rest go quietly to a new "alerts-quiet-v1" channel for 5 s.
    - **Settings (hikers):** "Are you OK? check" card: 10 to 60 minutes in 5-minute steps (default 15; the minimum was 5 until the user chose 10 on 2026-12-18, because a 5-minute window compares the same 5 minutes with itself and always reads 0 m, so it asked even while walking; a saved 5 becomes 10), "Pause 1 hour" (ends by itself; "Resume now"). No check while an SOS is open. Dev Preview card: "Ask Are you OK? now" (real: no answer sends an SOS).
  - **5b-1 background running (built 2026-12-16, phone-tested 2026-12-17):** an Android foreground service (`react-native-background-actions`, type "connectedDevice", no time limit) runs while a device is paired, so the Bluetooth link, sync and the app's timers keep going with the screen off or the app in the background. Notification "Track.Me is running" with the connection state; tapping it opens the app. Starts only while the app is open (Android 12+ rule) and again whenever the app comes back to the front; stops when the device is forgotten. Notification permission is asked once connected. `plugins/withBackgroundService.js` adds the service type and permissions so `prebuild --clean` keeps them. Settings has a Background card with "Open app settings" for the Vivo/Oppo battery setting. Swiping the app away from recent apps is expected to stop it (limitation 34).
  - **5b-1 phone test (2026-12-17):** notification and permission prompt on both phones; base phone locked 15 minutes with the hiker phone offline, and Supabase shows the hiker's positions uploaded by the base every 60 s throughout, no gap; last heard current on unlock; notification shows Reconnecting/Connected when the base Heltec is switched off and on; forgetting the device removes it. Swiping the app away removes the notification (tracking stops) and reopening brings it back, as expected.
  - **Dots kept across reconnects (user chose option 1, 2026-12-17):** after the base Heltec was switched off and on, its own dot was missing until its GPS found a fix again, because the app cleared the node list on every reconnect. Now the list is cleared only when a different device answers (its node number in `myInfo`); on a reconnect to the same Heltec every dot stays at its last known position (phone-tested 2026-12-17). Auto-requesting positions on reconnect (option 2) was not built; revisit only if dots still go missing.
  - **5b-2 signal-loss alert, Log and `alerts` rows (decided 2026-12-17, built 2026-12-17, phone-tested by the user 2026-12-17):** base phone only.
    - **Watched nodes:** every node that has sent a position since pairing, except the base itself (old nodes and the relay, which sends no positions, never alarm). Silence is the time since the node's last position (the Heltec's receive time, so replayed positions count), against the pairing threshold (default 10 min), with a 30 s grace so a slightly late broadcast isn't a miss.
    - **Log (changed by the user 2026-12-17):** a new line every minute, 1/10, 2/10 … 10/10 ("alert raised"); no lines after 10/10, the "alert raised" line counts up live instead ("now 14 min"); a red dot on the Log button while there are silent or alert lines not yet seen (cleared by opening the Log, saved per pairing); "heard again after N min" when a position returns. After a pause only the highest missed milestone is logged. Newest first, saved on the phone, shown since pairing; tapping a line centres on the node. Hikers' Log stays empty until 5b-3.
    - **Alert at the threshold:** siren, a red "Signal lost" box over any tab (✕, "Show on map", "Dismiss"; the alert stays open until the hiker is heard), a red banner while any alert is open (tap to reopen the box), and a notification when the app is in the background with a "Dismiss" button. The user chose all of these (2026-12-17; red box and notification Dismiss added the same day).
    - **Map (user, 2026-12-17):** from 1/10 the dot is red with a pulsing red ring and "Reconnecting…" (dots cycling) above it; once the alert is raised it is red with two steady red rings and "Signal Lost" above it. Legend entry "Signal lost". A dev-only Preview card in Settings shows the box and both map styles without waiting.
    - **Siren rings on silent (user, 2026-12-17):** the notification channel plays an original generated two-tone siren (`assets/sounds/siren.wav`) as an alarm sound; while the app is open the dialog loops the same siren through `expo-audio` (media volume).
    - **Clears** on the hiker's next position: `resolved_at` = that time (never before `raised_at`), dialog, notification and red dot go.
    - **Pauses** while the base's own Heltec is disconnected, and checks again 1 minute after it reconnects, once it has replayed what it heard. While paused, the base's Map says "Not connected to your device · alerts paused" (user, 2026-12-18), so a missing "Reconnecting…" doesn't look like a fault. **Top bars (user, 2026-12-18, built the same day, to test on the phones):** ongoing states move from the Map's floating card to full-width bars at the top of every tab, like "Syncing device…": the base's "alerts paused" joins the device bar ("Reconnecting… · alerts paused"), and "No internet · showing the saved offline map" gets its own grey bar on every tab. Short replies to a tap (3 s, e.g. "Stopped watching …", "… has no GPS position yet") stay as floating cards on the Map. The bars stack in this order: device bar, grey "No internet", red SOS/signal-lost bar; only the first reaches under the status bar. The Map's blank-map message now reads "No offline map saved. Download it on the Connect tab."
    - **Supabase:** `alerts` rows (`node_id`, `raised_at`, `resolved_at`, `threshold_minutes`, `raised_by`) upload after nodes and positions, with `ignoreDuplicates` on `(node_id, raised_at)`; a resolve after the upload goes as its own update (section 7). No database change. On the phone: new local tables `alerts`, `log_entries` and `app_state` (migration 2), so an open alert survives a restart without being raised twice.
    - **New packages:** `expo-notifications` (local only) and `expo-audio` (no microphone permission, no background media service). Needs a native rebuild.
    - **Stop watching (user, 2026-12-17):** a device switched off on purpose looks exactly like lost signal, so the base's node info card has "Stop watching" (base only, for a watched or alerted node, with a confirm). It closes any open alert (`resolved_at` = the tap time, never before `raised_at`), clears the dialog, banner, notification and red dot, logs "‹name› checked in · stopped watching", and drops the node until it sends a position again (then it is watched from scratch). Switch the device off first, or it will be watched again at its next position. Supabase can't tell this resolve from "heard again"; only the phone's Log can. A hiker-side "Leave Track.Me" button (send `[LEAVE]`, reset its own channel, forget) was considered and not built.

### Phase 6: Messaging

- Shared channel send/receive and direct messages (hiker to hiker, hiker to base)
- Quick replies, SOS button, message types, per-message status with retry
- Rate limit and character cap
- Sync via the same queue
- Design approved by the user (2026-12-19): `docs/superpowers/specs/2026-12-19-phase6-messaging-design.md`; plan: `docs/superpowers/plans/2026-12-19-phase6-messaging.md` (8 tasks). Built as a separate chat part; the SOS code is not changed. No database change. Reading history back from Supabase stays out of Phase 6.
- **Built 2026-12-19, committed 2026-12-20 (phone checklist still to report):** `src/lib/chat/*` (rules, incoming, conversations, SOS lines, notifications), `src/context/ChatContext.tsx`, the Chat tab as a small native stack (`src/app/messages/_layout.tsx`): the list (`messages/index.tsx`) and the thread (`messages/[id].tsx`, URL `/messages/<everyone or node ID>`; the tab bar hides on it; back pops to the list). A thread can't be a hidden tab: expo-router 58 redirects a focused `href: null` tab to the first visible one (found 2026-12-20: opening a conversation showed a blank screen, then the Map), `src/components/chat/*`, `encodeText`/`routingFrom` in `textMessage.ts`, `isRelay` in `nodes.ts`, local migration 4 (`messages.status_sync`, `ever_sent`, `hidden`; own messages stay `sync = 'local'` until the Heltec takes them) and a status-update step in the uploader. Chat messages ask for an ack (`wantAck`). "Delete from this phone" hides the row. The Chat tab gets a blue unread dot. The "+" stays at the bottom right of the Chat list. In the "+" picker the dark backdrop fades in and out with an ease-in curve (no slide) while the sheet slides up (user, 2026-12-20). Thread header (user, 2026-12-20): under "Everyone", the device count includes this phone's own device plus every device heard since pairing, leaving out relays and deleted nodes (`chatMemberCount` in `nodes.ts`); a direct chat keeps "heard … ago". The back arrow shows an Android ripple when pressed. `tsconfig.json` now allows `.ts` import paths (`allowImportingTsExtensions`), so the pure chat modules can import each other under Node's test runner; Metro bundles it (checked with `expo export`). No new packages, no native rebuild, no database change.
- Agreed (user, 2026-12-19): the SOS button is already done in 5b-4. The Chat tab is a list of conversations in the style of the user's reference picture (look only): "Everyone" (channel 0) pinned on top, then one row per person with a round avatar showing the device's short name, the name, a preview of the last message, the time, an unread badge and a green dot when heard recently. A thread shows your messages as blue bubbles on the right and theirs as white bubbles on the left, with "Today" pills between days, the time and a status mark under your own (clock, ✓ sent, ✓✓ delivered, red ! failed, tap to retry), and quick-reply chips above the text box. A floating "+" starts a direct message. No photos, voice or media (200-byte text only). Colours stay the app's own (cream, white, blue), not the reference's orange. (Changed by the user 2026-12-27: "Everyone" is no longer pinned; the conversation with the newest message is first.)
  - Quick replies (user, 2026-12-19), one tap sends to the open conversation. Hikers: "OK, all good", "On my way", "Wait for me", "Taking a break", "Reached the checkpoint", "Need water", "Lost the trail". Base: "All OK?", "Where are you?", "Come back to base", "Stay where you are", "Help is coming", "Weather turning, head back".
  - New messages (user, 2026-12-19): with the app closed or the phone locked, a normal notification (the phone's usual message sound, not the siren) with sender and text; tapping it opens the thread. With the app open, no pop-up: an unread dot on the Chat tab and counts on the conversation rows.
  - Sending (user, 2026-12-19): status marks are clock (saved, not yet on the Heltec), ✓ (sent over LoRa), ✓✓ (direct message: the other Heltec acknowledged it; Everyone: another device repeated it) and red ! (the Heltec gave up; tap to resend). 5 s wait between sends with a countdown. Byte counter near the 200-byte cap, send off past it. A message written while the Heltec is disconnected waits and goes out by itself on reconnect if it is under 10 minutes old; older ones turn red ! for the user to resend or leave.
  - SOS lines (user, 2026-12-19): `[SOS]`, `[RECEIVED]`, `[COMING]` and `[SAFE]` messages show in "Everyone" as a small red centred line (e.g. "⚠ Hiker 2 sent SOS · 3:41 pm"), not a bubble; tapping it opens the Map on that hiker. They show on every phone, hikers included, and hiker phones also get a normal notification (not the siren) when another hiker's SOS starts and when they are safe (user, 2026-12-19). Repeats every 30 s collapse into one line per stage. The "+" list shows every device heard since pairing except your own and `deleted_` nodes; a conversation row appears only once a message is sent or received.

### Phase 7: Testing and FYP evidence

- GPS accuracy
- LoRa range under canopy
- Battery
- Reconnect stability (`snr`/`rssi` help)
- Finish Settings
- Write down known limitations (including open anon access)

## 6. Environment facts (checked 2026-11-15)

### Machine and tools

| Item | State |
|---|---|
| OS / shell | Windows 11, PowerShell (Git Bash also available) |
| Node | v22.23.5 via fnm (set as fnm's default). Shells that don't load fnm, such as `powershell -NoProfile`, still get the system v25.9.0. There is no `.node-version` file in the repo. |
| Yarn | 1.22.22 (classic), with `yarn.lock` in the repo |
| Java | 17 (Microsoft OpenJDK) |
| Android SDK | `C:\Users\aidilqayyim\AppData\Local\Android\Sdk`. `ANDROID_HOME` is set as a user environment variable, and `adb` is found in `platform-tools`. The first build installed NDK 27.1.12297006 and SDK Platform 37. |
| Ninja (2026-11-24) | The user replaced the SDK's `cmake\3.22.1\bin\ninja.exe` with ninja 1.12.1 (original kept as `ninja.exe.bak`). Ninja 1.10 failed on object paths over 260 characters (`react-native-safe-area-context` codegen) even with Windows long paths enabled. A fresh SDK or CMake install brings the old ninja back. |
| Phone | Shows in `adb devices` as `6107cf07`. |
| Offline map tools (2026-11-24) | Outside the repo: `C:\Users\aidilqayyim\tools\pmtiles\pmtiles.exe` (go-pmtiles 1.31.2), `C:\Users\aidilqayyim\tools\maps\gen\` (style generator with `@protomaps/basemaps` 5.7.2: `make-style.mjs`, `ranges.mjs`), and `C:\Users\aidilqayyim\tools\maps\upm\` (the files uploaded to `maps/upm/`). A new area: `pmtiles extract https://build.protomaps.com/<YYYYMMDD>.pmtiles <area>.pmtiles --bbox=... --maxzoom=15`, then the style, the same fonts and sprites, and a new `manifest.json`. Glyph ranges: include all 256 per font, because partial sets caused "Failed to load glyph range" errors. |
| Running the dev build | The only run command (changed 2026-12-16), phones on USB, in PowerShell: `adb devices \| Select-String "\tdevice$" \| ForEach-Object { adb -s ($_ -split "\t")[0] reverse tcp:8081 tcp:8081 }; yarn expo start --dev-client --localhost --android`. It forwards port 8081 to the PC over USB on every connected phone (plain `adb reverse` fails with two phones attached), starts Metro and opens the app by itself. Run the whole line again after every replug. (The backslashes before the pipes are only for this table; type plain pipes in PowerShell.) Over the network the phone could not reach Metro on the PC. |
| `.env` | Exists in the project root (created by the user, contents not read). Ignored by git. |
| Native folders | `android/` was generated by `expo run:android` on 2026-11-24 (no `ios/`). Native folders are ignored by git, so never edit them by hand. |
| Skills | `~/.claude/skills` holds the Superpowers copies plus `grill-me` and `grilling`. The user wants Superpowers kept. Do not delete it. |

### Repository

| Item | State |
|---|---|
| Git | One commit, `014e038 first commit.` (2026-11-15) |
| Uncommitted | `PROJECT_BRIEF.md` modified; `CLAUDE.md` and `DATABASE_SQL.md` not yet tracked |

### Folder contents

| Path | What it is |
|---|---|
| `package.json` | Expo 58, expo-router, expo-dev-client, NativeWind 4.2.7 with Tailwind 3.4, React 19.3, React Native 0.88.1, Reanimated 4.7, TypeScript 6.0. Scripts: `start` (`expo start --dev-client`), `android` (`expo run:android`), `ios`, `typecheck`. |
| `app.json` | Name Track.Me, slug `track-me`, scheme `trackme`, Android package and iOS bundle ID `com.trackme.app`, expo-router plugin, typed routes, portrait, light mode |
| `src/app/_layout.tsx` | Pages in slide order: Messages (`messages`), Nodes, Map (`index`), Connect (`pairing`), Settings. The tab bar is `src/components/TabBar.tsx`, the page changes `src/components/usePageMotion.tsx` and `src/components/useMapFade.ts` |
| `src/app/*.tsx` | The five screens, all placeholders built on `src/components/PlaceholderScreen.tsx` |
| `src/global.css`, `tailwind.config.js`, `babel.config.js`, `metro.config.js`, `nativewind-env.d.ts` | NativeWind wiring |
| `tsconfig.json` | Strict mode, `@/*` maps to `src/*` |
| `assets/` | App icons and splash image |
| `AGENTS.md` | Expo's general guide for coding agents |
| `.claude/settings.json` | Enables the Expo plugin for Claude Code |
| `.prettierrc` | Prettier config |
| `PROJECT_BRIEF.md`, `CLAUDE.md`, `DATABASE_SQL.md` | Project docs |

### Phase status (judged from the files only)

| Phase | Status |
|---|---|
| 0, Environment | Done (2026-11-24): Node 22 through fnm, `ANDROID_HOME` set, git repo, `.env` present, Supabase project created and `DATABASE_SQL.md` run (2026-11-15), phone listed in `adb devices`. |
| 1, Scaffold | Done (2026-11-24): Expo project, NativeWind, dev client, five placeholder screens. The development build installs over USB and opens on the phone. |
| 2, Bluetooth | Done (2026-11-24) on branch `phase-2-bluetooth`: scan (checks Bluetooth is on), connect with PIN, device info, role and threshold, save and auto-reconnect, base channel QR and hiker scan-and-write (QR scan tested by the user). Battery is left open (see section 7). |
| 3, Live map | Done (2026-11-24): live node dots (you, online, silent) fed over Bluetooth, tap for name, coordinates, last heard and battery; Nodes screen; online OpenFreeMap tiles with a plain-background fallback when offline; UPM offline map (PMTiles + style + all font ranges + sprites, 774 files, 13.2 MB) downloaded from Supabase Storage on the Pairing screen and working in airplane mode. `pmtiles://` with local files works on the phone. |
| 4, Supabase sync | Done (2026-12-16): SQLite cache and upload queue (nodes through `upsert_node`, then positions with dedupe), sync status and Upload now on the Settings screen (the button reads "No internet" when offline). Tested on the phones by the user: positions queue while offline, upload when back online, no duplicates in Supabase. |
| 5, Alerts | 5a done and committed (2026-12-16). 5b-1 background running built (2026-12-16), phone-tested and committed (2026-12-17). 5b-2 signal-loss alert built, phone-tested and committed (2026-12-17). 5b-3 "Alert hikers" shelved, then skipped by the user (2026-12-19), who moved on to Phase 6. 5b-4 emergency button built (2026-12-17) and committed (2026-12-18), with the two-siren fix, the "alerts paused" and "No internet" top bars and the hidden MapLibre download errors. 5b-5 "Are you OK?" check built and committed (2026-12-18), with ringing on lock for every alert box, the 10-minute minimum, and the no-movement threshold and satellite evidence in `docs/NO_MOVEMENT_THRESHOLD.md`. The user reported the full 5b-4 and 5b-5 phone checklists done (2026-12-19). Signal-loss threshold card moved to Settings (base only) and committed (2026-12-19). |
| 6, Messaging | Committed 2026-12-20 (phone checklist pending): Chat list, threads, quick replies, status marks with resend, 10-minute waiting rule, notifications, SOS lines, upload with status updates. |
| 7a, UI/UX redesign | Committed 2026-12-28 (full phone check pending): navigation bar, page motion, blurred map background, Connect, Nodes, Messages and Settings pages, About and Help, large-text and alert box fixes. Details under "Navigation redesign" in section 5. |
| 7b, Mapbox | Committed 2026-12-28, phone-tested by the user with the Outdoors style: Mapbox instead of MapLibre, the 50 km offline map at zoom 16, and the Mapbox logo at the top left. The logo's new place with a message and the "No internet" bar was seen on both phones the same day. Triangulation recorded as not needed, and "Future ideas" added to the issues log. Details under "Mapbox" in section 5. |
| 7b-2, Liquid glass | Committed 2026-12-28: the liquid look with light grain on the navigation bar, Map circle and map buttons, the map bending at their edges on Android 13 and newer, a small stretch of the blue line, and the blur library's "no grain" patch back in the build. Seen on both phones unpaired; still to see with a device paired. Details under "Liquid glass" in section 5. |

### Note: package command conflict

`AGENTS.md` says to install packages with `npx expo install`, but this project uses Yarn only. Use `yarn expo install <package>` instead. It gives the same SDK-matched versions and installs with Yarn because `yarn.lock` is present.

## 7. Open items

Done:

- [x] The user has two Meshtastic devices, enough to test the mesh, alerts and messaging (one hiker, one base). More than two nodes, or a relay, can't be tested yet.
- [x] The user has no Mac. Android only for now, and iPhone is out of scope.
- [x] Database columns settled in section 4. `sessions` was added and then dropped (2026-11-15): `role` is on `nodes`, and chats are filtered on the phone by pairing time.
- [x] Full SQL drafted in `DATABASE_SQL.md` (tables, indexes, functions, triggers, views, RLS, realtime, test script).
- [x] The user created the Supabase project and `.env`, and ran everything in `DATABASE_SQL.md` in Supabase (2026-11-15). The section 8 test ended with "ALL TESTS PASSED".
- [x] The user reviewed and accepted every choice in section 0 of `DATABASE_SQL.md` (2026-11-15).
- [x] `CLAUDE.md` updated to point to `DATABASE_SQL.md` and to record the chat visibility rule and the `deleted_` rename as settled.
- [x] Group chats removed entirely (no base-created channels, no `groups` tables). Messaging is direct messages plus the one shared channel.
- [x] Section 6 (environment facts) rewritten from the current repo and folder contents.
- [x] Heltec V4 firmware version is Meshtastic 2.7.26 (checked 2026-11-24). Phase 2 targets this version's BLE API and protobufs.
- [x] The phone shows in `adb devices`, and the development build installs over USB and opens with the five screens (2026-11-24). Phases 0 and 1 are done.
- [x] Two-phone test (2026-12-16): both phones show both Heltecs at their real positions, updating live about every 60 s (positions reach the other phone about 1 s after sending). Causes fixed: default channel rounding, channel position sharing off, wrong FromNum UUID. Temporary logging removed. All problems so far are logged in `docs/ISSUES_AND_LIMITATIONS.md`.
- [x] Phase 4 phone test (2026-12-16): offline queue, upload once online, no duplicates in Supabase. Request position tested on the phones the same day with no problems.
- [x] Code review of `DATABASE_SQL.md`, this brief and `CLAUDE.md` (2026-11-15). Every finding fixed: the `last_heard_at` bug in `upsert_node`, alerts in the offline queue (new dedupe key), a test script that reports pass or fail, upload queue rules, safer purge steps, and smaller items. See "Review fixes" in `DATABASE_SQL.md`.

Next steps (user, 2026-12-28, to do on 2026-12-29; nothing started):

- [x] Mapbox instead of MapLibre (2026-12-28): the user tested everything on the phones with Outdoors (offline map, airplane mode, dots, Request position, Signal lost and SOS marks) and it is okay. The 50 km download at zoom 16 takes about a minute and about 158 MB on the phone.
- [x] Map style: Mapbox Outdoors, chosen by the user after trying Mapbox Streets (2026-12-28).
- [ ] Fix every error in VS Code's Problems panel. On 2026-12-28 it listed 7 errors in 2 files: 1 in `src/components/MapBackdrop.tsx` (`setShown`) and 6 in `src/components/NodeRow.tsx` (`deviceRoleText`, `formatHeard`, `loraSignal`, `LoraSignal`, `snr`, `rssi`). `yarn typecheck` finds none of them, and those names do exist in the code, so the panel is probably out of date. Try "TypeScript: Restart TS Server" first, then fix what is left. The panel may only check open files.

Still open:

- [ ] Battery on the Pairing screen stays "Reading…". The node list value in the config dump was stale, so the app uses only the device's own live telemetry (port 67), and those packets do arrive but haven't given a battery value yet. The user chose to skip this for now (2026-11-24).
- [ ] Offline map for the actual test trail: an offline pack centred on the trail (same as UPM, new bounds), once the trail and radius are known.
- [ ] Testing with one Android phone: show the base QR on another screen (`adb exec-out screencap -p > base-qr.png`) and scan it after Forget. For later phases, the second Heltec can be driven from the PC over USB with the Meshtastic web client.

- [ ] Why the TrackMe channel made by the app had Share position "Off" although `makePrivateChannel` sets precision 32: the phone may have run old code, or the firmware may ignore the value. Test later: restart the base app, make the channel private again, check it on the Meshtastic website. That makes a new key, so the hiker re-scans the QR.

## 8. Risks

- Real-time vs battery at 60 s intervals
- Meshtastic BLE protocol versions
- Map download size for a large trail radius
- A single device limits mesh testing
- The deadline is tight

## 9. Messaging concepts (Meshtastic)

A channel is a name plus a secret key. Every device with the same name and key is "in" that group. Messages on a channel are encrypted with its key. Devices without the key can relay the radio packet but cannot read it. A device holds up to 8 channels (0 is primary, 1 to 7 are secondary). Track.Me uses only channel 0.

A direct message is addressed to one device's node ID. Recent Meshtastic versions encrypt it with the pair's own keys. It works between any two devices in the same mesh, with no shared group needed.

| | Shared channel | Direct message |
|---|---|---|
| Who receives it | Every device with that channel's key | One chosen device |
| Set up by | Sharing the channel (QR or link) | Nothing, just pick a node |
| Typical use | Announcements, whole-party chat, alerts | One-to-one chat |

In Track.Me, messages for everyone go on the primary channel (channel 0). This is the shared private channel, shared by QR at pairing, and it puts all devices in the same mesh. Messages for one person, hiker to hiker or hiker to base, are direct messages. Base-created group chats (secondary channels) were dropped, so channels 1 to 7 stay unused.

Meshtastic messages are short (at most about 233 to 237 bytes depending on firmware, so the app caps text at 200 bytes) and LoRa bandwidth is tiny. The design therefore favors quick replies and short fixed messages over free chat.

## 10. Column roles

### `nodes` (one row per physical device)

| Column | Role |
|---|---|
| `node_id` | Primary key. Meshtastic's device ID (like `!a1b2c3d4`), set by the hardware. Links every position and message to a device. |
| `node_num` | The same ID as a number. Mesh packets use the number, so the app converts between the two. |
| `long_name` | The device's full name, shown on the map, the node list and in chats. Rename the device in the Meshtastic app to change it. |
| `short_name` | The 4-character name for tight spaces such as map markers. |
| `role` | `hiker` or `base`, chosen at pairing. Decides who gets alerts and who sees "Alert nearby hikers". Empty for relay devices. |
| `hw_model` | Hardware type (Heltec V4). Diagnostics and the test report only. |
| `battery_level` | Latest battery percent. The base uses it to spot weak devices. |
| `last_heard_at` | Last time anything was heard from the device. The signal-loss alert is computed from it. |
| `created_at`, `updated_at` | When the row was first created and last changed. |

### `positions` (one row per received position)

| Column | Role |
|---|---|
| `id` | Primary key. A number the database assigns, so each row can be referred to on its own. |
| `node_id` | Which device this position belongs to. Draws the device's marker and trail on the map. |
| `packet_id` | Meshtastic's ID for the radio packet. Together with `node_id` and `recorded_at` it spots duplicates: two phones can hear the same packet, and the offline queue can retry, but the position is stored once. `recorded_at` is included because packet IDs can repeat after a reboot. |
| `latitude`, `longitude` | Where the device was. The map marker and trail come from these. |
| `altitude_m` | Height in metres. Useful on mountain trails and in the FYP report. |
| `ground_speed` | How fast the device was moving. Helps tell walking from resting. |
| `satellites` | How many GPS satellites the device saw. A low number means a less accurate fix, which matters under dense canopy. |
| `recorded_at` | When the GPS fix was taken, by the device's clock. Orders the trail correctly even when packets arrive late through relays. |
| `received_at` | When a phone actually received it. The gap from `recorded_at` shows mesh delay, and it feeds `last_heard_at`. |
| `uploaded_by` | Which phone's device uploaded the row to Supabase. Shows who relayed data to the cloud. |
| `hop_count` | How many devices relayed the packet. Shows how much the mesh helped reach out-of-range hikers. |
| `snr`, `rssi` | Signal quality and strength when received. The main data for the LoRa range tests in Phase 7. |

### `messages` (one row per message)

| Column | Role |
|---|---|
| `id` | Primary key assigned by the database. |
| `packet_id` | Meshtastic's packet ID. Together with `sender_node_id` it stops the same message being stored twice. |
| `sender_node_id` | Which device sent it. The chat shows that device's name. |
| `to_node_id` | Who a direct message is for. Empty means a channel message for everyone. |
| `channel_index` | Which channel a channel message went on. Always 0, the shared channel, since there are no group chats. |
| `message_type` | `chat`, `alert` (the base's "Alert nearby hikers") or `sos` (a hiker's emergency button). Alerts and SOS show as banners, not plain chat lines. |
| `text` | The message itself. The database allows up to 237 bytes, Meshtastic's upper limit, and the app caps it at 200. |
| `status` | `pending`, `sent`, `delivered` or `failed`, so the sender can see whether a message got through and retry. |
| `sent_at` | When it was sent. Orders the chat, and the "since pairing" filter uses it to hide old trips. |
| `received_at` | When a phone received it. Shows delivery delay and feeds `last_heard_at`. |
| `uploaded_by` | Which phone's device uploaded the row to Supabase. |

### `alerts` (one row per signal-loss event)

| Column | Role |
|---|---|
| `id` | Primary key assigned by the database. |
| `node_id` | The device that went silent. |
| `raised_at` | When the base raised the alert, after the device was silent longer than the threshold. Always sent by the app. Together with `node_id` it stops queue retries being stored twice. |
| `resolved_at` | When the alert was cleared, for example when the device is heard again. Empty means still open. It may already be set when the alert is uploaded, and deleting a node closes its open alerts. |
| `threshold_minutes` | The silence limit in force at the time (default 10). Shows in the report why the alert fired. |
| `raised_by` | Which base device raised it. Useful if more than one base is used. |

### Chat visibility

There is no per-person table. The phone remembers when it paired with its device and shows only messages since then, so a new trip starts with an empty chat. The base can browse all history. Hiding is only a filter while anon access is open (real protection needs Supabase Auth). The phone's local cache must apply the same pairing-time filter, because Meshtastic devices don't keep chat history.

## 11. Other facts to remember

- Emulator: Android emulators have no Bluetooth LE, so they can't pair with the Heltec V4. That is why testing is on a real phone only.
- Test hardware: the user has two Meshtastic devices (one hiker, one base). Relay and multi-hop behavior can't be tested until a third device is available.
- iPhone: no Mac, so Android only. Expo Go can't run this app. EAS cloud builds need a paid Apple account, and xtool doesn't build React Native.
- Working style: answers by number in plain chat (earlier replies sent as shell commands errored), and "yes" accepts the recommendation.
- Superpowers vs Grill-Me: Grill-Me is only the interview. Superpowers is the workflow skills for planning, test-first coding, debugging and review. Both are kept. Do not invoke Superpowers without a go.
- Skills location: `~/.claude/skills` is shared across the desktop app and VS Code. A new session only knows what is in this file and `CLAUDE.md`.
