# Phase 4 Supabase Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cache every node and live position the Heltec hears in a local SQLite database, and upload it to Supabase whenever the phone is online, following section 7 of `DATABASE_SQL.md`.

**Architecture:** A pure mapper turns FromRadio messages into node patches and position rows (Node-testable). `db.ts` stores them in SQLite tables that mirror Supabase, each row carrying its upload state. A pure uploader (`runUpload`) drains pending rows through two small interfaces, a store and a remote, so the queue rules are tested in Node with fakes. `SyncContext` wires the device link, the database, `expo-network` and supabase-js together and feeds a Sync section on the Settings screen.

**Tech Stack:** `expo-sqlite` (already installed), `@supabase/supabase-js`, `expo-network`, `@meshtastic/protobufs`.

**Spec:** `docs/superpowers/specs/2026-11-25-phase4-supabase-sync-design.md`

## Global Constraints

- Yarn only (`yarn add`, or `yarn expo install` for Expo version matching). Never npm, npx or pnpm. Node 22 through fnm. Real phone and real Heltecs, no emulator, no mock device.
- Commit once at the end of the phase on `main`, only when the user asks. No per-task commits.
- Pure modules under test import npm packages and `import type` only. Tests: `node --test "tests/*.test.ts"`. Typecheck: `yarn typecheck`.
- `DATABASE_SQL.md` is binding: nodes only through `upsert_node()`; never send `id`; always send `received_at`; every row in a batch has the same keys; `upsert(rows, { onConflict: 'node_id,packet_id,recorded_at', ignoreDuplicates: true })`; never delete or update positions in Supabase. No database change in this phase.
- Pass `p_last_heard_at` only when the node was really heard at that time.
- Supabase URL and key only from `process.env.EXPO_PUBLIC_SUPABASE_URL` and `process.env.EXPO_PUBLIC_SUPABASE_KEY`. Never in code or chat.
- All stored times are `new Date(ms).toISOString()` (UTC, fixed format, so text comparison orders them).
- Node ID format `!` + 8 lowercase hex digits of the unsigned node number.

## Review Focus

1. The same position packet heard twice (mesh rebroadcast, or a second phone): it must give the same dedupe key and be stored and uploaded once. Pinned in Task 1 (same row for a different phone time when GPS time is set).
2. The network drops in the middle of an upload: nothing is parked, rows stay pending, and the run reports a temporary failure so it backs off. Pinned in Task 2.
3. Supabase permanently rejects a node: the run still finishes, and its positions are parked rather than retried forever. Pinned in Task 2.
4. The phone has no own node ID yet (never paired, not connected): no upload happens, and nothing errors. Pinned in Task 2.
5. A node changes while its `upsert_node` call is in flight: it must stay pending. Pinned in Task 2 (`markNodeDone` gets the `changed` value read before the call) and Task 3 (the SQL only marks done when `changed` still matches).

---

### Task 1: Pure row mapper

**Files:**
- Create: `src/lib/sync/rows.ts`
- Test: `tests/rows.test.ts`

**Interfaces:**
- Consumes: `Mesh.FromRadio`, `Mesh.HardwareModel`, `Portnums`, `Telemetry` from `@meshtastic/protobufs`; `import type { DeviceInfo }` from `src/lib/mesh/deviceInfo.ts`; `import type { SavedPairing }` from `src/lib/pairingStore.ts`.
- Produces:
  ```ts
  export type NodePatch = {
    nodeId: string; nodeNum: number;
    longName?: string; shortName?: string; role?: "hiker" | "base";
    hwModel?: string; batteryLevel?: number; lastHeardAt?: string;
  };
  export type PositionRow = {
    node_id: string; packet_id: number; latitude: number; longitude: number;
    altitude_m: number | null; ground_speed: number | null; satellites: number | null;
    recorded_at: string; received_at: string;
    hop_count: number | null; snr: number | null; rssi: number | null;
  };
  export type CacheWrite = { node?: NodePatch; position?: PositionRow };
  export function rowsFromRadio(msg: Mesh.FromRadio, nowMs: number): CacheWrite;
  export function ownNodePatch(info: DeviceInfo, pairing: SavedPairing | null): NodePatch | null;
  export function toUpsertNodeParams(n: NodePatch): Record<string, string | number>;
  ```

