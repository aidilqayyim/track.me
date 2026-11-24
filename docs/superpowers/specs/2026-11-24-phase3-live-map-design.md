# Phase 3: Live map (design)

Approved by the user on 2026-11-24. The brief (`PROJECT_BRIEF.md`, Phase 3) is the source of truth. This file holds the detail.

## Intent

Every phone sees its own node and every node its Heltec hears, live, on a map and in a list. The map works offline from a PMTiles extract of the area, downloaded once from Supabase Storage. Done when nodes update in real time.

## Goals

- Node list fed by the Bluetooth link: the device's NodeDB in the config dump (`node_info`), then live `POSITION_APP`, `NODEINFO_APP` and `TELEMETRY_APP` packets.
- Map screen: own node blue, online nodes green, silent nodes grey. Tapping a dot shows name, **coordinates** (user addition), last heard and battery. A button re-centres on your own node.
- Nodes screen: sorted by last heard, with name, status, battery, last heard and hops.
- Online tiles first (OpenFreeMap), then the offline UPM extract.

## Non-goals

SQLite cache and Supabase upload (Phase 4), alerts (Phase 5), trail replay (Phase 4 data), the trail area extract (later, same pipeline).

## Approaches considered (offline map)

1. **PMTiles in Supabase Storage, shown with `pmtiles://`. Picked by the user.** Starts with a throwaway phone test, because the map library's docs don't confirm `pmtiles://`.
2. MapLibre OfflineManager packs from OpenFreeMap. Least code, but it bulk-downloads from a public server, against the brief.
3. PMTiles in Supabase, read by an in-app tile reader. The fallback if option 1's test fails.

## Decisions

| Topic | Decision |
|---|---|
| Libraries | `@maplibre/maplibre-react-native` 11.5 (`Map`, `Camera`, `GeoJSONSource`, `Layer`), `expo-file-system` |
| Node record | `nodeNum`, `nodeId`, `longName`, `shortName`, `lat`, `lon` (from `latitudeI`/`longitudeI` × 1e-7), `altitude`, `lastHeard` (epoch seconds), `batteryLevel`, `hopsAway`. Kept in memory only, rebuilt from the NodeDB on each connect. |
| Last heard | `node_info.last_heard`. For live packets, the packet `rx_time`, or the phone's time if that is 0. |
| Position | Ignore a position with no fix (`latitudeI` and `longitudeI` both 0). |
| Status | Online if `now - lastHeard <= thresholdMinutes × 60` (saved threshold, default 10). Otherwise silent. Own node is always "you". |
| Online style | `https://tiles.openfreemap.org/styles/liberty` |
| Offline area | UPM Serdang, bbox `101.685,2.975,101.745,3.025`, maxzoom 15, from the Protomaps daily build via the `pmtiles` CLI on the PC (kept outside the repo) |
| Offline style | Protomaps basemap style (light) with local `glyphs` and `sprite` paths. Fonts limited to Latin ranges. |
| Storage | Public bucket `maps`, files under `upm/`: `upm.pmtiles`, `style.json`, `sprites/*`, `fonts/**`, plus a `manifest.json` listing the files and their sizes. SQL added to `DATABASE_SQL.md`. No personal data or keys. |
| Download | Pairing screen, "Offline map: Download UPM": reads the manifest, shows the total size and progress, saves to `documentDirectory/maps/upm/`, and rewrites the style's paths to `file://`. The map uses the offline style when it is present. |

## Left to the builder

The exact colours, the callout layout, the file layout under `src/`, and how the node store reaches the screens (a context next to `DeviceContext`).
