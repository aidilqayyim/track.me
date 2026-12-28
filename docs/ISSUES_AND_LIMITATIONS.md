# Track.Me: issues and limitations log

Every problem met while building Track.Me, how it was found, what caused it and how it was handled, plus the known limitations of the system. It is a record for the FYP report.

Last updated: 2026-12-28.

**Sources.** `PROJECT_BRIEF.md`, `DATABASE_SQL.md`, the phase designs and plans in `docs/superpowers/`, the git history, and working notes from earlier sessions. Earlier sessions only left their conclusions in these files, so entries before 2026-12-12 give the cause and fix as recorded there, with less detail on how they were found.

**Status values.** Fixed: solved and checked. Fixed, to confirm: solved in code, still to be checked on the phones. Worked around: avoided, not solved. Open: not solved yet. Limitation: accepted as part of the design.

## Summary

| # | Area | Issue | Status |
|---|---|---|---|
| 1 | Environment | Wrong Node.js version in shells without fnm | Worked around |
| 2 | Environment | Android build failed on long file paths (ninja 1.10) | Worked around |
| 3 | Environment | Expo docs say `npx`, project uses Yarn only | Worked around |
| 4 | Environment | Phone couldn't reach the Metro server over Wi-Fi | Worked around |
| 5 | Environment | `yarn android` errored on the phone, and the app had to be opened by hand | Worked around |
| 6 | Environment | Two phones on one PC: `adb reverse` and opening the app | Worked around |
| 7 | Database | `upsert_node` made silent hikers look "just heard" | Fixed |
| 8 | Database | Alerts failed in the offline queue | Fixed |
| 9 | Database | Message status lost on duplicate uploads | Fixed |
| 10 | Database | Test script showed no result | Fixed |
| 11 | Database | Purge steps deleted other hikers' data | Fixed |
| 12 | Database | One bad row blocked a whole upload batch | Fixed |
| 13 | Database | Smaller review findings | Fixed |
| 14 | Bluetooth | Battery stays "Reading…" on the Pairing screen | Open |
| 15 | Bluetooth | Wrong FromNum UUID: no live updates after connecting | Fixed |
| 16 | Bluetooth | A Heltec talks to one app at a time | Limitation |
| 17 | Mesh | Positions rounded by about 3 km on the default channel | Fixed |
| 18 | Mesh | TrackMe channel had position sharing "Off" | Worked around, cause open |
| 19 | Mesh | Stale positions from the device's saved node list | Limitation |
| 20 | Mesh | GPS fix lost after each Heltec reboot | Limitation |
| 21 | Mesh | Default 15-minute position interval vs 10-minute alert | Open (Phase 5) |
| 22 | Map | `pmtiles://` support not documented by MapLibre | Fixed (tested) |
| 23 | Map | "Failed to load glyph range" in the offline map | Fixed |
| 24 | Map | No internet and no offline map: error on screen | Limitation |
| 25 | Process | Template folder deleted by mistake | Fixed (restored) |
| 26 | Process | Extras added beyond the brief in Phase 1 | Fixed |
| 27 | Process | Replies sent as shell commands errored | Worked around |
| 37 | Environment | App crashed with "Can't find ViewManager … ExpoBlur" after the restyle | Fixed (native rebuild) |
| 38 | Offline map | Map tiles refused with "Trust anchor for certification path not found" | Worked around |
| 39 | Interface | Tab bar glass showed no blur | Fixed (to check on the phone) |
| 40 | Offline map | Offline map changed to a MapLibre offline pack of the Liberty style | Built (to check on the phone) |
| 41 | Background | App paused in the background: timers stopped and Android could close it | Fixed (phone-tested 2026-12-17) |
| 42 | Map | Own Heltec's dot missing after it was switched off and on | Fixed (phone-tested 2026-12-17) |
| 43 | Alerts | Signal-loss alert design limits (sound, pauses, what counts as silent) | Built (to check on the phone) |
| 46 | Map | Build failed with MapLibre and Mapbox installed together | Fixed (phone-tested 2026-12-28) |
| 28–36, 47 | Design | Known limitations of the system | Limitation |

## Environment and tooling

### 1. Wrong Node.js version in shells without fnm
- **Symptom:** builds or scripts failed in odd ways in some terminals.
- **Cause:** the project uses Node 22 LTS through fnm, but any shell that doesn't load fnm (for example `powershell -NoProfile`) gets the system's Node v25.9.0.
- **Handling:** check `node -v` before building. Run `fnm use 22` if it shows v25. Written into `CLAUDE.md`.
- **Status:** worked around.