- [ ] **Step 1: Write the failing tests** in `tests/rows.test.ts` (build packets with `create(Mesh.FromRadioSchema, …)` the way `tests/nodes.test.ts` does; `NOW_MS = 1_800_000_000_000`):
  - `position packet gives node and row`: `from = 0xa1b2c3d4`, `id = 77`, `rxTime = 1_799_999_990`, `rxSnr = 6.5`, `rxRssi = -90`, `hopStart = 3`, `hopLimit = 1`, position `latitudeI = 30000000`, `longitudeI = 1017000000`, `altitude = 40`, `groundSpeed = 2`, `satsInView = 9`, `time = 1_799_999_980`. Assert `position` deep-equals `{ node_id: "!a1b2c3d4", packet_id: 77, latitude: 3, longitude: 101.7, altitude_m: 40, ground_speed: 2, satellites: 9, recorded_at: iso(1_799_999_980), received_at: iso(1_799_999_990), hop_count: 2, snr: 6.5, rssi: -90 }` with `iso = (s) => new Date(s * 1000).toISOString()`, and `node` deep-equals `{ nodeId: "!a1b2c3d4", nodeNum: 0xa1b2c3d4, lastHeardAt: <received_at> }`.
  - `same packet at a later phone time gives the same row`: the packet above with `nowMs` 60 s later → identical `position`.
  - `no GPS time falls back to rxTime, then phone time`: `time = 0` → `recorded_at === received_at` (rxTime). `time = 0` and `rxTime = 0` → both equal `new Date(NOW_MS).toISOString()`.
  - `no fix or packet id 0 gives no position`: lat and lon 0 → `position` undefined, `node.lastHeardAt` still set. `id = 0` with a fix → `position` undefined.
  - `missing optional fields become null`: `hopStart = 0`, `rxSnr = 0`, `rxRssi = 0`, no `altitude`/`groundSpeed`, `satsInView = 0` → `hop_count`, `snr`, `rssi`, `altitude_m`, `ground_speed` are `null`; `satellites` is `0`.
  - `config dump node_info gives a node and never a position`: `nodeInfo` with `num`, `user { longName: "Ali", shortName: "ALI", hwModel: HELTEC_V4 }`, a position with a fix, `lastHeard = 1_799_999_000`, `deviceMetrics.batteryLevel = 80` → `position` undefined; `node` has `longName "Ali"`, `shortName "ALI"`, `hwModel "HELTEC_V4"`, `batteryLevel 80`, `lastHeardAt` from 1_799_999_000. `lastHeard = 0` → no `lastHeardAt` key.
  - `NODEINFO_APP and TELEMETRY_APP give node patches`: names and `hwModel` name; battery from device metrics; both with `lastHeardAt` from rxTime.
  - `other messages give nothing`: a `TEXT_MESSAGE_APP` packet and a `myInfo` message → `{}`. A payload that fails to decode → `{}` (no throw).
  - `ownNodePatch`: `info { nodeNum: 5, nodeId: "!00000005", longName: "Base", shortName: "BS", hwModel: "HELTEC_V4", batteryLevel: 90 }`, pairing role `base` → `{ nodeId, nodeNum, longName, shortName, hwModel, batteryLevel, role: "base" }` with no `lastHeardAt`. No pairing → no `role` key. No `nodeNum` or `nodeId` → `null`.
  - `toUpsertNodeParams`: full patch → `{ p_node_id, p_node_num, p_long_name, p_short_name, p_role, p_hw_model, p_battery_level, p_last_heard_at }`. Patch with only `nodeId` and `nodeNum` → exactly `{ p_node_id, p_node_num }` (no `p_last_heard_at` key, no undefined values).

- [ ] **Step 2: Run the tests and see them fail**
  Run: `node --test "tests/rows.test.ts"`
  Expected: FAIL, cannot find module `../src/lib/sync/rows.ts`.

- [ ] **Step 3: Implement `src/lib/sync/rows.ts`**
  Rules from the spec: coordinates × 1e-7; `recorded_at` = `position.time` > 0, else `rxTime` > 0, else `nowMs`; `received_at` = `rxTime` > 0, else `nowMs`; `hop_count` = `hopStart - hopLimit` when `hopStart > 0`; `snr`/`rssi` 0 → null; `hwModel` via `Mesh.HardwareModel[enum]`. Only `packet` messages with a `decoded` payload are read; decode failures return `{}`. Optional keys are left out, never set to `undefined`. `role` appears only in `ownNodePatch`.

- [ ] **Step 4: Run the tests and see them pass**
  Run: `node --test "tests/rows.test.ts"` then `yarn typecheck`
  Expected: all pass, no type errors.

---

### Task 2: Pure uploader and error classifier

**Files:**
- Create: `src/lib/sync/uploader.ts`
- Test: `tests/uploader.test.ts`

