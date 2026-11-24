# Track.Me: database SQL (Supabase / PostgreSQL)

> Status: written from section 4 of `PROJECT_BRIEF.md`. The user ran it in their Supabase project on 2026-11-15, so the live database matches this file. Don't run it again on that project. Make any change as new SQL, and update this file and section 4 of the brief to match.
> Run it in the Supabase dashboard's SQL Editor, one section at a time and in order, so any error is easy to locate. Run sections 1 to 5 in one sitting. Section 1 already locks the tables, and section 5 opens exactly what the app needs.
> Revised 2026-11-15: the `sessions` table was removed, and all fixes from the code review were applied (see "Review fixes" below).

## Contents

0. [Review notes: choices beyond the brief](#0-review-notes-choices-beyond-the-brief)
1. [Tables](#1-tables)
2. [Indexes](#2-indexes)
3. [Functions and triggers](#3-functions-and-triggers)
4. [Views](#4-views)
5. [Row-level security and grants](#5-row-level-security-and-grants)
6. [Realtime](#6-realtime)
7. [Upload queue rules (for the app)](#7-upload-queue-rules-for-the-app)
8. [Test script](#8-test-script-reports-pass-or-fail-rolls-back)
9. [Deleting and purging](#9-deleting-and-purging)

## 0. Review notes: choices beyond the brief

The brief settles the columns and the foreign key rules. The SQL also needed the details below, which the brief doesn't state. Please check them.

| # | Choice | Why |
|---|---|---|
| 1 | Chat filtering happens on the phone. The phone remembers when it paired with its device and asks only for messages newer than that, using `chat_for(node, since)`. Passing no time returns all history, for the base. | Matches the "since pairing" rule. A new pairing starts with an empty chat, and old SOS or alert messages never show on a new trip. |
| 2 | `role` is on `nodes` and may be empty. It is set at pairing. Relay devices, which have no app, keep it empty. | A relay never pairs with a phone, so it never gets a role. |
| 3 | Nodes are written only through `upsert_node()`, never by direct insert or update. | Supabase's upsert can try to rewrite the primary key, which would clash with the column permissions. The function also refuses `deleted_` IDs, and it only changes `last_heard_at` when it is given a real time. |
| 4 | `last_heard_at` updates automatically whenever a position or message from that node is stored. It never moves backwards or into the future. | Keeps the signal-loss alert data correct without the app having to remember. |
| 5 | Dedupe keys: positions use `(node_id, packet_id, recorded_at)`, messages use `(sender_node_id, packet_id)`, alerts use `(node_id, raised_at)`. | Makes every offline-queue retry harmless. Meshtastic packet IDs are 32-bit and can repeat after a reboot, so positions also include the GPS time, which is identical for every phone that hears the same packet. |
| 6 | Times are always sent by the app. `positions.received_at` and `alerts.raised_at` have no default. | A default would record the upload time instead of the real time, which would corrupt `last_heard_at` and the alert history. |
| 7 | Alerts can be uploaded already resolved. The base usually raises and resolves alerts while offline, then uploads both at once. Two bases may each raise their own alert for the same silence. | The offline queue would otherwise fail forever. |
| 8 | Deleting a node also resolves its open alerts. Deleting a node that is already `deleted_...` does nothing. | Stops a deleted device's alert from staying open forever, and prevents `deleted_deleted_...`. |
| 9 | Check constraints: roles, message types and statuses limited to the brief's values; latitude and longitude in range; battery 0 to 101 (Meshtastic reports 101 when powered externally); message text at most 237 bytes. | Rejects bad data on insert. 237 bytes is the upper bound of a Meshtastic payload, and some firmware allows slightly less, so the app caps text at 200 bytes. |
| 10 | Permissions: the app (anon key) can read and insert. It can update only specific columns (set message status, resolve an alert). It can never delete. | Matches the brief's "insert and read but not delete", using table-level and column-level permissions plus RLS. |
| 11 | Policies also grant to `authenticated`. | Ready if you add Supabase Auth later, with no change needed now. |
| 12 | Realtime is enabled on all four tables (section 6). | Lets online phones receive new rows live. The brief's tech stack lists Supabase real-time sync. |

Known limitation (as in the brief): with open anon access, anyone holding the app's key can read every row, including direct messages, and can rename nodes, set message status or resolve alerts. The "since pairing" filter only decides what the screen shows, so real protection needs Supabase Auth.

### Review fixes (2026-11-15)

| Fixed | What changed |
|---|---|
| `last_heard_at` corrupted by `upsert_node` | `least(NULL, now())` returns `now()` in Postgres, so a node update without a time made a silent hiker look "just heard". Now a missing time leaves `last_heard_at` unchanged. |
| Alerts failed in the offline queue | New dedupe key `(node_id, raised_at)`. Already-resolved alerts can be inserted. `raised_at` must be sent. The one-open-alert-per-node rule was dropped, because it made retries fail. |
| Test script showed nothing | Rewritten as one block that checks each result and ends with "ALL TESTS PASSED". |
| Message status lost on duplicate uploads | Status changes are now a separate update (section 7). |
| Purge steps deleted other hikers' data | References are now cleared, not deleted (section 9). |
| One bad row blocked a whole batch | Upload queue rules added (section 7). |
| Smaller items | View grants revoked before granting, tables locked from section 1, packet ID collisions, `chat_for` with no time, open alerts on deleted nodes, an index on `alerts(node_id)`, and delete notes. |

## 1. Tables

Each table is locked (RLS on, no access for the app) as soon as it is created. Section 5 opens exactly what the app needs.

```sql
-- ============================================================
-- 1. TABLES
-- ============================================================

-- One row per physical device
create table public.nodes (
  node_id        text primary key,                       -- e.g. '!a1b2c3d4'
  node_num       bigint not null,                        -- numeric form of the ID
  long_name      text,                                   -- shown on the map and in chats
  short_name     text check (short_name is null or char_length(short_name) <= 4),
  role           text check (role is null or role in ('hiker', 'base')),  -- set at pairing; null for relays
  hw_model       text,                                   -- e.g. 'HELTEC_V4'
  battery_level  int  check (battery_level is null or battery_level between 0 and 101),
  last_heard_at  timestamptz,                            -- drives the signal-loss alert
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- One row per received position
create table public.positions (
  id            bigint generated always as identity primary key,
  node_id       text not null
                references public.nodes (node_id) on update cascade on delete restrict,
  packet_id     bigint not null,                         -- Meshtastic packet ID
  latitude      double precision not null check (latitude  between -90  and 90),
  longitude     double precision not null check (longitude between -180 and 180),
  altitude_m    real,
  ground_speed  real check (ground_speed is null or ground_speed >= 0),
  satellites    int  check (satellites   is null or satellites   >= 0),
  recorded_at   timestamptz not null,                    -- GPS time on the device
  received_at   timestamptz not null,                    -- when a phone got it (always sent by the app)
  uploaded_by   text
                references public.nodes (node_id) on update cascade on delete restrict,
  hop_count     int  check (hop_count is null or hop_count >= 0),
  snr           real,
  rssi          int,
  constraint positions_dedupe unique (node_id, packet_id, recorded_at)
);

-- One row per message
create table public.messages (
  id              bigint generated always as identity primary key,
  packet_id       bigint not null,                       -- known before sending: the app sets it
  sender_node_id  text not null
                  references public.nodes (node_id) on update cascade on delete restrict,
  to_node_id      text                                   -- null = channel message
                  references public.nodes (node_id) on update cascade on delete restrict,
  channel_index   int check (channel_index is null or channel_index between 0 and 7),  -- 0 = the shared channel
  message_type    text not null default 'chat'
                  check (message_type in ('chat', 'alert', 'sos')),
  text            text not null check (octet_length(text) between 1 and 237),         -- app caps at 200
  status          text check (status is null or status in ('pending', 'sent', 'delivered', 'failed')),
  sent_at         timestamptz not null,                  -- see section 7 for which clock
  received_at     timestamptz,
  uploaded_by     text
                  references public.nodes (node_id) on update cascade on delete restrict,
  constraint messages_dedupe unique (sender_node_id, packet_id),
  constraint messages_has_target check (to_node_id is not null or channel_index is not null)
);

-- Signal-loss events
create table public.alerts (
  id                 bigint generated always as identity primary key,
  node_id            text not null                       -- the silent node
                     references public.nodes (node_id) on update cascade on delete restrict,
  raised_at          timestamptz not null,               -- always sent by the app
  resolved_at        timestamptz,
  threshold_minutes  int not null default 10 check (threshold_minutes > 0),
  raised_by          text                                -- the base's node
                     references public.nodes (node_id) on update cascade on delete restrict,
  constraint alerts_dedupe unique (node_id, raised_at),
  constraint alerts_resolve_after_raise check (resolved_at is null or resolved_at >= raised_at)
);

-- Lock every table straight away (Supabase grants everything to anon by default)
alter table public.nodes     enable row level security;
alter table public.positions enable row level security;
alter table public.messages  enable row level security;
alter table public.alerts    enable row level security;

revoke all on table public.nodes, public.positions, public.messages, public.alerts
  from anon, authenticated;
```

## 2. Indexes

```sql
-- ============================================================
-- 2. INDEXES
-- ============================================================

-- nodes: a live device's number is unique (deleted copies may repeat it)
create unique index nodes_node_num_live
  on public.nodes (node_num)
  where not starts_with(node_id, 'deleted_');

-- positions: trail and latest position per node, and cascade on rename
-- (node_id lookups are also covered by the positions_dedupe constraint)
create index positions_node_recorded on public.positions (node_id, recorded_at desc);
create index positions_recorded      on public.positions (recorded_at);
create index positions_uploaded_by   on public.positions (uploaded_by);

-- messages: "since pairing" chat, direct-message threads, channel threads, cascade on rename
create index messages_sent         on public.messages (sent_at);
create index messages_sender_sent  on public.messages (sender_node_id, sent_at);
create index messages_to_sent      on public.messages (to_node_id, sent_at) where to_node_id is not null;
create index messages_channel_sent on public.messages (channel_index, sent_at) where to_node_id is null;
create index messages_uploaded_by  on public.messages (uploaded_by);

-- alerts: open alerts, history by time, cascade on rename
-- (node_id lookups are also covered by the alerts_dedupe constraint)
create index alerts_open      on public.alerts (node_id) where resolved_at is null;
create index alerts_raised    on public.alerts (raised_at);
create index alerts_raised_by on public.alerts (raised_by);
```

## 3. Functions and triggers

```sql
-- ============================================================
-- 3. FUNCTIONS AND TRIGGERS
-- ============================================================

-- 3.1 Keep nodes.updated_at current
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger nodes_set_updated_at
  before update on public.nodes
  for each row execute function public.set_updated_at();


-- 3.2 "Delete" a node = rename it to deleted_<id> (children follow via ON UPDATE CASCADE)
create or replace function public.handle_node_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_new_id text;
  v_n      int := 1;
begin
  -- Already deleted: do nothing (no deleted_deleted_...)
  if starts_with(old.node_id, 'deleted_') then
    raise notice 'Node % is already deleted; nothing changed.', old.node_id;
    return null;
  end if;

  -- Pick deleted_<id>, adding _2, _3 ... only on collision
  v_new_id := 'deleted_' || old.node_id;
  while exists (select 1 from public.nodes where node_id = v_new_id) loop
    v_n := v_n + 1;
    v_new_id := 'deleted_' || old.node_id || '_' || v_n;
  end loop;

  -- Close the device's open alerts, then rename everywhere
  update public.alerts
     set resolved_at = greatest(now(), raised_at)
   where node_id = old.node_id
     and resolved_at is null;

  update public.nodes
     set node_id = v_new_id
   where node_id = old.node_id;

  return null;  -- cancel the real delete
end;
$$;

create trigger nodes_soft_delete
  before delete on public.nodes
  for each row execute function public.handle_node_delete();


-- 3.3 Bump nodes.last_heard_at when a position or message arrives
--     Trigger arguments: (node column, preferred time column, fallback time column)
--     Never moves backwards, never into the future.
create or replace function public.bump_last_heard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row  jsonb       := to_jsonb(new);
  v_node text        := v_row ->> tg_argv[0];
  v_at   timestamptz := coalesce((v_row ->> tg_argv[1])::timestamptz,
                                 (v_row ->> tg_argv[2])::timestamptz);
begin
  if v_at is not null then
    v_at := least(v_at, now());
    update public.nodes
       set last_heard_at = v_at
     where node_id = v_node
       and (last_heard_at is null or last_heard_at < v_at);
  end if;
  return null;
end;
$$;

create trigger positions_bump_last_heard
  after insert on public.positions
  for each row execute function public.bump_last_heard('node_id', 'received_at', 'recorded_at');

create trigger messages_bump_last_heard
  after insert on public.messages
  for each row execute function public.bump_last_heard('sender_node_id', 'received_at', 'sent_at');


-- 3.4 The only way the app writes nodes: insert or update by node ID
--     Empty (null) arguments keep the stored value.
--     IMPORTANT: a null p_last_heard_at must NOT become now() (least(NULL, now()) = now()).
create or replace function public.upsert_node(
  p_node_id       text,
  p_node_num      bigint,
  p_long_name     text        default null,
  p_short_name    text        default null,
  p_role          text        default null,
  p_hw_model      text        default null,
  p_battery_level int         default null,
  p_last_heard_at timestamptz default null
)
returns public.nodes
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_heard timestamptz := case when p_last_heard_at is null then null
                              else least(p_last_heard_at, now()) end;
  v_row   public.nodes;
begin
  if p_node_id is null or starts_with(p_node_id, 'deleted_') then
    raise exception 'Invalid node ID: %', p_node_id;
  end if;

  insert into public.nodes as n
         (node_id, node_num, long_name, short_name, role, hw_model, battery_level, last_heard_at)
  values (p_node_id, p_node_num, p_long_name, p_short_name, p_role, p_hw_model, p_battery_level, v_heard)
  on conflict (node_id) do update
     set node_num      = excluded.node_num,
         long_name     = coalesce(excluded.long_name,     n.long_name),
         short_name    = coalesce(excluded.short_name,    n.short_name),
         role          = coalesce(excluded.role,          n.role),
         hw_model      = coalesce(excluded.hw_model,      n.hw_model),
         battery_level = coalesce(excluded.battery_level, n.battery_level),
         last_heard_at = greatest(n.last_heard_at, excluded.last_heard_at)  -- greatest ignores nulls
  returning * into v_row;

  return v_row;
end;
$$;

-- Callable by the app roles (Supabase also grants EXECUTE to anon by default)
grant execute on function public.upsert_node(text, bigint, text, text, text, text, int, timestamptz)
  to anon, authenticated;


-- 3.5 Chat for one device since a point in time
--     The phone passes its pairing time. Pass null for all history (the base's history view).
--     Returns: messages this node sent, direct messages to this node, and channel messages.
create or replace function public.chat_for(p_node_id text, p_since timestamptz default null)
returns setof public.messages
language sql
stable
set search_path = ''
as $$
  select m.*
    from public.messages m
   where m.sent_at >= coalesce(p_since, '-infinity'::timestamptz)
     and (m.sender_node_id = p_node_id
          or m.to_node_id = p_node_id
          or m.to_node_id is null)
   order by m.sent_at;
$$;

grant execute on function public.chat_for(text, timestamptz) to anon, authenticated;
```

From the app, call them like this:

```ts
// Pairing: register the device and its role (no time passed, so last_heard_at is untouched)
await supabase.rpc('upsert_node', { p_node_id: '!a1b2c3d4', p_node_num: 2712847316, p_role: 'hiker', p_battery_level: 87 });

// Messages screen: chat since this phone paired with its device
await supabase.rpc('chat_for', { p_node_id: '!a1b2c3d4', p_since: pairedAt });

// Base history view: everything
await supabase.rpc('chat_for', { p_node_id: '!a1b2c3d4' });
```

## 4. Views

```sql
-- ============================================================
-- 4. VIEWS  (security_invoker = RLS of the caller applies)
-- ============================================================

-- Every live device with its status (the Nodes screen)
create view public.live_nodes
with (security_invoker = true) as
select
  n.node_id,
  n.long_name,
  n.short_name,
  n.role,
  n.battery_level,
  n.last_heard_at,
  floor(extract(epoch from (now() - n.last_heard_at)) / 60)::int as minutes_since_heard
from public.nodes n
where not starts_with(n.node_id, 'deleted_');

-- Latest position of every live device (the live map)
create view public.latest_positions
with (security_invoker = true) as
select distinct on (p.node_id)
  p.node_id,
  n.long_name,
  n.short_name,
  n.role,
  p.latitude,
  p.longitude,
  p.altitude_m,
  p.recorded_at,
  p.received_at,
  n.battery_level,
  n.last_heard_at
from public.positions p
join public.nodes n on n.node_id = p.node_id
where not starts_with(p.node_id, 'deleted_')
order by p.node_id, p.recorded_at desc;

-- Unresolved signal-loss alerts on live devices
create view public.open_alerts
with (security_invoker = true) as
select
  a.id            as alert_id,
  a.node_id,
  n.long_name,
  a.raised_at,
  a.threshold_minutes,
  a.raised_by,
  n.last_heard_at
from public.alerts a
join public.nodes n on n.node_id = a.node_id
where a.resolved_at is null
  and not starts_with(a.node_id, 'deleted_');
```

## 5. Row-level security and grants

RLS was already turned on and all access revoked in section 1. This section opens only what the app needs.

```sql
-- ============================================================
-- 5. ROW-LEVEL SECURITY AND GRANTS
-- ============================================================

-- Table-level: read everywhere; insert everywhere except nodes (use upsert_node)
grant select on table public.nodes, public.positions, public.messages, public.alerts
  to anon, authenticated;
grant insert on table public.positions, public.messages, public.alerts
  to anon, authenticated;

-- Column-level updates only
grant update (status, received_at) on public.messages to anon, authenticated;  -- delivery status
grant update (resolved_at)         on public.alerts   to anon, authenticated;  -- resolve alert
-- No DELETE is granted to the app on any table.

-- Views: remove Supabase's default grants, then allow reading only
revoke all on public.live_nodes, public.latest_positions, public.open_alerts
  from anon, authenticated;
grant select on public.live_nodes, public.latest_positions, public.open_alerts
  to anon, authenticated;

-- ---------- Policies ----------

-- nodes: read only (writes go through upsert_node)
create policy nodes_select on public.nodes
  for select to anon, authenticated using (true);

-- positions: read and insert
create policy positions_select on public.positions
  for select to anon, authenticated using (true);
create policy positions_insert on public.positions
  for insert to anon, authenticated
  with check (not starts_with(node_id, 'deleted_'));

-- messages: read, insert, update status
create policy messages_select on public.messages
  for select to anon, authenticated using (true);
create policy messages_insert on public.messages
  for insert to anon, authenticated
  with check (not starts_with(sender_node_id, 'deleted_'));
create policy messages_update on public.messages
  for update to anon, authenticated
  using (true) with check (true);

-- alerts: read, insert (open or already resolved), resolve open alerts
create policy alerts_select on public.alerts
  for select to anon, authenticated using (true);
create policy alerts_insert on public.alerts
  for insert to anon, authenticated
  with check (not starts_with(node_id, 'deleted_'));
create policy alerts_update on public.alerts
  for update to anon, authenticated
  using (resolved_at is null)
  with check (true);
```

## 6. Realtime

The brief's tech stack uses Supabase for real-time sync. This lets online phones receive new rows live. Realtime respects the RLS policies above.

```sql
-- ============================================================
-- 6. REALTIME
-- ============================================================
alter publication supabase_realtime
  add table public.nodes, public.positions, public.messages, public.alerts;
```

## 7. Upload queue rules (for the app)

There is no SQL to run here. The Phase 4 upload queue must follow these rules so that no upload gets stuck forever.

### Order

1. Nodes first, through `upsert_node`. Include every node a pending row refers to: senders, recipients (`to_node_id`), uploaders (`uploaded_by`) and bases (`raised_by`). Don't pass `p_last_heard_at` unless you really heard the node at that time.
2. Then positions, messages and alerts.

### Shape of each row

- Never send `id`. The database generates it, and sending one is an error.
- Always send `received_at` for positions and `raised_at` for alerts. There are no defaults.
- Every row in one batch must have the same keys. supabase-js fills missing keys with null.
- `messages.packet_id` is required, so the app sets the packet ID itself when sending a message.

### Inserting without duplicates

```ts
await supabase.from('positions').upsert(rows, { onConflict: 'node_id,packet_id,recorded_at', ignoreDuplicates: true });
await supabase.from('messages').upsert(rows,  { onConflict: 'sender_node_id,packet_id',      ignoreDuplicates: true });
await supabase.from('alerts').upsert(rows,    { onConflict: 'node_id,raised_at',             ignoreDuplicates: true });
```

### Changes after insert

"Ignore duplicates" never overwrites an existing row, so if another phone already uploaded a message, a later upload carrying `delivered` or `failed` would be silently dropped. Send status and resolve changes as their own update:

```ts
await supabase.from('messages').update({ status: 'delivered' }).eq('sender_node_id', s).eq('packet_id', p);
await supabase.from('alerts').update({ resolved_at: t }).eq('node_id', n).eq('raised_at', r);
```

### When a batch fails

One bad row fails the whole batch. Split it and retry rows one by one, then act on the error code:

| Error code | Meaning | What the queue does |
|---|---|---|
| `23505` | Duplicate | Treat as done |
| `23503` | A referenced node doesn't exist | Upsert the missing node, then retry |
| `23514`, `22xxx` | Bad value (check constraint or format), e.g. empty text, position with no GPS fix, battery out of range | Park the row permanently and log it |
| `42501` | Blocked by RLS (e.g. a `deleted_` node) | Park the row permanently and log it |
| Network or 5xx | Temporary | Retry later with backoff |

### Clocks

- `sent_at` is the sending phone's time when the message was sent. For a message heard over LoRa, use the packet's receive time from the device. Devices take their time from GPS or the paired phone, so clocks should agree within seconds.
- `chat_for(node, since)` compares `sent_at` with the phone's own pairing time. A message sent a few seconds before pairing might be hidden, which is acceptable.

## 8. Test script (reports pass or fail, rolls back)

Run this after sections 1 to 5. It is one block: each check stops with an error if it fails, and the last line raises "ALL TESTS PASSED" on purpose. Raising an error rolls everything back, so no test data is left behind.

The SQL Editor shows an error either way:

- `ALL TESTS PASSED (everything rolled back)` means everything worked.
- Any other message names the check that failed.

The editor may ask you to confirm a "destructive operation" because of the `delete`. Confirm it: the delete is rolled back with everything else.

```sql
do $$
declare
  v_heard timestamptz := now() - interval '5 minutes';
  v_count int;
begin
  -- Two devices
  perform public.upsert_node('!test0001', 1, 'Hiker 01', 'H01',  'hiker', 'HELTEC_V4', 90);
  perform public.upsert_node('!test0002', 2, 'Base',     'BASE', 'base',  'HELTEC_V4', 95);

  -- 1. upsert_node without a time must NOT set last_heard_at (review bug)
  assert (select last_heard_at from public.nodes where node_id = '!test0001') is null,
    'FAIL 1: upsert_node set last_heard_at without being given a time';

  -- 2. role stored
  assert (select role from public.nodes where node_id = '!test0001') = 'hiker',
    'FAIL 2: role not stored';

  -- 3. a position bumps last_heard_at to its received time
  insert into public.positions (node_id, packet_id, latitude, longitude, recorded_at, received_at, uploaded_by)
  values ('!test0001', 1001, 3.1390, 101.6869, v_heard - interval '10 seconds', v_heard, '!test0002');
  assert (select last_heard_at from public.nodes where node_id = '!test0001') = v_heard,
    'FAIL 3: last_heard_at not bumped by a position';

  -- 4. a duplicate upload is ignored
  insert into public.positions (node_id, packet_id, latitude, longitude, recorded_at, received_at)
  values ('!test0001', 1001, 3.1390, 101.6869, v_heard - interval '10 seconds', v_heard)
  on conflict do nothing;
  select count(*) into v_count from public.positions where node_id = '!test0001';
  assert v_count = 1, 'FAIL 4: duplicate position was stored twice';

  -- 5. chat_for hides messages from before pairing, and returns everything with no time
  insert into public.messages (sender_node_id, channel_index, packet_id, text, sent_at)
  values ('!test0001', 0, 2000, 'Old trip message', now() - interval '2 days');
  insert into public.messages (sender_node_id, to_node_id, packet_id, text, sent_at)
  values ('!test0001', '!test0002', 2001, 'At checkpoint', now());
  select count(*) into v_count from public.chat_for('!test0002', now() - interval '1 hour');
  assert v_count = 1, 'FAIL 5a: chat_for did not hide the old message';
  select count(*) into v_count from public.chat_for('!test0002');
  assert v_count = 2, 'FAIL 5b: chat_for with no time did not return all history';

  -- 6. an alert uploaded already resolved is accepted, and its retry is ignored
  insert into public.alerts (node_id, raised_at, resolved_at, raised_by)
  values ('!test0001', v_heard - interval '20 minutes', v_heard, '!test0002');
  insert into public.alerts (node_id, raised_at, resolved_at, raised_by)
  values ('!test0001', v_heard - interval '20 minutes', v_heard, '!test0002')
  on conflict do nothing;
  select count(*) into v_count from public.alerts where node_id = '!test0001';
  assert v_count = 1, 'FAIL 6: alert retry was stored twice';

  -- 7. an open alert, then "delete" the hiker: rename everywhere and close the alert
  insert into public.alerts (node_id, raised_at, raised_by)
  values ('!test0001', v_heard + interval '1 minute', '!test0002');

  delete from public.nodes where node_id = '!test0001';

  assert exists (select 1 from public.nodes where node_id = 'deleted_!test0001'),
    'FAIL 7a: node was not renamed';
  assert not exists (select 1 from public.nodes where node_id = '!test0001'),
    'FAIL 7b: old node ID still exists';
  assert (select count(*) from public.positions where node_id = 'deleted_!test0001') = 1,
    'FAIL 7c: positions did not follow the rename';
  assert (select count(*) from public.messages where sender_node_id = 'deleted_!test0001') = 2,
    'FAIL 7d: messages did not follow the rename';
  assert not exists (select 1 from public.alerts where node_id = 'deleted_!test0001' and resolved_at is null),
    'FAIL 7e: open alert was not closed by the delete';

  -- 8. deleting an already-deleted node does nothing
  delete from public.nodes where node_id = 'deleted_!test0001';
  assert exists (select 1 from public.nodes where node_id = 'deleted_!test0001'),
    'FAIL 8: an already-deleted node was removed';

  raise exception 'ALL TESTS PASSED (everything rolled back)';
end;
$$;
```

## 9. Deleting and purging

### Normal delete

Deleting a node, from SQL or the Table Editor, reports success, but by design the row stays under its new `deleted_<id>` name with all its history. `TRUNCATE` (dashboard only) bypasses the trigger entirely, so don't use it on `nodes`.

### Purging on purpose

Because of the soft-delete trigger and `RESTRICT`, a node can't be removed normally. To really purge one (for example old test data), do it from the dashboard, and only clear references from other devices' rows instead of deleting them:

```sql
begin;
alter table public.nodes disable trigger nodes_soft_delete;

-- Rows that are about this node: delete them
delete from public.positions where node_id        = 'deleted_!test0001';
delete from public.messages  where sender_node_id = 'deleted_!test0001';
delete from public.messages  where to_node_id     = 'deleted_!test0001';  -- direct messages to it
delete from public.alerts    where node_id        = 'deleted_!test0001';

-- Rows about OTHER devices that only mention this node: keep them, clear the reference
update public.positions set uploaded_by = null where uploaded_by = 'deleted_!test0001';
update public.messages  set uploaded_by = null where uploaded_by = 'deleted_!test0001';
update public.alerts    set raised_by   = null where raised_by   = 'deleted_!test0001';

delete from public.nodes where node_id = 'deleted_!test0001';

alter table public.nodes enable trigger nodes_soft_delete;
commit;
```

Replace `deleted_!test0001` with the node you're purging.

## 10. Storage: offline maps (added 2026-11-24, Phase 3)

Run this once in the SQL editor. It's new, so it doesn't clash with sections 1 to 6.

A public bucket `maps` holds the offline map files (PMTiles extract, style, fonts, sprites) under one folder per area, for example `upm/`. Public means anyone can **read** a file by its URL, which the app needs in order to download without an account. There's no insert, update or delete policy for `anon` or `authenticated`, so the app can't change the bucket. Only you upload, through the dashboard.

```sql
insert into storage.buckets (id, name, public, file_size_limit)
values ('maps', 'maps', true, 52428800)  -- 50 MB per file
on conflict (id) do nothing;
```

Rules:

- Map data only. Never put a channel key, the channel QR or personal data here.
- The app reads `maps/<area>/manifest.json`, then every file it lists. Upload the whole area folder with the same relative paths.
