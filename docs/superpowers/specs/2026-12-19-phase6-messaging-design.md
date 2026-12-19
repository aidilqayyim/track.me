# Phase 6: Messaging — design

Date: 2026-12-19. Status: approved by the user 2026-12-19. Plan: `docs/superpowers/plans/2026-12-19-phase6-messaging.md`.
Binding sources: `PROJECT_BRIEF.md` (sections 2, 4, 5 Phase 6, 9) and `DATABASE_SQL.md` (sections 1 to 7). Where this document and those disagree, they win.

## 1. Why

Hikers in dense forest have no phone signal. Today the mesh carries positions and emergencies only. Phase 6 lets hikers and the base talk in short text over LoRa: everyone at once on the shared channel, or one person directly. It is the last feature phase; the brief marks it as the first to cut if time runs short, so it should be built without touching the tested Phase 5 code.

Done when (brief): two devices exchange messages over LoRa.

## 2. Goals, non-goals, anti-goals

**Goals**
- Chat tab as a list of conversations: "Everyone" (channel 0) and one direct-message thread per person.
- Free text up to 200 bytes, plus quick replies.
- A status mark on each sent message, with resend when it fails.
- A message written while the Heltec is disconnected goes out by itself on reconnect, if still fresh.
- A normal notification for new messages while the app is closed or the phone is locked.
- Every chat message is stored locally and uploaded through the existing queue, following `DATABASE_SQL.md` section 7.
- SOS messages show as red lines in "Everyone".

**Non-goals**
- Photos, voice, media, reactions, typing indicators, read receipts for other people.
- Group chats or channels 1 to 7 (dropped in the brief).
- Reading chat history back from Supabase. The brief's "the base can browse all history" stays open for later; Phase 6 is upload only, like Phase 4.
- "Alert nearby hikers" / 5b-3 (skipped by the user 2026-12-19).
- Any Supabase schema, policy or grant change.

**Anti-goals** (a failure even if chat works)
- Any change in how SOS, "Are you OK?", Signal lost or the Log behave. Their code (`SosContext`, `OkCheckContext`, `AlertsContext`, `src/lib/sos/*`) is not edited, except for read-only reuse of exported helpers.
- Chat sounding or looking like an emergency (no siren, no alarm channel, no red except failed marks and SOS lines).
- Chat traffic crowding out positions and SOS on the air.
- A stale message going out long after it was written.

## 3. Constraints

- Firmware: stock Meshtastic 2.7.26 on Heltec V4. Text is `TEXT_MESSAGE_APP`, payload at most ~233 to 237 bytes; the app caps at 200 bytes (UTF-8, via `byteLength` in `src/lib/sos/text.ts`).
- The app picks `packet_id` itself (needed for the `messages` row before sending).
- Dedupe key for messages: `(sender_node_id, packet_id)`.
- Messages are shown only since this phone's pairing time (`pairedAt`), both in the local cache and any query. Rows heard over LoRa use the device's receive time (`rxTime`) as `sent_at`.
- `deleted_` nodes are hidden everywhere.
- Yarn only. No new packages are expected: `expo-notifications` is already installed. If a new native package turns out to be needed, ask first.
- Android only, real phones, two Heltecs.

## 4. Approaches considered

1. **Separate chat part next to the SOS code (chosen by the user, 2026-12-19).** A new `ChatContext` with its own send queue and status tracking, a new Chat screen and thread screen, a local migration on the phone, and one addition to the uploader. SOS code is untouched; chat only reads SOS rows from the shared local `messages` table to draw the red lines. Gain: nothing that was tested on the phones in 5b-4 and 5b-5 changes. Cost: two places send text (SOS and chat); they share the encode helper.
2. **One shared messaging layer.** SOS also sends through the new chat queue, gaining ✓/✓✓ marks. Rejected: rewrites tested SOS code and would need both phone checklists again, for no gain the user needs ("Reached base station" already confirms an SOS).

## 5. What the user decided

All from 2026-12-19, recorded in the brief under Phase 6.

### 5.1 Look

Style of the user's reference picture, look only; the app's own colours (cream page `#ede3d0`, white cards, warm lines, espresso text, blue `info` `#1d4ed8` for highlights), not the reference's orange. Shared UI pieces in `src/components/ui/` and the `Text` component are used throughout.

