# Phase 6: Messaging Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Chat tab where hikers and the base exchange short text over LoRa, to everyone on channel 0 or directly to one person, with status marks, quick replies, notifications, SOS lines and upload to Supabase.

**Architecture:** Pure, Node-testable rules in `src/lib/chat/*` and small additions to `src/lib/mesh/*`, `src/lib/sync/*`; one new `ChatContext` that wires them to the Bluetooth link, the local SQLite cache and notifications; two screens (conversation list, thread). The SOS code is read, never edited.

**Tech Stack:** Expo + React Native (TypeScript), expo-router (js-tabs), `@meshtastic/protobufs` + `@bufbuild/protobuf`, expo-sqlite, expo-notifications, Supabase JS. Tests: `node --test` with `node:assert/strict` and `node:sqlite`.

**Spec:** `docs/superpowers/specs/2026-12-19-phase6-messaging-design.md` (approved 2026-12-19). Read it first; section numbers below (§) refer to it.

## Global Constraints

- Yarn classic only; no new packages (expo-notifications is installed). If one seems needed, stop and ask.
- Do not edit `src/context/SosContext.tsx`, `src/context/OkCheckContext.tsx`, `src/context/AlertsContext.tsx`, `src/lib/sos/*`. Importing their exports (`parseSos`, `byteLength`, `MAX_TEXT_BYTES`, `useAlerts().focusNode`) is allowed.
- No Supabase schema, policy or grant change. Rows follow `DATABASE_SQL.md` §7: never send `id`, same keys in every batch row, `upsert(..., { onConflict: 'sender_node_id,packet_id', ignoreDuplicates: true })`, status as a separate update.
- Text cap 200 bytes UTF-8 (`MAX_TEXT_BYTES`); counter shown from 180 bytes.
- 5 s between sends (`SEND_GAP_MS = 5000`); a waiting message expires at 10 min (`EXPIRE_MS = 600000`), boundary inclusive.
- Packet IDs: random integer 1 to 0xfffffffe.
- Only messages with `sent_at >= pairedAt` are shown. `deleted_` nodes are hidden.
- Chat notifications never use the siren or the alarm channels; nothing is posted while the app is active.
- Colours from `src/components/ui/theme.ts` only (`info` blue for own bubbles); all text through `src/components/ui/Text.tsx`.
- Do not commit per task. The phase is committed once, on `main`, when the user asks.
- Tests: `node --test tests/*.test.ts`; types: `yarn typecheck`. Both must pass at the end of every task.

## Review Focus

1. **Replays after a reconnect.** The Heltec re-sends packets it holds; a replayed text must not add a row, raise unread or notify again (Task 3 test "a repeated packet is stored once"; Task 6 only notifies when `addMessage` returns true).
2. **Late or out-of-order acks.** An ack for an unknown packet is ignored, and ✓✓ never turns into red ! (Task 2 `statusFromAck` tests; Task 4 test "setOwnStatus never downgrades delivered").
3. **Status changes while an upload is in flight.** A status that changes between reading and marking a row done must still be sent as an update (Task 4 test "markMessagesDone with a stale status leaves a status update pending").
4. **Multibyte text at the cap.** Emoji and accented letters count as bytes, not characters (Task 2 test "50 emoji fit, 51 don't").
5. **The 10-minute edge.** A message exactly 10 min old fails instead of sending (Task 2 test "exactly 10 minutes is stale").

---

### Task 1: Mesh additions — addressed text, routing acks, relay role

**Files:**
- Modify: `src/lib/mesh/textMessage.ts`
- Modify: `src/lib/mesh/nodes.ts` (`MeshNode`, `userPatch`, new `isRelay`, export `formatClock`)
- Test: `tests/textMessage.test.ts`, `tests/nodes.test.ts`

