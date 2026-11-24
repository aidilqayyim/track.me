# Phase 3 Live Map Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Live map and Nodes screen fed by the Heltec over Bluetooth, on online tiles first and then an offline UPM PMTiles map from Supabase Storage.

**Architecture:** A pure reducer folds FromRadio messages into a node table (Node-testable). `DeviceContext` exposes a FromRadio subscription, and a `NodesContext` keeps the table and a 30 s clock for status. The Map and Nodes screens read it. Offline files are made on the PC, uploaded by the user, then downloaded by the app and used through a rewritten local style.

**Tech Stack:** `@maplibre/maplibre-react-native` 11.5, `expo-file-system`, `@meshtastic/protobufs`, `pmtiles` CLI (PC only).

**Spec:** `docs/superpowers/specs/2026-11-24-phase3-live-map-design.md`

## Global Constraints

- Yarn only. Node 22. Real phone and Heltecs. Commit once at the end of the phase on `main`, only when asked.
- Pure modules under test import npm packages only. Tests: `node --test "tests/*.test.ts"`.
- Coordinates = `latitudeI`/`longitudeI` × 1e-7. Shown as `lat, lon` with 5 decimals.
- Status: `you` for own node. `online` if `now - lastHeard <= threshold×60`. Otherwise `silent`. Threshold = saved pairing threshold or 10.
- Online style `https://tiles.openfreemap.org/styles/liberty`. UPM bbox `101.685,2.975,101.745,3.025`, maxzoom 15.
- Bucket `maps` (public), prefix `upm/`. No keys or personal data in Storage.

## Review Focus

1. A node with no GPS fix (lat/lon 0): it's listed but has no dot, and `0, 0` is never drawn. Pinned in Task 1.
2. A position packet from a node not yet in the NodeDB: a node is created with its ID. Pinned in Task 1.
3. Reconnecting: the table is rebuilt from the dump, with no duplicates and no stale node from another device. Task 2 (clear on connect).
4. No internet and no offline map: the map shows the dots on a blank background with a note, and doesn't crash. Task 3.
5. A download interrupted halfway: no half map is used, because the style is written last. Task 6.

---

### Task 0: Throwaway PMTiles test (spike)

- [ ] Temporary route `src/app/pmtiles-test.tsx`: a `Map` with an inline style whose vector source url is `pmtiles://https://demo-bucket.protomaps.com/v4.pmtiles`, with background, earth, water and roads layers (no labels), centred on UPM at zoom 13.
- [ ] User rebuilds (new native module) and opens the tab. If land and water show, `pmtiles://` works. Delete the route afterwards.

### Task 1: Node table reducer

**Files:** Create `src/lib/mesh/nodes.ts`. Test `tests/nodes.test.ts`.

**Produces:**
- `type MeshNode = { nodeNum: number; nodeId: string; longName?: string; shortName?: string; lat?: number; lon?: number; altitude?: number; lastHeard?: number; batteryLevel?: number; hopsAway?: number }`
- `type NodeTable = Record<number, MeshNode>`
- `applyNodeUpdate(table: NodeTable, msg: Mesh.FromRadio, nowSec: number): NodeTable`. It handles `nodeInfo` (user, position, deviceMetrics.batteryLevel, lastHeard, hopsAway) and `packet` decoded `POSITION_APP` / `NODEINFO_APP` / `TELEMETRY_APP` (deviceMetrics). For packets, `lastHeard = rxTime || nowSec`. A position of 0,0 sets no coordinates. It returns the same object when nothing changed.
- `nodeStatus(node: MeshNode, myNodeNum: number | undefined, nowSec: number, thresholdMinutes: number): "you" | "online" | "silent"`
- `formatCoords(lat: number, lon: number): string` (5 decimals, `"3.00261, 101.70772"`)
- `formatAgo(lastHeard: number | undefined, nowSec: number): string`: `"just now"` under 60 s, `"N min ago"`, `"N h ago"`, or `"never"`

- [ ] Write tests: nodeInfo with position gives lat/lon/lastHeard/battery. A POSITION_APP packet from an unknown node creates it with `nodeId "!xxxxxxxx"` and `lastHeard = rxTime`. rxTime 0 uses nowSec. A 0,0 position sets no lat/lon. A TELEMETRY packet updates battery. An unrelated port returns the same table (`===`). Status boundaries are exactly threshold×60 → online and +1 → silent, and own node → you. formatCoords and formatAgo cases.
- [ ] Watch them fail, implement, watch them pass, typecheck.