**Interfaces:**
- Consumes: `import type { NodePatch, PositionRow }` from `rows.ts` (Task 1).
- Produces:
  ```ts
  export type RemoteError = { code?: string; status?: number; message: string };
  export type RemoteResult = { error: RemoteError | null };
  export type Verdict = "done" | "missingNode" | "park" | "retry";
  export function classify(error: RemoteError | null): Verdict;

  export type LocalNode = NodePatch & { changed: number };
  export type LocalPosition = PositionRow & { id: number };
  export type PositionUpload = PositionRow & { uploaded_by: string };

  export interface SyncStore {
    pendingNodes(): Promise<LocalNode[]>;
    getNode(nodeId: string): Promise<LocalNode | null>;
    markNodeDone(nodeId: string, changed: number): Promise<void>;
    pendingPositions(limit: number): Promise<LocalPosition[]>;
    markPositionsDone(ids: number[]): Promise<void>;
    parkPosition(id: number, error: string): Promise<void>;
  }
  export interface Remote {
    upsertNode(n: NodePatch): Promise<RemoteResult>;
    insertPositions(rows: PositionUpload[]): Promise<RemoteResult>;
  }
  export type RunResult = { ok: boolean; uploaded: number; parked: number; error?: string };
  export const BATCH_SIZE = 100;
  export function runUpload(
    store: SyncStore, remote: Remote, ownNodeId: string | undefined, log?: (m: string) => void,
  ): Promise<RunResult>;
  ```

- [ ] **Step 1: Write the failing tests** in `tests/uploader.test.ts`, with an in-memory fake `SyncStore` (arrays; `markNodeDone` only clears pending when `changed` matches) and a scripted fake `Remote` that records every call:
  - `classify`: `null` → done; `23505` → done; `23503` → missingNode; `23514`, `22P02`, `22001`, `42501` → park; `PGRST204` with status 400 → park; `{ code: "", status: 0 }` → retry; `{ status: 503 }` → retry; `{ message: "TypeError: Network request failed" }` (no code, no status) → retry.
  - `no own node id uploads nothing`: `ownNodeId` undefined → `{ ok: true, uploaded: 0, parked: 0 }`, and the remote got no calls.
  - `nodes go first, then positions with uploaded_by`: 2 pending nodes, 3 pending positions → call order is 2× `upsertNode` then 1× `insertPositions`; every uploaded row has `uploaded_by === ownNodeId`, no `id` key, and the same sorted key list; result `{ ok: true, uploaded: 3, parked: 0 }`; store has nothing pending.
  - `batches of 100`: 250 pending positions → 3 `insertPositions` calls of 100, 100, 50.
  - `markNodeDone gets the changed value read before the call`: node with `changed: 4` → `markNodeDone("!…", 4)`.
  - `network failure mid-run parks nothing`: `insertPositions` returns `{ code: "", status: 0 }` → `ok: false`, `parked: 0`, no single-row retries, all 3 positions still pending.
  - `node 5xx stops the run before positions`: `upsertNode` returns `{ status: 503 }` → `ok: false`, `insertPositions` never called.
  - `failed batch retries rows one by one`: batch of 3 fails with `23514`; single-row results: row 1 ok, row 2 `23505`, row 3 `23514` → rows 1 and 2 done, row 3 parked with the error message, result `uploaded: 2, parked: 1, ok: true`.
  - `23503 re-upserts the row's nodes and retries once`: single row fails `23503`, store holds its node and the own node → `upsertNode` called for `node_id` and `uploaded_by`, row retried once; retry ok → done. Retry fails again with `23503` → parked.
  - `permanently rejected node: positions park, run finishes`: `upsertNode` for `!bad` returns `23514` every time; its position's insert returns `23503` → the node stays pending, the position is parked, result `ok: true`, `parked: 1`.
  - `a temporary error during row-by-row stops the run`: batch fails `23514`, then a single row returns `{ status: 0 }` → `ok: false`, that row and the rest stay pending.

- [ ] **Step 2: Run the tests and see them fail**
  Run: `node --test "tests/uploader.test.ts"`
  Expected: FAIL, cannot find module.