**Interfaces:**
- Produces:
  - `encodeText(o: { text: string; packetId: number; to: number; wantAck: boolean }): Uint8Array` — ToRadio packet, `channel: 0`, `from: 0`, `id: packetId`, portnum `TEXT_MESSAGE_APP`. `encodeChannelText` stays unchanged (SOS uses it).
  - `type HeardRouting = { requestId: number; from: number; errorReason: number }`
  - `routingFrom(msg: Mesh.FromRadio): HeardRouting | null` — decoded `ROUTING_APP` packet with a non-zero `data.requestId`; `errorReason` from the `Routing` payload's `errorReason` variant, `0` (NONE) for any other variant.
  - `MeshNode.deviceRole?: number` — `User.role` from nodeInfo and `NODEINFO_APP`.
  - `isRelay(n: MeshNode): boolean` — true for `Config.Config_DeviceConfig_Role` ROUTER, ROUTER_LATE, REPEATER.
  - `formatClock(epochSec: number): string` — now exported ("3:47 pm").

- [ ] **Step 1: Write failing tests**
  - `encodeText to a node asks for an ack` — decode with `fromBinary(Mesh.ToRadioSchema, …)`; assert `to === 0x0000000a`, `wantAck === true`, `channel === 0`, `id === 1234`, payload decodes to the text.
  - `encodeText to everyone uses BROADCAST` — `to === 0xffffffff`.
  - `routingFrom reads an ack` — build a FromRadio packet `from: 0x0a`, decoded `{ portnum: ROUTING_APP, requestId: 1234, payload: toBinary(Routing, { variant: { case: "errorReason", value: 0 } }) }` → `{ requestId: 1234, from: 10, errorReason: 0 }`.
  - `routingFrom reads a failure` — `errorReason` `MAX_RETRANSMIT` (5) → `errorReason: 5`.
  - `routingFrom ignores text packets and routing with no requestId` → `null`.
  - `nodeInfo keeps the device role` and `isRelay is true for ROUTER, ROUTER_LATE and REPEATER only` (CLIENT → false, undefined → false).

- [ ] **Step 2: Run** `node --test tests/textMessage.test.ts tests/nodes.test.ts` — expect FAIL (exports missing).
- [ ] **Step 3: Implement** the four exports above and `deviceRole` in `userPatch`.
- [ ] **Step 4: Run** `node --test tests/*.test.ts` and `yarn typecheck` — expect all PASS.

---

### Task 2: Chat rules — text check, sending rules, ack → status, quick replies

**Files:**
- Create: `src/lib/chat/rules.ts`
- Test: `tests/chatRules.test.ts`

**Interfaces:**
- Consumes: `byteLength`, `MAX_TEXT_BYTES` from `src/lib/sos/text.ts`; `BROADCAST` from Task 1.
- Produces:
  - `SEND_GAP_MS = 5000`, `EXPIRE_MS = 600_000`, `COUNTER_FROM = 180`
  - `type TextCheck = { bytes: number; canSend: boolean; showCounter: boolean; hint?: string }`
  - `checkText(text: string): TextCheck` — blank (after trim) → `canSend false`, no hint; over 200 bytes → `canSend false`; starts with `[SOS] `, `[RECEIVED] `, `[COMING] ` or `[SAFE] ` → `canSend false`, `hint: "Can't start with [SOS]"` (the matched tag).
  - `isStale(sentAtIso: string, nowMs: number): boolean` — `nowMs - Date.parse(sentAtIso) >= EXPIRE_MS`.
  - `type Status = "pending" | "sent" | "delivered" | "failed"`
  - `statusFromAck(current: Status | null, to: number, ack: { from: number; errorReason: number }): Status | null` — returns the new status or `null` for no change. Rules (§6.1): `current === "delivered"` → `null`; `errorReason !== 0` → `"failed"`; `to === BROADCAST` → `"delivered"`; `ack.from === to` → `"delivered"`; else `null`.
  - `QUICK_REPLIES: Record<Role, string[]>` — exact lists from spec §5.2, in that order.
  - `newPacketId(): number` — random 1 to 0xfffffffe.