### Task 2: FromRadio subscription and NodesContext

**Files:** Modify `src/context/DeviceContext.tsx` (add `subscribe(fn: (msg: Mesh.FromRadio) => void): () => void`; notify on every FromRadio and emit nothing else). Create `src/context/NodesContext.tsx`. Wrap it in `_layout.tsx` inside `DeviceProvider`.

**Produces:** `useNodes(): { nodes: MeshNode[]; nowSec: number; thresholdMinutes: number; myNodeNum?: number }`. The table is cleared when the device status goes to `connecting`. `nowSec` ticks every 30 s. Nodes are sorted by `lastHeard` descending.

- [ ] Implement, then typecheck and run the tests.

### Task 3: Map screen (online)

**Files:** Modify `src/app/index.tsx`. Create `src/components/NodeCallout.tsx`.

- [ ] A `Map` with `mapStyle` = offline style path if present (Task 6), else the online style. A `GeoJSONSource` of nodes with coordinates (properties: nodeNum, status), a circle `Layer` coloured by status (you `#2563eb`, online `#16a34a`, silent `#9ca3af`, radius 8, white stroke 2) and a symbol layer for the short name only when the style has glyphs (online yes). Source `onPress` selects the node.
- [ ] Callout card at the bottom: name, `formatCoords`, last heard (`formatAgo`), battery (`formatBattery`), status. Close button.
- [ ] A "Centre on me" button calls `cameraRef.easeTo` to the own node, or shows "Your device has no GPS fix yet". Initial view: UPM centre `[101.715, 3.0]`, zoom 13.
- [ ] Typecheck. On the phone: the dots show, and tapping one shows coordinates.

### Task 4: Nodes screen

**Files:** Modify `src/app/nodes.tsx`.

- [ ] FlatList rows: name (`longName` or `nodeId`), status pill, battery, `formatAgo`, hops (`hopsAway` or "direct" for 0). Empty state: "No nodes heard yet". Hide IDs starting with `deleted_` (brief rule).
- [ ] Typecheck.

### Task 5: Offline UPM files (PC) and Storage bucket

- [ ] Fetch the `pmtiles` CLI into `C:\Users\aidilqayyim\tools\pmtiles` (with the user's OK). Run `pmtiles extract https://build.protomaps.com/<latest>.pmtiles upm.pmtiles --bbox=101.685,2.975,101.745,3.025 --maxzoom=15` into `C:\Users\aidilqayyim\tools\maps\upm\`.
- [ ] Make `style.json` from the Protomaps light basemap with `glyphs: "fonts/{fontstack}/{range}.pbf"`, `sprite: "sprites/light"`, and source `pmtiles://upm.pmtiles` (relative, rewritten by the app). Download the Latin font ranges (`0-255`, `256-511`) for the fonts the style uses, and the light sprites. Write `manifest.json` `{ version, files: [{ path, bytes }] }`.
- [ ] Add a "Storage" section to `DATABASE_SQL.md` (create the public bucket `maps`, public read only) and give the user the dashboard upload steps for `upm/`.

### Task 6: Download and use the offline map

**Files:** Create `src/lib/offlineMap.ts`. Modify `src/app/pairing.tsx` (Offline map section) and `src/app/index.tsx`.

**Produces:**
- `offlineStylePath(area: "upm"): Promise<string | null>`
- `downloadArea(area: "upm", onProgress: (doneBytes: number, totalBytes: number) => void): Promise<void>`: fetch `manifest.json` from `${EXPO_PUBLIC_SUPABASE_URL}/storage/v1/object/public/maps/upm/`, download every file into `documentDirectory/maps/upm/`, then write the local `style.json` last with absolute `file://` URLs for pmtiles, glyphs and sprite.
- `deleteArea(area: "upm"): Promise<void>`
- Pure helper (tested) `rewriteStyleUrls(style: object, baseFileUrl: string): object` in `src/lib/mapStyle.ts`, with `tests/mapStyle.test.ts`.

- [ ] Test `rewriteStyleUrls` first (pmtiles, glyphs and sprite become `file://…/upm/...`, other fields untouched), watch it fail, implement.
- [ ] Pairing screen section: the size from the manifest, Download with progress, Delete. The map switches to the offline style when it's present.
- [ ] On the phone, in airplane mode: the UPM map shows with dots.
- [ ] Update the brief (Phase 3 done) and ask about the commit.