**Conversation list (Chat tab)**
```
 Chat
 ┌───────────────────────────────────────────┐
 │ (ALL)  Everyone              3:41 pm      │
 │        Base: All OK?                  (2) │
 ├───────────────────────────────────────────┤
 │ (BS)• Base station           3:40 pm      │
 │        You: On my way                     │
 ├───────────────────────────────────────────┤
 │ (H2)  Hiker 2                3:12 pm      │
 │        Wait for me                    (1) │
 └───────────────────────────────────────────┘
                                        ( + )
          [ glass tab bar ]
```
- "Everyone" always first, even when empty ("No messages yet").
- Then one row per person, newest activity first. A row exists only once a message was sent to or received from that person since pairing.
- Avatar: round, the device's short name (e.g. "AB12") on a colour taken from the node ID, so each person keeps one colour. "Everyone" gets a group icon.
- Green dot on the avatar when the node counts as online under the Nodes tab's existing rule.
- Preview: last message, "You: " in front of your own; SOS lines preview as their red text.
- Time: same short style as elsewhere in the app (time today, day otherwise).
- Unread badge: blue pill with the count.
- Floating round "+" at bottom right, above the tab bar: opens the person picker.

**Thread**
```
 ‹  (H2) Hiker 2 · heard 2 min ago
 ───────────────────────────────────
              ( Today )
  ┌──────────────────┐
  │ Wait for me      │
  └──────────────────┘ 3:12 pm
                   ┌──────────────┐
                   │ On my way    │
                   └──────────────┘
                     3:13 pm ✓✓
   ⚠ Hiker 2 sent SOS · 3:41 pm        (Everyone only)
 ───────────────────────────────────
 [OK, all good] [On my way] [Wait…]  →
 ┌─────────────────────────────┐ (➤)
 │ Message                     │
 └─────────────────────────────┘ 180/200
```
- Header: back, avatar, name, "heard N min ago" (or "Everyone · N devices").
- Your messages: blue bubbles on the right, white text. Theirs: white bubbles on the left, espresso text. In "Everyone", the sender's name sits above each of their bubbles.
- "Today" / "Yesterday" / date pill between days.
- Under your own bubbles: time and status mark (5.4).
- Quick-reply chips in one horizontally scrolling row above the text box.
- Text box with send button; byte counter appears near the cap.
- Opening a thread marks it read.

### 5.2 Quick replies

One tap sends the chip's text to the open conversation (no confirm), subject to the 5 s wait.
- Hikers: "OK, all good", "On my way", "Wait for me", "Taking a break", "Reached the checkpoint", "Need water", "Lost the trail".
- Base: "All OK?", "Where are you?", "Come back to base", "Stay where you are", "Help is coming", "Weather turning, head back".

### 5.3 New-message notification