- [ ] **Step 1: Write failing tests**
  - `checkText`: `"hi"` → `{ bytes: 2, canSend: true, showCounter: false }`; `"   "` → `canSend false`; `"a".repeat(180)` → `showCounter true, canSend true`; `"a".repeat(201)` → `canSend false`; `"50 emoji fit, 51 don't"` (`"😀".repeat(50)` → 200 bytes, `canSend true`; `.repeat(51)` → `false`); `"[SOS] help (!0000000a)"` → `canSend false, hint "Can't start with [SOS]"`; `"[sos] lowercase"` → `canSend true`.
  - `isStale`: 9 min 59 s → false; `"exactly 10 minutes is stale"` → true.
  - `statusFromAck`: DM ack from the destination → `"delivered"`; DM ack from our own node (implicit) → `null`; broadcast with NONE from anyone → `"delivered"`; any `errorReason` 5 → `"failed"`; `current "delivered"` + error → `null`.
  - `QUICK_REPLIES.hiker[0] === "OK, all good"`, `QUICK_REPLIES.base.length === 6`.
  - `newPacketId` over 1000 calls stays in 1..0xfffffffe.
- [ ] **Step 2: Run** `node --test tests/chatRules.test.ts` — expect FAIL.
- [ ] **Step 3: Implement** `src/lib/chat/rules.ts`.
- [ ] **Step 4: Run** `node --test tests/*.test.ts` — expect PASS.

---

### Task 3: Incoming texts, conversations, SOS lines and SOS notices

**Files:**
- Create: `src/lib/chat/incoming.ts`, `src/lib/chat/conversations.ts`, `src/lib/chat/sosLines.ts`
- Test: `tests/chatIncoming.test.ts`, `tests/chatConversations.test.ts`, `tests/chatSosLines.test.ts`

**Interfaces:**
- Consumes: `HeardText`, `BROADCAST` (`textMessage.ts`); `parseSos`, `ParsedSos` (`src/lib/sos/text.ts`); `MessageRow` (`src/lib/sync/uploader.ts`).
- Produces:
  - `incomingRow(t: HeardText, own: { id: string; num: number }, pairedAtMs: number, nowMs: number): MessageRow | null` (`incoming.ts`) — `null` when: `parseSos(t.text)` matches; `t.channel !== 0` for a broadcast; `t.to` is neither `BROADCAST` nor `own.num`; `t.fromId === own.id`; receive time (`t.rxTime * 1000` or `nowMs`) `< pairedAtMs`. Otherwise `message_type "chat"`, `status null`, `sent_at = received_at =` receive time ISO; Everyone: `to_node_id null, channel_index 0`; direct: `to_node_id own.id, channel_index null`.
  - `type ConvKey = "everyone" | string` (a node ID)
  - `convKeyOf(m: MessageRow, ownId: string): ConvKey` — SOS rows and channel rows → `"everyone"`; own sends → `to_node_id`; else `sender_node_id`.
  - `type Conversation = { key: ConvKey; last: MessageRow | null; unread: number }`
  - `buildConversations(rows: MessageRow[], ownId: string, lastRead: Record<string, string>): Conversation[]` — `"everyone"` first always; others newest `last.sent_at` first; rows touching a `deleted_` ID skipped; `unread` = rows with `sender_node_id !== ownId` and `sent_at > (lastRead[key] ?? "")`.
  - `dayLabel(iso: string, nowMs: number): string` — "Today", "Yesterday", else "18 Dec".
  - `type SosLine = { kind: "sos" | "received" | "coming" | "safe"; nodeId: string; at: string; sends: number; noResponse: boolean }`
  - `sosLines(rows: MessageRow[]): SosLine[]` (`sosLines.ts`) — rows of type `sos` in `sent_at` order, episodes per parsed hiker ID per spec §5.5: first `[SOS]` opens (line, `sends` counts every `[SOS]` in the episode), first `[RECEIVED]`, first `[COMING]`, then `[SAFE]` closes (line). `[RECEIVED]`/`[COMING]`/`[SAFE]` with no open episode add no line.
  - `sosLineText(l: SosLine, name: string, clock: string): string` — exact copy: `"⚠ <name> sent SOS"` (or `"⚠ <name> · no response, SOS sent"`), plus `" · N sends"` when `sends > 1`; `"Base got the SOS from <name>"`; `"Base is coming to <name>"`; `"<name> is safe"`; each + `" · <clock>"`.
  - `type SosNoticeState = Record<string, { open: boolean; atMs: number }>`
  - `sosNotice(s: SosNoticeState, p: ParsedSos, atMs: number, ownId: string): { state: SosNoticeState; notify: "start" | "safe" | null }` — ignores `p.nodeId === ownId`, kinds `received`/`coming`, and `atMs <= s[id].atMs` (replay). `sos` while not open → open + `"start"`; `sos` while open → update `atMs`, `null`; `safe` while open → close + `"safe"`.

