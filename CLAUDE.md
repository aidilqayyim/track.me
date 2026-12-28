# Track.Me

IoT hiker tracking app for dense forest (Final-Year Project, UPM). Hikers and a base station use an Android app that pairs over Bluetooth with a Heltec V4 running stock Meshtastic firmware. Positions and messages travel over a LoRa mesh. Supabase only stores data when a phone has internet.

**Read `PROJECT_BRIEF.md` first.** It holds every settled decision, the draft database columns, the phase plan, environment facts and open items. Update it after each decision. Do not re-ask what it already settles.

## Working rules

- **Create or install nothing until the user says "go".** Ask before starting each phase.
- Build one phase at a time, in the order in the brief: scaffold, Bluetooth, live map, Supabase sync, signal-loss alert, messaging.
- Commit once per phase, only when asked.
- The database SQL lives in `DATABASE_SQL.md`. The user ran it in their Supabase project on 2026-11-15, so the live database matches it. Don't re-run it there, because the `create` statements fail on objects that already exist. Any database change needs new SQL for the user to run, plus updates to both `DATABASE_SQL.md` and section 4 of the brief.
- Do not delete or modify the Superpowers skills in `~/.claude/skills`.
- The user answers questions by number in plain chat. A plain "yes" accepts the recommended answer.

## Stack and commands

- Expo + React Native development build (not Expo Go), TypeScript, NativeWind, Mapbox (`@rnmapbox/maps`), local SQLite cache, Supabase.
- **Package manager: Yarn classic 1.x only.** Never use npm or pnpm. Use `yarn add`, `yarn start`, etc.
- Node 22 LTS through fnm (v22.23.5 is fnm's default). A shell that doesn't load fnm still gets the system v25, so check `node -v` if a build fails strangely.
- Android first. Test only on a real phone over USB with the real Heltec V4. No emulator and no mock device.
- iPhone is optional and later. It needs EAS plus a paid Apple account, or a Mac. xtool won't build React Native.
- Secrets go in a local `.env` that the user creates. Never write keys into code or chat, and keep `.env` out of git.

## Key design points

- Two roles only: `hiker` and `base`. The relay station is a plain device with no app.
- Meshtastic is the only firmware. Identity is the device node ID, with no accounts (open anon access is a documented limitation).
- Positions and messages upload from any phone that has internet. Use an offline queue that follows section 7 of `DATABASE_SQL.md` (upload order, error codes, separate status updates). Dedupe keys: positions `(node_id, packet_id, recorded_at)`, messages `(sender_node_id, packet_id)`, alerts `(node_id, raised_at)`.
- Maps use OpenStreetMap data. The map is Mapbox Outdoors, and the offline map is Mapbox's own download of that style (50 km around UPM, zoom 0 to 16), done once in the app (changed 2026-12-28 from MapLibre and OpenFreeMap; the older PMTiles files in Supabase Storage are unused). The token is `EXPO_PUBLIC_MAPBOX_TOKEN` in `.env`. Do not bulk download from the public OSM tile server.
- Signal-loss alert defaults to 10 minutes and alerts the base only. The base has a manual "Alert nearby hikers" button that sends a channel message.
- Devices are reused by different people, and a hike is a one-time trip. The phone saves its pairing time and shows only messages since then (`chat_for(node, since)`), so a new trip starts with an empty chat. There is no `sessions` table. `role` (`hiker` or `base`) is on `nodes`.
- Deleting a node renames it to `deleted_<id>` everywhere instead of removing history.

## Database rules

`DATABASE_SQL.md` is binding, the same as the brief. Read it before writing any database, sync or queue code, and follow it exactly. Change it only when the user agrees, and then update section 4 of the brief as well. The rules most likely to be broken:

- Write nodes only through `upsert_node()`, never by direct insert or update. Don't pass `p_last_heard_at` unless the node was really heard at that time.
- Upload nodes first (every node a pending row refers to: senders, `to_node_id`, `uploaded_by`, `raised_by`), then positions, messages and alerts.
- Never send `id`. Always send `positions.received_at` and `alerts.raised_at`, since they have no defaults. Every row in one batch has the same keys. The app sets `messages.packet_id` itself.
- Insert with `upsert(..., { onConflict: <dedupe key>, ignoreDuplicates: true })`. Send message status and alert `resolved_at` changes as separate updates, because ignored duplicates never overwrite.
- When a batch fails, retry row by row and act on the error code as in section 7: `23505` done, `23503` upsert the missing node and retry, `23514`/`22xxx`/`42501` park and log, network or 5xx retry with backoff.
- `sent_at` is the sending phone's time, or the device's receive time for messages heard over LoRa. Filter chats with `chat_for(node, since)` using the pairing time, and apply the same filter to the local cache.
- The app caps message text at 200 bytes (the database allows 237). Hide `deleted_` nodes from the map and Nodes screen.
- The app can read and insert, and update only `messages.status`/`received_at` and `alerts.resolved_at`. It never deletes. Never store a channel key in Supabase.
- Don't weaken a constraint, policy or grant to make app code work. Fix the app code, or ask.
