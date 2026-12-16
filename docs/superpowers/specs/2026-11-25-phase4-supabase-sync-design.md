# Phase 4: Supabase sync (design)

Approved by the user on 2026-11-25. The brief (`PROJECT_BRIEF.md`, Phase 4) and `DATABASE_SQL.md` (sections 1, 3, 5 and 7) are the source of truth. This file holds the detail.

## Intent

Positions heard over LoRa must not be lost when nobody has internet. Every phone saves what its Heltec hears into a local SQLite cache, then uploads it to Supabase as soon as it is online. The cache also keeps each node's full position history on the phone, which is the data a trail replay would use later. Done when offline-collected positions appear in Supabase.

## Goals

- Local SQLite cache of nodes and positions, filled from the Bluetooth link.
- Upload queue that follows section 7 of `DATABASE_SQL.md` exactly: nodes first through `upsert_node()`, then positions with `upsert(..., { onConflict, ignoreDuplicates: true })`, row-by-row retry on a failed batch, and the error-code table.
- Dedupe locally and in Supabase on `(node_id, packet_id, recorded_at)`.
- Full position history kept locally and in Supabase (trail replay data).
- A sync status section on the Settings screen, so the upload can be checked on the phone.

## Non-goals

- Any trail or replay display (user's choice, 2026-11-25: data only).
- Reading data back from Supabase, Realtime, or showing other phones' uploads.
- Messages and alerts tables and their upload steps. Phases 5 and 6 add them to the same queue, in the order section 7 sets (after positions).
- Pruning old cache rows.
- Uploading while the app is closed (no background task). Uploads run while the app is open.
- Any database change. The live Supabase schema already covers this phase, so no new SQL.

## Anti-goals

- A position silently lost because it hit an error the queue doesn't handle. Every row ends as uploaded, pending (to retry) or parked (with its error saved).
- An upload stuck forever because one bad row blocks the batch.
- A silent hiker looking "just heard" in Supabase because `upsert_node` was given a made-up time.

## Constraints

- `DATABASE_SQL.md` is binding. Nodes only through `upsert_node()`. Never send `id`. Always send `received_at`. Same keys in every row of a batch. App never deletes or updates positions in Supabase.
- Yarn only. New packages: `@supabase/supabase-js`, `expo-network`. Add `react-native-url-polyfill` only if supabase-js fails without it on the phone.
- Supabase URL and key come from `.env` (`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY`). Never in code. If either is missing, sync stays off and Settings says so.
- Tested on the real phone with the real Heltec V4, plus the second Heltec driven from the PC.

## Approaches considered

1. **Local copies of the Supabase tables, each row marked with its upload state. Picked by the user (2026-11-25).** One copy of the data that is both the history and the queue. Phases 5 and 6 add tables and rows the same way.
2. One outbox table of upload jobs, deleted when done. Simplest queue, but keeps no history, so trail data and the chat cache would need a second store later.
3. Cache tables plus a separate outbox pointing at them. Two structures to keep in step, with no gain over option 1.

## Decisions

### Where the data comes from

| Source | What is stored |
|---|---|
| Config dump `node_info` | Node row: number, ID, long and short name, hw model, battery, `last_heard_at` from `node_info.last_heard` (the device's own record of when it heard the node, so it is a real time). **No position row**, because there is no packet ID. |
| Live `POSITION_APP` packet (decoded) | Node row (heard now) and one position row. Skipped if the packet ID is 0 or the position has no fix (lat and lon both 0). |
| Live `NODEINFO_APP` packet | Node row: names, hw model, heard. |
| Live `TELEMETRY_APP` device metrics | Node row: battery, heard. |
| This phone's own device (`DeviceInfo` + saved pairing) | Own node row with `role` from the pairing. Only the own node ever sends `p_role`. |

### Position row (local and Supabase)

| Column | Value |
|---|---|
| `node_id` | `!xxxxxxxx` from `packet.from` (same as `idOf` in `nodes.ts`) |
| `packet_id` | `packet.id` |
| `latitude`, `longitude` | `latitudeI`, `longitudeI` × 1e-7 |
| `altitude_m` | `position.altitude`, or null |
| `ground_speed` | `position.groundSpeed`, or null |
| `satellites` | `position.satsInView`, or null |
| `recorded_at` | `position.time` (GPS time) if above 0, else `packet.rxTime` if above 0, else phone time. Only the GPS time is the same on every phone, so cross-phone dedupe works only for packets that carry it. |
| `received_at` | `packet.rxTime` if above 0, else phone time. Always sent. |
| `uploaded_by` | This phone's own node ID at upload time |
| `hop_count` | `hopStart - hopLimit` when `hopStart` is above 0, else null |
| `snr` | `packet.rxSnr`, null if 0 |
| `rssi` | `packet.rxRssi`, null if 0 |

All times stored locally as ISO 8601 UTC text.

### Local SQLite

- Database file `trackme.db` through `expo-sqlite`, separate from the existing key-value store. Versioned with `PRAGMA user_version`, so Phases 5 and 6 add their tables as migration 2, 3 and so on.
- `nodes`: same columns as Supabase `nodes` (without `created_at`/`updated_at`), plus `sync` (`pending` or `done`) and `changed` (a counter bumped on every local change). Writing a field merges it like `upsert_node` does: a missing value keeps the stored one, and `last_heard_at` only moves forward. Any real change sets `sync = pending`.
- `positions`: the columns in the table above (without `uploaded_by`, which is filled at upload), plus a local `id`, `sync` (`pending`, `done` or `parked`) and `error` (text, for parked rows). `UNIQUE (node_id, packet_id, recorded_at)`, written with `INSERT OR IGNORE`, so a packet heard twice is stored once.
- Writing a position also writes its node, in one transaction, so every pending position's node is in the local `nodes` table.
- The cache is never cleared by Forget or re-pairing. It is history, not chat.

### Upload queue

- One uploader, never two runs at once.
- Runs when `expo-network` reports the phone online, a few seconds after new rows are cached (debounced), every 30 s while online, and on "Upload now".
- Step 1, nodes: for each pending node (own node included), call `upsert_node` with the stored fields. Pass `p_last_heard_at` only if the row has one. Mark it done only if `changed` is still the value read, so a change during the call isn't lost. A temporary error stops the run. A permanent error is logged and the node stays pending; its positions then park through the `23503` rule below, so nothing waits forever.
- Own node ID for `uploaded_by`: the saved pairing's `nodeId`, else the connected device's `nodeId`.
- Other nodes' `hw_model`: the `Mesh.HardwareModel` enum name (for example `HELTEC_V4`), matching how `DeviceInfo.hwModel` is shown.
- Step 2, positions: batches of up to 100 pending rows, every row with the same keys, `upsert` with `onConflict: 'node_id,packet_id,recorded_at', ignoreDuplicates: true`. Success marks the batch done.
- A failed batch: if the error is temporary (no response, fetch failure, or HTTP 5xx), stop the run and retry later. Otherwise retry the rows one by one:

| Result | Action |
|---|---|
| Success or `23505` | Mark done |
| `23503` | Upsert the row's nodes (`node_id` and `uploaded_by`) again, then retry the row once. Still failing: park with the error text. |
| `23514`, `22xxx`, `42501` | Park with the error text, and log it |
| Network or 5xx | Stop the run, retry later |
| HTTP 401 or a `PGRST3xx` code (wrong or rotated key, added after review) | Retry later, never park |
| Any other code (builder's call: treated as permanent) | Park with the error text, and log it |

- Retry delay after a temporary failure uses `backoffDelayMs` from `src/lib/backoff.ts` (2 s doubling to 30 s), reset after a successful run.
- No upload while this phone has no own node ID yet (not paired and not connected), because `uploaded_by` would be missing.

### Settings screen: Sync section

Replaces the placeholder text. Shows online or offline, pending, uploaded and parked position counts, last successful upload time, the last error, and an "Upload now" button. If the `.env` values are missing it shows "Sync is off: Supabase settings missing" instead.

```
Sync
  Online · last upload 14:32
  Positions: 3 pending · 812 uploaded · 0 parked
  [ Upload now ]
```

### Code layout (builder may adjust names)

| File | Role |
|---|---|
| `src/lib/sync/rows.ts` | Pure: FromRadio → node patch and position row. Node-testable. |
| `src/lib/sync/errors.ts` | Pure: classify an upload error → done, missing node, park or retry. Node-testable. |
| `src/lib/sync/db.ts` | SQLite open, migration, cache writes, queue reads and marks |
| `src/lib/sync/supabase.ts` | Supabase client from `.env` (no session persistence), or null if not set |
| `src/lib/sync/uploader.ts` | The upload run described above |
| `src/context/SyncContext.tsx` | Subscribes to the device link, writes the cache, schedules runs, exposes counts to Settings. Sits inside `DeviceProvider` in `_layout.tsx`. |

`NodesContext` and the map stay as they are, in memory.

### Tests

- Node tests (`node --test "tests/*.test.ts"`) for `rows.ts` and `errors.ts`: the `recorded_at` and `received_at` fallbacks, no-fix and packet-ID-0 skips, hop count, SNR/RSSI zero to null, config dump gives no position, and every row in the error table.
- On the phone: with the phone in airplane mode and the second Heltec sending positions, pending count rises. Turn internet back on, and the rows appear in the Supabase `positions` table, with nodes in `nodes`. Reconnecting the device or pressing "Upload now" again adds no duplicates.

## Left to the builder

- File and function names inside the layout above.
- Debounce length after new rows (a few seconds).
- Whether supabase-js needs the URL polyfill on this React Native version.
- Logging format for parked rows (console is enough).
- Whether the Heltec delivers its own position packets to the phone. If it doesn't, the own node's positions are not uploaded in this phase. Note it in the brief's open items.