- [ ] **Step 1: Write failing tests**
  - `incomingRow`: Everyone text → row with `channel_index 0`, `to_node_id null`; DM to us → `to_node_id` own ID, `channel_index null`; DM to another node → `null`; own echo → `null`; before pairing → `null`; `[SOS] … (!0000000b)` → `null`; channel 1 broadcast → `null`; no `rxTime` → uses `nowMs`.
  - `buildConversations`: empty rows → `[{ key: "everyone", last: null, unread: 0 }]`; a DM from B and a reply to B group under `"!0000000b"`; order by newest; unread counts only incoming after `lastRead`; an incoming SOS row raises Everyone's unread; a `deleted_!0000000c` row is skipped.
  - `dayLabel`: same day → "Today", previous day → "Yesterday", older → "18 Dec".
  - `sosLines`: SOS ×3, RECEIVED ×3, COMING, SAFE → 4 lines, first has `sends 3`; a second SOS after SAFE → new episode line; RECEIVED with no SOS → no line; no-response SOS → `noResponse true`.
  - `sosLineText`: `"⚠ Hiker 2 sent SOS · 3 sends · 3:41 pm"`, `"Hiker 2 is safe · 3:50 pm"`.
  - `sosNotice`: first SOS → `"start"`; repeat → `null`; SAFE → `"safe"`; replayed older SOS after SAFE → `null`; own SOS → `null`; RECEIVED → `null`.
- [ ] **Step 2: Run** the three test files — expect FAIL.
- [ ] **Step 3: Implement** the three modules.
- [ ] **Step 4: Run** `node --test tests/*.test.ts` — expect PASS.

---

### Task 4: Local storage for chat (phone only)

**Files:**
- Modify: `src/lib/sync/schema.ts` (append migration 4, new SQL constants)
- Modify: `src/lib/sync/db.ts` (`SyncDb` methods, `markMessagesDone`)
- Test: `tests/schema.test.ts`