- App closed or phone locked: a normal notification (the phone's usual message sound, default importance, its own Android channel, never the siren or the alarm channels). Title: sender name (or "Everyone · <sender>"). Body: the text. Tap opens that thread.
- App open: no pop-up. The Chat tab icon gets an unread dot (like the Log button's), and rows show counts.
- SOS lines notify on hiker phones only (5.5). The base gets nothing extra: the SOS code already alarms it.

### 5.4 Sending and status

- Status marks under your own messages:
  - clock: saved on the phone, not yet handed to the Heltec (`pending`).
  - ✓: the Heltec took it and is sending it over LoRa (`sent`).
  - ✓✓: direct message: the other person's Heltec acknowledged it. "Everyone": another device repeated it (it went out, not proof that everyone got it) (`delivered`).
  - red !: the Heltec gave up after its own retries, or it waited too long (`failed`). Tap the message for "Send again" or "Delete from this phone". "Delete" only hides the row on this phone (a `hidden` flag), so a row not yet uploaded still uploads; the app never deletes in Supabase.
- 5 s wait after each send. The send button and chips are disabled with a short countdown.
- Cap: a counter like "180/200" appears from 180 bytes; past 200 the send button is off.
- Written while the Heltec is disconnected: the message waits with the clock and goes out by itself on reconnect if it is under 10 minutes old. Older ones turn red ! instead.

### 5.5 SOS lines and the person picker

- `[SOS]`, `[RECEIVED]`, `[COMING]`, `[SAFE]` rows (already stored by the SOS code as `message_type = 'sos'`) show in "Everyone" only, on every phone, base and hikers alike (user, 2026-12-19), as a small red centred line, not a bubble.
- One episode, one set of lines: an SOS repeats every 30 s with a new packet ID, and the base answers each one, so showing every row would flood the thread. Per hiker, from the first `[SOS]` until `[SAFE]`, the thread shows the first `[SOS]` (with "· N sends" counting up), the first `[RECEIVED]`, the first `[COMING]` and the `[SAFE]`. A new `[SOS]` after `[SAFE]` starts a new episode.
- Notification on hiker phones (user, 2026-12-19): when another hiker's episode starts (its first `[SOS]`, including the "no response" kind) and when it ends (`[SAFE]`), with the app closed or the phone locked. It uses the chat notification channel (normal sound, never the siren), title "SOS · <name> needs help" (or "SOS · no response from <name>"), body the position or "Position unknown"; `[SAFE]` posts "<name> is safe". Tap opens the Map centred on that hiker. A hiker's own SOS never notifies them. With the app open, the red line and the Chat tab's unread dot do the job, as for chat. Done in the chat code, which only reads SOS packets; the SOS code is not changed and hikers still get no siren or box. Texts: "⚠ <name> sent SOS", "⚠ <name> · no response, SOS sent" (for the no-response kind), "Base got the SOS from <name>", "Base is coming to <name>", "<name> is safe", each followed by " · <time>". Tapping a line opens the Map centred on that hiker, the same way the Log does.
- "+" opens a list of every device heard since pairing, except this phone's own and `deleted_` ones, with avatar, name and last heard. A device whose Meshtastic role is a router or repeater gets a "relay" label (the app cannot tell over LoRa whether a device has the app). Picking one opens its thread (empty until something is sent).

## 6. How it fits the existing code

### 6.1 Mesh layer (`src/lib/mesh/textMessage.ts`)

Add to the existing pure module (testable with `node --test`):
- `encodeText({ text, packetId, to, wantAck })`: like `encodeChannelText`, but with a destination (`BROADCAST` for Everyone, the node number for a direct message) and `wantAck: true` for chat. Channel index 0 in both cases. `encodeChannelText` stays as is for SOS.
- `routingFrom(msg)`: reads a `ROUTING_APP` packet and returns `{ requestId, from, errorReason }`, or null.

Ack rules (Meshtastic 2.7):
- Routing packet with `requestId` = our packet and `errorReason` NONE:
  - direct message: `delivered` only if the ack's `from` is the destination node; an ack from our own node (implicit ack: someone relayed it) keeps ✓.
  - Everyone: any NONE ack (the implicit ack when another device repeats it) means `delivered`.
- Routing packet with any other `errorReason` (e.g. `MAX_RETRANSMIT`, `NO_RESPONSE`, `PKI_*`) → `failed`.
- No routing reply at all leaves ✓.

### 6.2 Receiving

`ChatContext` subscribes to `useDevice().subscribe` like the other contexts. For each `textFrom(msg)`:
- Skip if `parseSos(text)` matches (the SOS code owns those) and skip anything on a channel other than 0.
- Everyone: `to === BROADCAST`, `channel === 0`. Direct: `to === own node number`. Anything else is ignored.
- Skip our own sends echoed back, and anything with `rxTime` (or now) before `pairedAt`.
- Store as a `messages` row: `message_type 'chat'`, `channel_index 0` and `to_node_id null` for Everyone; `to_node_id` = own ID and `channel_index null` for direct; `status null`; `sent_at` = `received_at` = receive time. `INSERT OR IGNORE` on `(sender_node_id, packet_id)`, so replays after a reconnect add nothing and don't notify again.
- If new: bump unread, notify per 5.3, trigger upload.

### 6.3 Sending

- `send(conversation, text)`: new packet ID (same generator as elsewhere: random 1 to 0xfffffffe), row stored first as `pending` with `sent_at` = tap time; then, if the Heltec is connected, write it with `sendToMesh`. Success → `sent`. Write error → stays `pending` (reconnect rule applies).
- On reconnect (`status` becomes connected and the config is in): send the waiting ones oldest first, 5 s apart; any whose `sent_at` is 10 minutes old or more becomes `failed` without sending.
- Also a check every 30 s while disconnected, so a waiting message turns red ! at 10 minutes even with no reconnect.
- "Send again" on a red !:
  - never left the phone (no `sent` before): same row, same packet ID, back to `pending`, new `sent_at`.
  - did go out: a new row with a new packet ID (the old one stays `failed`, locally and in Supabase).
- Free text that starts with one of the SOS tags (`[SOS] `, `[RECEIVED] `, `[COMING] `, `[SAFE] `) is not allowed (send off, hint "Can't start with [SOS]"), so a chat line can never be read as an SOS.
- The 5 s wait is per phone and in memory.

### 6.4 Local storage (phone only)

Migration 4 in `src/lib/sync/schema.ts` (append only):
- `messages` gets `status_sync TEXT NOT NULL DEFAULT 'none'` (like `alerts.resolve_sync`: 'none' while nothing to send, 'pending' when the status changed after the row was uploaded, 'done') and `ever_sent INTEGER NOT NULL DEFAULT 0` (for the resend rule).
- Read state per conversation in `app_state` (key per pairing and conversation, value = last read time). Unread = incoming chat rows newer than that.
- Existing SOS rows are unaffected (defaults).

Upload rules:
- Chat rows are uploaded only once they have left the phone (`sent`, `delivered`, or `failed` after going out) or were received. An own message is stored with `sync = 'local'` and switches to `sync = 'pending'` when the Heltec takes it; one that never reaches the Heltec stays `local` and is never uploaded. So Supabase never holds `pending` chat rows. `PENDING_MESSAGES` already selects only `sync = 'pending'`, so it needs no change.
- Status after upload: changing `status` on a row whose `sync = 'done'` sets `status_sync = 'pending'`.

### 6.5 Upload (`src/lib/sync/uploader.ts`)

- Messages are already step 3 with the right refs (sender, `to_node_id`, `uploaded_by`). No change there, apart from which rows count as pending (6.4).
- New step after message inserts: status updates, exactly like alert resolves: `update({ status }).eq('sender_node_id', s).eq('packet_id', p)` for each `status_sync = 'pending'` row; `done`/`park`/`retry` by `classify`. Only own messages' status is ever updated (grants allow `status` and `received_at`).
- An own chat message always sends its status as a separate update after its insert (changed after the final review, 2026-12-20): another phone may have uploaded its copy with `status null` first, and the ignored insert would then never set it (`DATABASE_SQL.md` §7). Received rows (`status null`) need none.
- A routing reply can arrive before the Heltec write is recorded; it also marks the message as sent out and queued for upload, and the "sent" mark never overwrites a status a reply already set.
- Add the new `SyncStore`/`Remote` methods and tests in `tests/uploader.test.ts`.

### 6.6 Screens and navigation

- `src/app/messages.tsx`: the conversation list (tab "Chat").
- Thread: a route outside the tab list (hidden from the tab bar), e.g. `src/app/chat/[id].tsx`, where `id` is `everyone` or a node ID. The tab bar may stay hidden on the thread so the text box sits at the bottom; keyboard avoidance required.
- Notification tap and SOS-line tap use the router like the existing alert notifications do.
- Unread dot on the Chat tab icon in `src/components/TabBar.tsx`.

### 6.7 Supabase

No change. Rows follow `DATABASE_SQL.md`: never send `id`; same keys in every row of a batch; `upsert(..., { onConflict: 'sender_node_id,packet_id', ignoreDuplicates: true })`; status as a separate update; nodes first.

## 7. Testing

- Unit tests (`node --test`) for the pure parts: text encode/route parsing, status from routing acks, the 10-minute rule and resend rule, byte cap and tag guard, conversation grouping/unread counts, uploader status updates.
- Phone checklist (two phones, two Heltecs), written when the plan is done: Everyone both ways; direct both ways with ✓✓; failed (other Heltec off) → red ! → send again; written while disconnected under and over 10 minutes; notification when locked, tap opens thread; unread dot and counts; quick replies; 5 s wait; 200-byte cap; SOS lines in Everyone; Supabase rows and status updates with no duplicates; SOS and "Are you OK?" still behave as before.

## 8. Left to the builder

- Exact spacing, font sizes and avatar colours within the existing theme.
- File split inside `src/lib/` (e.g. `src/lib/chat/*`) and component names.
- Whether the tab bar hides on the thread screen.
- The notification channel's ID and name (e.g. "Messages").
- How the "+" picker is presented (sheet or screen).
