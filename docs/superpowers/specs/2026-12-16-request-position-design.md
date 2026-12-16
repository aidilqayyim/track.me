# Request position: design

Approved by the user on 2026-12-16. An agreed addition to the Phase 3 map, to be built after the Phase 4 test and commit.

## Intent

The base checks on a hiker on demand, instead of waiting for the hiker's next scheduled position broadcast. This matters most when a hiker has gone quiet.

## Goals

- A "Request position" button per node on the Nodes tab, on the base phone.
- Tapping it opens the Map centred on that node and shows that a request is in progress.
- The result is clear at a glance: green for success, red for failure.

## Non-goals

- No change on the hiker phone. The hiker's Heltec answers the request by itself.
- No database change and no upload of the request itself. Positions that arrive are handled as usual.
- No automatic or repeated requests.

## Approaches

1. **Meshtastic position request (chosen).** Send a `POSITION_APP` packet to the node, carrying our own position, with `want_response` set. The node's firmware replies with its position. This is what the official Meshtastic apps do.
2. A node-info or traceroute request. Rejected: neither returns a position.

The only sensible option was approach 1.

## Design

- **Who sees the button:** only a phone paired with role `base`. Not shown on the base's own node. Shown for silent nodes too.
- **Sending:** through the existing Bluetooth link, as a mesh packet to the node's number on channel 0.
- **Map while waiting:** switch to the Map tab and centre on the node's last known position. A spinner and "Requesting…" show above its dot. If the node has no known position, the indicator shows at the top of the map.
- **Success:** any position from that node received within **60 seconds** of sending, whether it's the reply or a regular broadcast. The dot moves live, the map re-centres on the new position, and a green tick with "Location updated!" (all green) shows above the dot for 5 seconds.
- **Failure:** no position within 60 seconds, or the request can't be sent (Heltec not connected). A red cross with "Error" (all red) shows for 5 seconds.
- **Cooldown:** turned off for now (user, 2026-12-16). Instead, all Request position buttons are disabled and show "Requesting…" while a request is waiting for its answer, and come back once it shows success or Error. The 3-minute cooldown helpers stay in `positionRequest.ts` to switch back on later.
- **Terminal log (user, 2026-12-16):** every live position is logged to the Metro terminal as one line: device ID, coordinates, and the time received in 12-hour form, for example `!a35af074  2.99222, 101.71768  3:47 pm`.

## Constraints

- As far as known, Meshtastic firmware 2.x replies to position requests at most once every 3 minutes, which is why the cooldown is 3 minutes. Check this on the Heltecs. If the real limit is shorter, the cooldown can shrink.
- Testing: the base phone stays on the laptop. The hiker side needs only the f074 Heltec on a power bank, taken outside, with no phone.

## Left to the builder

The icons and exact layout of the indicator (kept in the app's existing NativeWind style), how the request state is shared between the Nodes and Map tabs, and the packet ID.