- [ ] **Step 3: Implement `classify` and `runUpload` in `src/lib/sync/uploader.ts`**
  `classify`: code `23505` done; `23503` missingNode; `23514`, any `22…`, `42501` park; status ≥ 500, or no code (missing or empty) → retry; anything else → park. `runUpload`: if no `ownNodeId`, return at once. Step 1 nodes: `retry` stops the run (`ok: false`); other errors are logged and the node stays pending. Step 2: loop `pendingPositions(BATCH_SIZE)` until empty or stopped; build `PositionUpload` rows with a fixed key order and `uploaded_by`; on batch error `retry` → stop; otherwise row by row per the table, where `missingNode` does `getNode` + `upsertNode` for `node_id` and `uploaded_by`, then one retry, then park. Track ids already tried in this run so a row left pending is not fetched again in the same run.

- [ ] **Step 4: Run the tests and see them pass**
  Run: `node --test "tests/*.test.ts"` then `yarn typecheck`
  Expected: all tests (old and new) pass, no type errors.

---

### Task 3: SQLite cache and queue store

**Files:**
- Create: `src/lib/sync/db.ts`

**Interfaces:**
- Consumes: `expo-sqlite` (`openDatabaseAsync`); types from Tasks 1 and 2.
- Produces:
  ```ts
  export type SyncCounts = { pending: number; done: number; parked: number };
  export interface SyncDb extends SyncStore {
    writeNode(p: NodePatch): Promise<boolean>;      // true if the stored node changed
    writeCache(w: CacheWrite): Promise<boolean>;    // true if anything new was stored
    positionCounts(): Promise<SyncCounts>;
  }
  export function openSyncDb(): Promise<SyncDb>;
  ```

- [ ] **Step 1: Write migration 1** (run when `PRAGMA user_version` is 0, then set it to 1; file `trackme.db`, `PRAGMA journal_mode = WAL`):
  ```sql
  CREATE TABLE nodes (
    node_id TEXT PRIMARY KEY, node_num INTEGER NOT NULL,
    long_name TEXT, short_name TEXT, role TEXT, hw_model TEXT,
    battery_level INTEGER, last_heard_at TEXT,
    sync TEXT NOT NULL DEFAULT 'pending', changed INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE positions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    node_id TEXT NOT NULL, packet_id INTEGER NOT NULL,
    latitude REAL NOT NULL, longitude REAL NOT NULL,
    altitude_m REAL, ground_speed REAL, satellites INTEGER,
    recorded_at TEXT NOT NULL, received_at TEXT NOT NULL,
    hop_count INTEGER, snr REAL, rssi INTEGER,
    sync TEXT NOT NULL DEFAULT 'pending', error TEXT,
    UNIQUE (node_id, packet_id, recorded_at)
  );
  CREATE INDEX positions_sync ON positions (sync, id);
  CREATE INDEX nodes_sync ON nodes (sync);
  ```

- [ ] **Step 2: Implement `writeNode`** as one `INSERT … ON CONFLICT(node_id) DO UPDATE` that merges like `upsert_node`: each field `coalesce(excluded.x, x)`; `node_num = excluded.node_num`; `last_heard_at` keeps the later of the two and ignores null; `sync = 'pending'`, `changed = changed + 1`; with a `WHERE` that is true only when at least one merged value differs (`IS NOT`), so an unchanged repeat does nothing. Return `changes > 0`.

- [ ] **Step 3: Implement `writeCache`** in one `withTransactionAsync`: `writeNode(w.node)` if present, then `INSERT OR IGNORE` the position if present. Return true if either changed a row.

- [ ] **Step 4: Implement the `SyncStore` methods**: `pendingNodes` (`sync = 'pending'`); `getNode`; `markNodeDone` (`UPDATE … SET sync='done' WHERE node_id=? AND changed=?`); `pendingPositions(limit)` (`sync='pending' ORDER BY id LIMIT ?`); `markPositionsDone`; `parkPosition` (`sync='parked', error=?`); `positionCounts` (one `GROUP BY sync`). Map snake_case columns back to `NodePatch` fields, leaving null columns out.

- [ ] **Step 5: Verify**
  Run: `yarn typecheck`
  Expected: no type errors. (On-phone behaviour is checked in Task 5.)

---

### Task 4: Supabase client, SyncContext and the Settings Sync section

**Files:**
- Create: `src/lib/sync/supabase.ts`, `src/context/SyncContext.tsx`
- Modify: `src/app/_layout.tsx` (wrap with `SyncProvider` inside `DeviceProvider`), `src/app/settings.tsx` (replace the placeholder), `package.json` / `yarn.lock`