**Interfaces:**
- Consumes: `MessageRow`, `Status`.
- Produces:
  - Migration 4: `ALTER TABLE messages ADD COLUMN status_sync TEXT NOT NULL DEFAULT 'none'`, `… ever_sent INTEGER NOT NULL DEFAULT 0`, `… hidden INTEGER NOT NULL DEFAULT 0`. (`hidden` replaces the spec's "Delete from this phone": the row is hidden, so a not-yet-uploaded row still uploads.)
  - `type LocalMessage = MessageRow & { ever_sent: number }` (exported from `src/lib/sync/db.ts`)
  - SQL constants (each tested): `INSERT_OWN_MESSAGE` (same columns as `INSERT_MESSAGE`, `sync = 'local'`), `MARK_HANDED` (`status 'sent'`, `ever_sent 1`, `sync` `'local'`→`'pending'`), `SET_OWN_STATUS` (params status, sender, packet; skips rows already `'delivered'`; sets `status_sync = 'pending'` when `sync = 'done'`), `REQUEUE_UNSENT` (`status 'pending'`, new `sent_at`, only `ever_sent = 0`), `HIDE_MESSAGE`, `CHAT_ROWS_SINCE` (all types, `hidden = 0`, `sent_at >= ?`, ascending, `LIMIT 2000`), `MARK_MESSAGE_DONE` (params uploaded status, sender, packet: `sync 'done'`, `status_sync = CASE WHEN status IS ? THEN status_sync ELSE 'pending' END`), `PENDING_STATUS_UPDATES` (`sync 'done' AND status_sync 'pending'`).
  - `SyncDb` additions: `chatRowsSince(iso): Promise<LocalMessage[]>`, `addOwnMessage(m: MessageRow): Promise<void>`, `markHanded(sender: string, packetId: number): Promise<void>`, `setOwnStatus(sender: string, packetId: number, status: Status): Promise<void>`, `requeueUnsent(sender: string, packetId: number, sentAt: string): Promise<void>`, `hideMessage(sender: string, packetId: number): Promise<void>`.
  - `markMessagesDone(rows)` uses `MARK_MESSAGE_DONE` with each row's uploaded `status`.
  - `SyncStore` methods from Task 5 implemented here: `pendingStatusUpdates()`, `markStatusDone(m)`, `parkStatus(m, error)` (sets `status_sync 'parked'`, `error`).

- [ ] **Step 1: Write failing tests** (in `tests/schema.test.ts`, `node:sqlite`, all migrations applied)
  - `an own message stays local until the Heltec takes it` — after `INSERT_OWN_MESSAGE`, `PENDING_MESSAGES` returns nothing; after `MARK_HANDED` it returns the row with `status 'sent'`.
  - `setOwnStatus after upload leaves a status update pending` — handed → `MARK_MESSAGE_DONE('sent')` → `SET_OWN_STATUS('delivered')` → `PENDING_STATUS_UPDATES` returns it.
  - `markMessagesDone with a stale status leaves a status update pending` — handed, status changed to `'delivered'` before `MARK_MESSAGE_DONE('sent')` → update pending; with matching status → none.
  - `setOwnStatus never downgrades delivered`.
  - `requeueUnsent only touches messages that never left the phone`.
  - `hidden rows drop out of CHAT_ROWS_SINCE but still upload`.
  - `migration 4 keeps existing SOS rows` — rows inserted with `INSERT_MESSAGE` before have `status_sync 'none'`, `ever_sent 0`, `hidden 0`.
- [ ] **Step 2: Run** `node --test tests/schema.test.ts` — expect FAIL.
- [ ] **Step 3: Implement** migration, constants and `db.ts` methods (all writes through the existing `write(...)` serialiser).
- [ ] **Step 4: Run** `node --test tests/*.test.ts` and `yarn typecheck` — expect PASS.

---

### Task 5: Upload status updates

**Files:**
- Modify: `src/lib/sync/uploader.ts`, `src/lib/sync/supabase.ts`
- Test: `tests/uploader.test.ts`

**Interfaces:**
- Consumes: Task 4 store methods.
- Produces:
  - `SyncStore`: `pendingStatusUpdates(): Promise<MessageRow[]>`, `markStatusDone(m: MessageRow): Promise<void>`, `parkStatus(m: MessageRow, error: string): Promise<void>`.
  - `Remote`: `updateMessageStatus(m: MessageRow): Promise<RemoteResult>` — Supabase: `.from("messages").update({ status: m.status }).eq("sender_node_id", m.sender_node_id).eq("packet_id", m.packet_id)`.
  - `runUpload`: new step directly after the messages step, same shape as the alert-resolve loop (`retry` stops the run, `done` → `markStatusDone`, else `parkStatus` + log).

- [ ] **Step 1: Write failing tests** (extend the fake store/remote in `tests/uploader.test.ts`)
  - `status updates go after message inserts and before alerts` — call order recorded by the fake remote.
  - `a status update that fails with a network error stops the run and stays pending`.
  - `a rejected status update (42501) is parked and the run goes on`.
- [ ] **Step 2: Run** `node --test tests/uploader.test.ts` — expect FAIL.
- [ ] **Step 3: Implement** the step and the remote method.
- [ ] **Step 4: Run** `node --test tests/*.test.ts` and `yarn typecheck` — expect PASS.

---

### Task 6: ChatContext and chat notifications

**Files:**
- Create: `src/context/ChatContext.tsx`, `src/lib/chat/notify.ts`
- Modify: `src/app/_layout.tsx` (wrap inside `OkCheckProvider`: `<ChatProvider>`), `src/components/ui/Icon.tsx` only if an icon is missing

**Interfaces:**
- Consumes: `useDevice()` (`status`, `info.nodeNum`, `pairing`, `sendToMesh`, `subscribe`), `useSync()` (`db`, `uploadNow`), `useNodes()` (`nodes`), `useAlerts().focusNode`, Tasks 1–5.
- Produces (`useChat()`):
  ```ts
  type ChatValue = {
    conversations: Conversation[];
    unreadTotal: number;
    rowsFor(key: ConvKey): LocalMessage[];   // ascending; Everyone includes sos rows
    sosLinesFor(): SosLine[];
    send(key: ConvKey, text: string): Promise<void>;
    resend(m: LocalMessage): Promise<void>;
    hide(m: LocalMessage): Promise<void>;
    markRead(key: ConvKey): void;
    waitMs: number;                          // >0 while the 5 s gap runs, ticks down
    quickReplies: string[];                  // QUICK_REPLIES[role]
    openThread: ConvKey | null; setOpenThread(k: ConvKey | null): void;
  };
  ```
  - `src/lib/chat/notify.ts`: `setupChatNotifications()` (Android channel `messages-v1`, name "Messages", importance HIGH, default sound, no alarm usage, no bypass DND), `showChatMessage(key: ConvKey, title: string, body: string)` (identifier `chat-<key>`, replaced by the newest, `data { kind: "chat", key }`), `showSosNotice(nodeId: string, title: string, body: string)` (identifier `chat-sos-<nodeId>`, `data { kind: "chat-sos", nodeId }`), `clearChat(key)`, `onChatTapped(cb: (d: { kind: "chat"; key: string } | { kind: "chat-sos"; nodeId: string }) => void): () => void` (default action only; also checks `getLastNotificationResponseAsync()` once at start).

Behaviour (spec §5.3, §5.4, §6.2, §6.3):
- Load `chatRowsSince(pairing.pairedAt)` on pairing change and after every write; read state from `app_state` key `chat-read:<pairedAt>` (JSON `Record<ConvKey, iso>`); SOS notice state from `chat-sos:<pairedAt>`.
- Subscribe: `textFrom` → `incomingRow` → `addMessage`; if new: reload, `uploadNow()`, and if `AppState.currentState !== "active"` and the thread isn't open, `showChatMessage` (title: name, or `"Everyone · <name>"`). SOS texts → `parseSos` → `sosNotice` (hiker role only) → `showSosNotice` with title `"SOS · <name> needs help"` / `"SOS · no response from <name>"` / body position or `"Position unknown"`; safe → title `"<name> is safe"`. Only when not active.
- `routingFrom` → own row by `packet_id === requestId` → `statusFromAck` → `setOwnStatus`.
- `send`: `checkText` must pass and `waitMs === 0`; `addOwnMessage` (`pending`, `sent_at` now, `newPacketId()`); if `status === "ready"`, `sendToMesh(encodeText({ wantAck: true, … }))` → `markHanded`; on throw leave pending. Start the 5 s gap.
- Outbox: when `status` becomes `"ready"`, send own `pending` rows oldest first, `SEND_GAP_MS` apart, stale ones → `setOwnStatus("failed")`; every 30 s while not ready, stale pending → failed.
- `resend`: `ever_sent === 0` → `requeueUnsent` then outbox send; else a new own message with the same text and key.
- Names: `longName` from `useNodes()`, else node ID. Own SOS lines use "You".
- `onChatTapped`: `"chat"` → `router.navigate("/chat/" + key)`; `"chat-sos"` → `focusNode(nodeId)`.
- Call `setupChatNotifications()` once on mount.

- [ ] **Step 1: Implement** `notify.ts` and `ChatContext.tsx` and wrap the provider.
- [ ] **Step 2: Run** `node --test tests/*.test.ts` and `yarn typecheck` — expect PASS (glue code: covered by Tasks 1–5 tests and the phone checklist).

---

### Task 7: Screens — conversation list, thread, person picker, tab dot

**Files:**
- Modify: `src/app/messages.tsx` (list), `src/app/_layout.tsx` (`<Tabs.Screen name="chat/[id]" options={{ href: null }} />`), `src/components/TabBar.tsx` (unread dot on the Chat tab when `unreadTotal > 0`, same look as the Log button's dot; `/chat/*` keeps the Chat tab highlighted)
- Create: `src/app/chat/[id].tsx` (thread), `src/components/chat/Avatar.tsx`, `src/components/chat/Bubble.tsx`, `src/components/chat/SosLine.tsx`, `src/components/chat/Composer.tsx`, `src/components/chat/PersonPicker.tsx`

**Interfaces:**
- Consumes: `useChat()` (Task 6), `useNodes()`, `nodeStatus`, `formatAgo`, `formatClock`, `isRelay`, `dayLabel`, `sosLineText`, `checkText`.
- Produces: nothing used later.

Layout and copy exactly as spec §5.1 sketches; points the spec leaves open are the builder's (§8). Fixed points:
- List: "Everyone" first with a group icon and "No messages yet" when empty; rows with avatar (short name, colour picked from the node ID by a fixed small palette), green dot when `nodeStatus(...) === "online"`, preview (`"You: "` prefix on own), time (`formatClock` today, `dayLabel` otherwise), blue unread pill. Floating round "+" bottom right above the tab bar → `PersonPicker`.
- Picker: `nodes` minus own and `deleted_`, with avatar, name, `formatAgo`, a "relay" label when `isRelay`. Tap → `/chat/<nodeId>`.
- Thread: header (back, avatar, name, "heard N min ago" or "Everyone · N devices"); day pills; own bubbles right in `colors.info` with white text, theirs white left; sender name above others' bubbles in Everyone; under own bubbles time + mark (clock, ✓, ✓✓, red !); red SOS lines centred (Everyone only), tap → `focusNode`; tap a red ! → choice "Send again" / "Delete from this phone" (→ `hide`).
- Composer: horizontal quick-reply chips; text box; send button disabled when `!checkText(text).canSend` or `waitMs > 0` (show seconds left); counter `"<bytes>/200"` when `showCounter`; hint text when present; keyboard avoidance.
- On focus: `setOpenThread(key)`, `markRead(key)`, `clearChat(key)`; on blur `setOpenThread(null)`.

- [ ] **Step 1: Implement** the screens and components.
- [ ] **Step 2: Run** `node --test tests/*.test.ts` and `yarn typecheck` — expect PASS.
- [ ] **Step 3: Build and open on the phones** with the run command from the brief (no native rebuild expected: no new packages). Expected: the Chat tab shows "Everyone" and the "+".

---

### Task 8: Phone checklist and brief

**Files:**
- Modify: `PROJECT_BRIEF.md` (Phase 6 section: "built 2026-12-…, to test on the phones"; phase status table row for 6)

- [ ] **Step 1: Give the user this checklist** (two phones, two Heltecs, base + hiker):
  1. Everyone: hiker → base and base → hiker; ✓ then ✓✓.
  2. Direct: both ways; ✓✓ only after the other Heltec answers.
  3. Other Heltec off: a direct message turns red ! → "Send again" works once it's back on; "Delete from this phone" hides it.
  4. Own Heltec off: write a message, switch on within 10 min → sends by itself; another left over 10 min → red !.
  5. Quick replies send in one tap; 5 s countdown blocks a second send.
  6. 200-byte cap: counter from 180, send off past 200; text starting `[SOS] ` refused.
  7. Phone locked: a new message notifies with the normal sound; tap opens the thread. App open: no pop-up, unread dot and counts.
  8. Hiker sends SOS: Everyone shows one SOS line counting sends, then base-got, base-coming and safe lines on both phones, and the hiker gets no notification for their own SOS. (The "SOS · <name> needs help" notification on another hiker's phone needs a third device; note it as untested if there isn't one.)
  9. Supabase: `messages` rows for chat with no duplicates; status updates arrive (`delivered`/`failed`).
  10. SOS, "Are you OK?" and Signal lost behave as before.
- [ ] **Step 2: Update the brief** with what was built and that it awaits the phone test.
- [ ] **Step 3: Final check** — `node --test tests/*.test.ts` and `yarn typecheck` PASS. Do not commit until the user asks.