### 2. Android build failed on long file paths
- **Symptom:** the first native build failed in the `react-native-safe-area-context` code generation step.
- **Cause:** ninja 1.10, shipped with the Android SDK's CMake 3.22.1, can't handle object paths over 260 characters, even with Windows long paths enabled.
- **Handling:** the SDK's `cmake\3.22.1\bin\ninja.exe` was replaced with ninja 1.12.1, keeping the original as `ninja.exe.bak`. A fresh SDK or CMake install brings the old ninja back, so the swap has to be repeated.
- **Status:** worked around (2026-11-24).

### 3. Expo instructions use `npx`, the project uses Yarn only
- **Cause:** `AGENTS.md` (Expo's guide) says to install packages with `npx expo install`, while the project rule is Yarn classic only.
- **Handling:** use `yarn expo install <package>`. It gives the same SDK-matched versions and installs with Yarn.
- **Status:** worked around.

### 4. Phone couldn't reach Metro over Wi-Fi
- **Symptom:** the development build on the phone couldn't load the app's code from the PC over the network.
- **Cause:** the phone could not reach Metro (the JavaScript server on the PC) over Wi-Fi. The exact network cause wasn't found.
- **Handling:** run over the USB cable instead. `adb reverse tcp:8081 tcp:8081` forwards the phone's port 8081 to the PC, and Metro runs with `--localhost`. It has to be redone after every replug.
- **Status:** worked around.

### 5. Single run command
- **Symptom:** `yarn android` gave an error on the phone (2026-12-12). With `yarn expo start --dev-client --localhost`, the app had to be opened by pressing `a` in the terminal.
- **Handling:** one command does everything: `adb reverse tcp:8081 tcp:8081; yarn expo start --dev-client --localhost --android`. It's recorded in the brief as the only run command. A full native rebuild is still needed once after adding a package with native code.
- **Status:** worked around.

### 6. Two phones on one PC
- **Symptom:** with two phones plugged in, the app only opened on one of them. Plain `adb reverse` fails with "more than one device".
- **Cause:** `adb` needs a device ID (`-s`) when several phones are connected, and `--android` opens the app on one phone only.
- **Handling:** run `adb reverse` for every device in a loop. Open the app on the other phone with a deep link to the development client (`exp+track-me://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081`), or tap the app icon and choose `localhost:8081`. A phone without the app gets the existing debug APK with `adb -s <ID> install -r android/app/build/outputs/apk/debug/app-debug.apk`.
- **Status:** worked around (2026-12-12).

### 37. "Can't find ViewManager … ExpoBlur" after the restyle
- **Symptom (2026-12-16):** the app crashed on start with `Can't find ViewManager 'ViewManagerAdapter_ExpoBlur_ExpoBlurTargetView'`.
- **Cause:** `expo-blur` (and the built-in Inter fonts) are native code. The phone still had the old build, and the usual run command only sends JavaScript.
- **Fix:** one native rebuild: `yarn expo prebuild --platform android --clean`, then `yarn expo run:android`, then `adb -s <ID> install -r android/app/build/outputs/apk/debug/app-debug.apk` on the second phone. Needed again after any package with native code.
- **Status:** fixed.

## Database (code review, 2026-11-15)

Found in a review of `DATABASE_SQL.md` before it was run in Supabase. All were fixed in the SQL, and the test script passed ("ALL TESTS PASSED").

### 7. `upsert_node` made silent hikers look "just heard"
- **Cause:** in Postgres `least(NULL, now())` returns `now()`. So a node update without a time set `last_heard_at` to the current time, and a silent hiker looked like they had just been heard. That would have hidden a real signal loss.
- **Fix:** a missing time now leaves `last_heard_at` unchanged.

### 8. Alerts failed in the offline queue
- **Cause:** a "one open alert per node" rule made queue retries fail, and alerts had no dedupe key.
- **Fix:** new dedupe key `(node_id, raised_at)`. Alerts may be uploaded already resolved. `raised_at` must always be sent. The one-open-alert rule was dropped.

### 9. Message status lost on duplicate uploads
- **Cause:** an upload that skips duplicates never overwrites, so a later status change in the same insert was lost.
- **Fix:** status changes are sent as separate updates (`DATABASE_SQL.md` section 7).

### 10. Test script showed no result
- **Fix:** rewritten as one block that checks each result and ends with "ALL TESTS PASSED".

### 11. Purge steps deleted other hikers' data
- **Fix:** purging now clears references instead of deleting rows that other hikers' data depends on (section 9).

### 12. One bad row blocked a whole upload batch
- **Fix:** upload queue rules (section 7). On a failed batch, the app retries row by row and acts on the error code: duplicate means done, a missing node is upserted and the row retried, bad data is parked and logged, and network errors are retried with backoff.

### 13. Smaller review findings
- **Fixed:** view grants revoked before granting, tables locked from section 1, packet ID collisions after a reboot (positions also dedupe on GPS time), `chat_for` with no time, open alerts on deleted nodes, an index on `alerts(node_id)`, and notes on deleting.

## Bluetooth and the Heltec V4

### 14. Battery stays "Reading…"
- **Symptom:** the Pairing screen never shows the device's battery level.
- **Cause:** the battery value in the device's node list at connect was stale, so the app uses only the device's live telemetry (port 67). Those packets arrive but haven't contained a battery value yet. Issue 15 may be part of this, because live telemetry was only read at connect.
- **Status:** open. The user chose to skip it for now (2026-11-24). Worth re-checking after issue 15 is confirmed fixed.

### 15. Wrong FromNum UUID: no live updates after connecting
- **Symptom (two-phone test, 2026-12-16):** dots were right just after connecting, then froze. "Last heard" kept growing even though both Heltecs were sending positions every 60 seconds. After each reload, a batch of old positions arrived all at once.
- **How it was found:** temporary logging showed every position packet arriving in one burst right after a reconnect, then nothing. Logging the Bluetooth subscription showed `Characteristic ed9da18b-2221-42ba-a3d3-e4891cc1bd7a not found`. Listing the Heltec's real characteristics showed FromNum at `ed9da18c-a800-4f66-a670-aa7547e34453`.
- **Cause:** Meshtastic signals "new data waiting" through the FromNum characteristic, and the app reads FromRadio when it gets that signal. The app had the wrong FromNum UUID since Phase 2 (only the first 7 characters matched). The subscription failed once, the error was silently ignored, and the app only read data when it connected. Phase 3 seemed to work because every connect delivers everything the device has queued.
- **Fix:** correct UUID in `src/lib/mesh/link.ts`. Connecting now fails with a clear message if FromNum is missing, and a later subscription error drops the link so the normal reconnect runs. Neither can fail silently any more.
- **Status:** fixed (2026-12-16). Confirmed on both phones: positions arrive live about every 60 seconds, and a position reaches the other phone about 1 second after it is sent.
- **Lesson:** an ignored error hid this for two phases. Errors on the data path now always surface.

### 16. A Heltec talks to one app at a time
- **Symptom:** with a Heltec connected to the Meshtastic website over USB, the base phone showed no nodes at all.
- **Cause:** as far as observed, the Heltec serves one client app at a time. While the website held it, or after saving settings there restarted it, the phone over Bluetooth got nothing.
- **Handling:** close the website (or Disconnect) before using Track.Me, then reconnect from the Pairing screen.
- **Status:** limitation.

## Mesh, channel and GPS

### 17. Positions rounded by about 3 km on the default channel
- **Symptom (2026-12-16):** each phone showed its own Heltec correctly, but the other Heltec about 3 km away, in a different spot on each phone.
- **How it was found:** a0ac's real position (2.99224, 101.71777) rounded at 13 bits of precision gives exactly 3.014656, 101.738086, which is where the other phone drew it.
- **Cause:** both Heltecs were still on Meshtastic's default public channel, because the QR pairing hadn't been done. On that channel the firmware sends positions at reduced precision (13 bits, a grid about 5.8 km wide) for privacy. A device always gives its own phone the exact position over Bluetooth, so only the other node was wrong.
- **Fix:** pair both phones onto the private TrackMe channel, and make the app create that channel with position precision 32 (exact). Afterwards both phones showed both nodes a few metres apart, with `bits=32` in the log.
- **Status:** fixed.

### 18. TrackMe channel had position sharing "Off"
- **Symptom:** after QR pairing, no positions came over LoRa at all. The Meshtastic website showed Share position "Off" on the TrackMe channel.
- **Cause:** a channel created without a precision value counts as 0, which means no positions are shared. The app now sets 32, but the channel still showed Off. Either the phone ran the old code when the channel was made, or firmware 2.7.26 ignores the value when the app writes it. Not yet known.
- **Handling:** set Share position to "Precise" by hand on both Heltecs on the Meshtastic website.
- **Status:** worked around. Test planned: make the channel again from a freshly restarted base app and check the setting.

### 19. Stale positions from the device's saved node list
- **Symptom:** a node showed "last heard 2759 h ago" at an old location.
- **Cause:** a Heltec remembers every node it has ever heard, with its last position, and sends that list to the phone on each connect. Old entries look like real nodes.
- **Handling:** the status colour (silent vs online) and "last heard" show that it's old.
- **Status:** limitation.

### 20. GPS fix lost after each Heltec reboot
- **Symptom:** after a channel or settings change, the node's own dot disappeared (`pos=0,0` in the log).
- **Cause:** settings changes reboot the Heltec, and its GPS needs time to get a new fix: 1–5 minutes outdoors, much longer or never indoors. Until then it has no position to report or send.
- **Handling:** keep the Heltecs near a window or outdoors after changing settings.
- **Status:** limitation. It matters under dense canopy.

### 21. Position interval vs the signal-loss alert
- **Cause:** Meshtastic's default position broadcast interval is 15 minutes. Smart position only sends early when the device moves (about every 100 m, at most every 30 seconds). A hiker standing still would then be silent for 15 minutes, longer than the 10-minute alert threshold, and would trigger a false alert.
- **Handling now:** set to 60 seconds with smart position on, by hand on each Heltec, for testing.
- **Status:** open. The interval has to be well under the threshold. Whether the app sets it automatically at pairing is to be decided with Phase 5. Shorter intervals cost battery and airtime, which limits how many hikers one channel can carry.

## Offline map

### 22. `pmtiles://` support not documented
- **Cause:** MapLibre React Native's documentation didn't confirm that `pmtiles://` sources work.
- **Handling:** a throwaway test screen loaded a public PMTiles file before building on it. It worked, including from local files in airplane mode, so the planned fallback (an in-app tile reader) wasn't needed.
- **Status:** fixed (tested 2026-11-24).

### 23. "Failed to load glyph range"
- **Cause:** the offline map first included only the Latin font ranges, and MapLibre also asked for others.
- **Fix:** include all 256 glyph ranges per font. The UPM offline map is 774 files, 13.2 MB.
- **Status:** fixed.

### 24. No internet and no offline map: error on screen
- **Symptom:** `MapLibre Native [ERROR] … Unable to resolve host "tiles.openfreemap.org"` on a new phone.
- **Cause:** that phone had no internet and hadn't downloaded the offline map, so the online map couldn't load. The app falls back to a plain background as designed, but MapLibre logs the failure as an error, which the development build shows on screen.
- **Handling:** download the offline map once while online (Connect tab, formerly Pairing). The message can be dismissed and doesn't appear as an error screen in a release build.
- **Status:** limitation (development builds only).

### 38. Map tiles refused: "Trust anchor for certification path not found"
- **Symptom (2026-12-16):** after the restyle rebuild, the map stayed empty and MapLibre logged certificate errors for every tile and font from `tiles.openfreemap.org`.
- **Cause:** the base phone was on the guest Wi-Fi `PutraFiber_Guest`, which Android marked as a captive portal. Until someone signs in, that network answers secure connections with its own certificate, so the phone rejects them. The server's real certificate checked out from the PC.
- **Handling:** sign in to the Wi-Fi (or use mobile data). The offline map avoids the problem in the field. The same block also stops Supabase uploads until sign-in.
- **Status:** worked around.
- **Notice instead of red errors (user, 2026-12-18):** with no internet (or a captive portal) MapLibre printed these download failures as red errors in the terminal. The Map now takes them (`LogManager.onLog`, matched by `isMapNetworkError` in `src/lib/mapNetwork.ts`) and shows "No internet · showing the saved offline map" while the phone is offline or for a minute after a failed download. Other MapLibre messages still print. Since 2026-12-18 this is a grey bar at the top of every tab (`src/components/TopBars.tsx`, failures tracked in `src/lib/mapFailures.ts`), not a card on the Map.

### 40. Offline map changed to a MapLibre offline pack
- **Why (2026-12-16):** the downloaded Protomaps map looked plainer than the online Liberty map, and their data layouts differ, so the Liberty style can't be pointed at the Protomaps file.
- **Change:** the Connect tab now saves the Liberty style itself as a MapLibre offline pack, 50 km around UPM at zoom 0 to 14 (about 650 tiles; OpenFreeMap's data stops at zoom 14). The old Protomaps files stay in Supabase Storage, unused. Their copy on the phone is removed when the new map is downloaded.
- **Status:** built, to be checked on the phones. Replaced by Mapbox on 2026-12-28 (issue 46).

### 46. MapLibre and Mapbox can't be in the same build
- **Symptom (2026-12-28):** after adding `@rnmapbox/maps`, the Android build stopped with `duplicate symbol: … NativeMapViewModuleSpecJSI`.
- **Cause:** both packages define a native module with the same name, `NativeMapViewModule`.
- **Fix:** MapLibre was removed and the whole map moved to Mapbox Outdoors, with the offline map as Mapbox's own download (50 km around UPM, zoom 0 to 16).
- **Status:** fixed (phone-tested by the user, 2026-12-28).

## Interface

### 42. Own Heltec's dot missing after a reconnect
- **Cause (2026-12-17):** the app emptied its node list on every reconnect and rebuilt it from what the Heltec re-sent. After a power-off the Heltec has no GPS fix yet, so its own entry came back without a position and its dot stayed off the map until the GPS found a fix and broadcast.
- **Fix:** the list is emptied only when a different device answers (its node number in `myInfo`, which comes first on connect). On a reconnect to the same Heltec every dot stays at its last known position; entries re-sent without a position don't wipe the one already known.
- **Status:** fixed. Phone test 2026-12-17: the base Heltec's dot stays on the map through a power-off and reconnect. (A first try seemed to fail because the app hadn't reloaded the new code.)

### 39. Tab bar glass showed no blur
- **Cause:** the blur was too weak (intensity 20 gives a radius of 5 on Android), two white layers on top hid it, and the glass may have linked to the screens behind it before they existed, in which case it never blurs.
- **Fix:** intensity 80 with a reduction factor of 3 (radius about 27), one light veil only (the "default" tint, about 35% white), and the glass appears one frame after the screens so it can find them. The map draws as a TextureView so it can be blurred.
- **Status:** fixed in code, to be checked on the phones.

## Background

### 41. App paused in the background
- **Cause:** Android pauses a React Native app's timers once it leaves the screen, so the sync interval and the "last heard" tick stopped (Bluetooth data still arrived), and the phone could close the app after a while. Phase 5b's signal-loss alert needs both to keep running.
- **Fix (2026-12-16, step 5b-1):** a foreground service from `react-native-background-actions`, running while a device is paired, with a "Track.Me is running" notification showing the connection state. Its service type is "connectedDevice" (a Bluetooth link, no time limit; "dataSync" stops after 6 hours on Android 15+). The library has no Expo plugin, so `plugins/withBackgroundService.js` adds the service type and permissions to the manifest. Android 12+ only lets it start while the app is open, so it starts when the app is opened and again each time the app comes back to the front.
- **First run crashed (2026-12-16):** "Neither user … nor current process has android.permission.WAKE_LOCK". React Native's `HeadlessJsTaskService`, which the library's service extends, takes a wake lock when it starts. `WAKE_LOCK` had been left out because the library's own code doesn't use it. Added to the plugin.
- **Status:** fixed. Phone test 2026-12-17: base phone locked 15 minutes, hiker positions uploaded every 60 s throughout. Swiping the app away stops it, as expected (limitation 34).

## Alerts

### 43. Signal-loss alert: design limits
- **Built (2026-12-17, step 5b-2):** the base watches nodes that sent a position since pairing and raises an alert after the threshold with no new position.
- **Silent while locked (found and fixed 2026-12-17):** the first build posted the alert notification as silent (Android group key `silent`), so the siren was only heard on opening the app. The notification handler told Android "no sound" because the in-app siren takes over while the app is open, but the background service keeps the JS running while locked, so the handler ran then too. It now goes quiet only when `AppState` is `active` (`src/lib/alerts/presentation.ts`).
- **Two sirens on unlock (found and fixed 2026-12-18):** unlocking while the notification's siren was still playing started the in-app siren on top of it. Now, when the app comes on screen with an alert or SOS box open, it clears that box's notification first (which stops its sound), and the in-app siren takes over (`idsToClearOnShow` in `src/lib/alerts/presentation.ts`). The red top bar still shows the open alert.
- **Sound:** in the background the notification channel plays the siren as an alarm sound, so it rings on silent. Android fixes a channel's sound when it is first created, so changing the sound later needs a new channel ID (`signal-loss-v1` in `src/lib/alerts/notify.ts`). While the app is open the siren loops through the media volume, so it is quiet if the media volume is turned down.
- **Silence means no position:** a hiker whose Heltec loses its GPS fix but still sends telemetry counts as silent, which matches the brief ("no new position").
- **Devices switched off on purpose:** the base can't tell this from lost signal, so it would alarm. The base taps "Stop watching" on the node's info card when a hiker checks in or hands the device in. In Supabase that resolve looks the same as "heard again".
- **Paused without the base's own link:** while the base phone is not connected to its Heltec, nothing can be known, so no milestones are logged. Seen on 2026-12-18 as "last heard 5 min ago but no Reconnecting"; since then the base's Map shows "Not connected to your device · alerts paused" while it lasts. Checks restart one minute after it reconnects. A long base outage therefore shows one catch-up line (for example straight to "alert raised") instead of a line for every minute.
- **Status:** built and phone-tested (2026-12-17), committed in bbcba40.

### 44. Emergency (SOS): design limits
- **Built (2026-12-17, step 5b-4), to test on the phones:** the hiker's emergency button sends `[SOS] <name> (<id>) needs help at <lat>, <lon>` on channel 0 every 30 s until "I'm safe" (`[SAFE] ...`). The base answers every SOS it hears with `[RECEIVED] ...`, or `[COMING] ...` once "I'm coming" is tapped.
- **"Reached base station" means the base app got it (user chose option b):** it is the base app's automatic answer, not the firmware's delivery receipt, so no base ID is needed in the pairing QR. If that answer is lost on the way back, the hiker keeps "Sending…" until the next SOS gets one, because the base answers every SOS.
- **On the shared channel:** every device with the channel key, including the official Meshtastic app, can read the SOS. Other hikers' Track.Me ignores it (the base is the hub) but still stores and uploads it.
- **Needs the base connected:** a base phone that is not connected to its Heltec hears nothing and can't answer. The Heltec replays what it heard when the phone reconnects; a replayed SOS is handled once (rows are stored once per sender and packet ID).
- **Clocks:** the base uses its Heltec's receive time for each SOS and SAFE, so a late copy of an old SOS can't reopen one that was closed.
- **Status:** built, to be checked on the phones. No native rebuild needed.

### 45. "Are you OK?" check: design limits
- **Built (2026-12-18, step 5b-5), to test on the phones:** a hiker whose 5-minute average positions at the start and end of a 15-minute window are less than 50 m apart is asked "Are you OK?"; no answer in 60 s sends an SOS marked "no response". The threshold and its evidence are in `NO_MOVEMENT_THRESHOLD.md`.
- **Needs GPS fixes:** the phone only knows its position from its Heltec's broadcasts (every 60 s). With no fix at the start or end of the window (indoors, very heavy canopy, Heltec disconnected) it can't tell, so it doesn't ask. It never sends an SOS just because GPS is missing.
- **Not fall detection:** a hiker who falls and keeps sliding or is carried by water still "moves". The check only finds someone who has stayed in one place.
- **Shortest check time is 10 minutes (user, 2026-12-18):** the first build allowed 5, but a 5-minute window compares the same 5 minutes of readings with itself (always 0 m), so it asked even while walking. The setting is now 10 to 60 minutes; a saved 5 is raised to 10.
- **False alarms:** a long rest asks the question. "Pause 1 hour" in Settings stops it; it starts again by itself.
- **Ringing on lock for every box (user, 2026-12-18):** the Signal lost and SOS boxes on the base had the same gap, and now follow the same rule: while a box is on screen only the in-app siren sounds and there is no notification; locking or leaving the app with a box open posts its notification, which rings; coming back clears it before the siren starts. When several boxes post at once, only the first rings and the rest go to a quiet channel ("alerts-quiet-v1") for 5 s, so there is never a double alarm.
- **Silent after locking (found on the Oppo, fixed 2026-12-18):** the question was asked with the app open, so its notification was posted silently (on screen, the box and siren take over); locking the phone then stopped the siren and nothing rang. Now the notification is posted only when the app leaves the screen during the countdown, so it rings then.
- **Phone in the background:** the question rings through the alarm notification with an "I'm OK" button. If the phone has turned off Track.Me's background service (battery settings), nothing is asked.
- **Status:** built, to be checked on the phones. No native rebuild needed.

## Process

### 25. Template folder deleted by mistake
- **What happened (2026-11-15):** an instruction to remove traces of an older project ("OpportuniU") was read too widely, and the user's React template in the project folder was deleted.
- **Handling:** rebuilt from the OpportuniU repository. It's now backed up at `C:\Users\aidilqayyim\react-template-backup`. Rule since then: never delete the user's files, back up or ask first.

### 26. Extras added beyond the brief in Phase 1
- **What happened:** the Phase 1 scaffold included things the brief didn't ask for (a Prettier plugin, an extra script, an iOS bundle ID and others).
- **Handling:** rule since then: build only what the brief states for the current phase, and ask before anything technically needed but not named.

### 27. Replies sent as shell commands errored
- **What happened:** answering questions by typing replies into the terminal ran them as commands, which errored.
- **Handling:** questions are numbered and answered in plain chat. "Yes" accepts the recommendation.

## Known limitations of the system

28. **Open anonymous access to Supabase.** Anyone holding the app's key can read every row, including direct messages, rename nodes, set message status or resolve alerts. The "since pairing" chat filter only decides what the screen shows. Real protection needs Supabase Auth.
29. **Android only.** No Mac is available, Expo Go can't run this app, EAS iPhone builds need a paid Apple account, and xtool doesn't build React Native.
30. **Real phone only.** Android emulators have no Bluetooth LE, so they can't pair with the Heltec.
31. **Two devices for testing.** One hiker and one base. Relays and multi-hop behaviour can't be tested until a third device is available.
32. **Short messages.** Meshtastic payloads are at most about 233–237 bytes depending on firmware, so the app caps text at 200 bytes, and LoRa bandwidth is very small.
33. **Upload only in Phase 4.** Phones upload to Supabase but don't download other phones' data. The map shows what the phone's own Heltec hears.
34. **Background running has limits.** A foreground service keeps the app running with the screen off or the app in the background (issue 41). Swiping Track.Me away from recent apps stops it (confirmed 2026-12-17; reopening starts it again), because the Bluetooth link lives in the app's screens. Vivo and Oppo phones may still close it unless battery use is set to "Allow background activity" or "Unrestricted".
35. **Meshtastic version dependence.** The app targets firmware 2.7.26's Bluetooth API and protobufs. Issue 15 shows a UUID mismatch can break it silently, so other firmware versions need re-checking.
36. **Offline map coverage.** Only UPM Serdang is prepared. The actual test trail needs its own extract once the trail and radius are known, and a large radius means a large download.
47. **Positions come only from GPS.** Each Heltec finds its own position with GPS and sends the coordinates over LoRa. If GPS fails under dense canopy, the system has no second way to locate a hiker.
    - **What still works:** the map keeps the hiker's last known position, and the base gets the signal-loss alert when no new position arrives within the threshold (10 minutes by default), even if the device's radio still works (issue 43).
    - **What doesn't:** a hiker whose device has never sent a position since pairing isn't watched. "Last heard" on the node's card counts any radio packet, so it can be newer than the position shown.
    - **Why not triangulation:** locating a hiker from radio signals needs at least three receivers at known, fixed positions that all hear the hiker directly, and the project has two devices. Distance estimated from signal strength (RSSI) is unreliable in forest, because trees, terrain and the hiker's body all weaken the signal. After a relay, the measured strength is the relay's, not the hiker's. Methods based on arrival time need receivers synchronised far more precisely than stock Meshtastic allows.

## Future ideas

Not planned or built. These could follow the current version.

- **Triangulation as a backup for GPS.** Fixed relay stations along a trail, at surveyed positions, could estimate a rough search area for a hiker whose GPS has failed. It needs at least three stations in direct range of the hiker, field tests of the error under canopy, and probably custom firmware or extra hardware. It would support GPS, not replace it (limitation 47).
- **A new channel key for each trip.** The private channel's key stays the same between trips, so a device from an earlier trip can still read the channel. A new key per trip would prevent that.
- **User accounts for the online data.** Supabase Auth would limit who can read and change the stored positions, messages and alerts (limitation 28).
- **An iPhone version.** It needs a Mac, or a paid Apple account with EAS builds (limitation 29).