**Interfaces:**
- Consumes: `useDevice()` (`subscribe`, `info`, `pairing`); `rowsFromRadio`, `ownNodePatch`, `toUpsertNodeParams` (Task 1); `runUpload`, `Remote` (Task 2); `openSyncDb` (Task 3); `backoffDelayMs` from `src/lib/backoff.ts`.
- Produces:
  ```ts
  // supabase.ts
  export function createRemote(): Remote | null;   // null when either .env value is missing
  // SyncContext.tsx
  export type SyncState = {
    enabled: boolean; online: boolean; counts: SyncCounts;
    lastUploadAt?: string; lastError?: string; uploading: boolean;
    uploadNow(): void;
  };
  export function SyncProvider(props: { children: ReactNode }): JSX.Element;
  export function useSync(): SyncState;
  ```

- [ ] **Step 1: Install packages**
  Run: `yarn expo install @supabase/supabase-js expo-network`
  Expected: both added to `package.json` through yarn, `yarn.lock` updated, no npm lockfile created.

- [ ] **Step 2: Implement `createRemote()`** with `createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })`. `upsertNode` → `rpc('upsert_node', toUpsertNodeParams(n))`; `insertPositions` → `from('positions').upsert(rows, { onConflict: 'node_id,packet_id,recorded_at', ignoreDuplicates: true })`. Return `{ error: error ? { code: error.code, status, message: error.message } : null }`, and turn a thrown exception into `{ error: { message } }` (classified as retry).

- [ ] **Step 3: Implement `SyncProvider`**: open the database once; subscribe to FromRadio and call `writeCache(rowsFromRadio(msg, Date.now()))`, scheduling a run 3 s after the last change (debounce); write `ownNodePatch(info, pairing)` whenever `info.nodeId`, `info.longName`, `info.shortName`, `info.batteryLevel` or `pairing?.role` changes; track `online` from `Network.getNetworkStateAsync()` and `Network.addNetworkStateListener` (`isInternetReachable ?? isConnected`); run on going online, every 30 s while online, and on `uploadNow`. Only one run at a time. `ownNodeId` = `pairing?.nodeId ?? info.nodeId`. After `ok: false`, retry after `backoffDelayMs(attempt++)`; reset `attempt` and set `lastUploadAt` after `ok: true`. Refresh `counts` after each write batch and each run. When `createRemote()` is null, `enabled = false` and nothing is scheduled (the cache is still written).

- [ ] **Step 4: Add `SyncProvider` to `_layout.tsx`** inside `DeviceProvider`, wrapping `NodesProvider`.

- [ ] **Step 5: Replace the Settings placeholder** with a Sync section in the app's existing NativeWind style:
  ```
  Sync
    Online · last upload 14:32          (or "Offline" / "Uploading…")
    Positions: 3 pending · 812 uploaded · 0 parked
    Last error: <text>                  (only if set)
    [ Upload now ]                      (disabled while offline or uploading)
  ```
  When `enabled` is false, show only `Sync is off: Supabase settings missing`.

- [ ] **Step 6: Verify**
  Run: `yarn typecheck` and `node --test "tests/*.test.ts"`
  Expected: no type errors, all tests pass.

---

### Task 5: Build, test on the phone, update the docs

**Files:**
- Modify: `PROJECT_BRIEF.md` (section 6 phase status, section 7 open items)

- [ ] **Step 1: Build and install**
  Run: `node -v` (expect v22), then `yarn android` with the phone on USB.
  Expected: the app opens and the Settings screen shows the Sync section. If supabase-js fails at start with a URL or `structuredClone` error, add `react-native-url-polyfill` (`yarn add`), import `react-native-url-polyfill/auto` first in `supabase.ts`, and rebuild.

- [ ] **Step 2: Offline collection**
  With the phone paired to its Heltec and in airplane mode (Bluetooth back on), drive the second Heltec from the PC (Meshtastic web client over USB) to send positions for a few minutes.
  Expected: the Settings "pending" count rises and the status says Offline.

- [ ] **Step 3: Upload**
  Turn internet back on.
  Expected: within about 30 s, pending drops to 0 and uploaded rises. In the Supabase table editor, `positions` has the rows with `uploaded_by` set to the phone's node, and `nodes` has both devices (the phone's node with its role).

- [ ] **Step 4: No duplicates**
  Press "Upload now", then reconnect the device from the Pairing screen and upload again.
  Expected: the row count in Supabase `positions` doesn't change, and parked stays 0.

- [ ] **Step 5: Check own positions**
  See whether the phone's own Heltec positions appear in `positions`. If not, add an open item to section 7 of the brief: "The Heltec doesn't pass its own position packets to the phone, so own positions don't upload yet."

- [ ] **Step 6: Update the brief**
  Section 6 phase status: "4, Supabase sync | Done (date): …" listing what was verified. Leave the commit to the user's call.
