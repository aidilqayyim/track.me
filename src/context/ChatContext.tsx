// Chat (Phase 6): messages to everyone on channel 0 or to one person, with status marks, a 5 s
// gap between sends, messages that wait for the Heltec (up to 10 min), notifications while the
// app is off screen, and the SOS lines in "Everyone". Reads SOS rows; never sends SOS messages.
import { router, type Href } from "expo-router";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AppState } from "react-native";
import { useAlerts } from "@/context/AlertsContext";
import { useDevice } from "@/context/DeviceContext";
import { useNodes } from "@/context/NodesContext";
import { useSync } from "@/context/SyncContext";
import { EVERYONE, buildConversations, convKeyOf, type ConvKey, type Conversation } from "@/lib/chat/conversations";
import { incomingRow } from "@/lib/chat/incoming";
import { clearChat, onChatTapped, setupChatNotifications, showChatMessage, showSosNotice } from "@/lib/chat/notify";
import {
  QUICK_REPLIES,
  SEND_GAP_MS,
  checkText,
  isStale,
  newPacketId,
  statusFromAck,
} from "@/lib/chat/rules";
import { sosLines, sosNotice, type SosLine, type SosNoticeState } from "@/lib/chat/sosLines";
import { formatCoords } from "@/lib/mesh/nodes";
import { BROADCAST, encodeText, routingFrom, textFrom, type HeardRouting, type HeardText } from "@/lib/mesh/textMessage";
import { parseSos } from "@/lib/sos/text";
import type { LocalMessage } from "@/lib/sync/db";
import type { MessageRow } from "@/lib/sync/uploader";

type ChatValue = {
  conversations: Conversation[];
  unreadTotal: number;
  /** Oldest first. "Everyone" includes the SOS rows (drawn as lines, see sosLinesFor). */
  rowsFor(key: ConvKey): LocalMessage[];
  sosLinesFor(): SosLine[];
  send(key: ConvKey, text: string): Promise<void>;
  resend(m: LocalMessage): Promise<void>;
  hide(m: LocalMessage): Promise<void>;
  markRead(key: ConvKey): void;
  /** More than 0 while the 5 s gap after a send runs. */
  waitMs: number;
  quickReplies: string[];
  openThread: ConvKey | null;
  setOpenThread(k: ConvKey | null): void;
  /** Display name of a node: long name, short name, or its ID. */
  nameOf(nodeId: string): string;
};

const ChatContext = createContext<ChatValue | null>(null);

const TICK_MS = 30_000;
/** SOS rows are written by the SOS code; look again shortly after one is heard. */
const SOS_RELOAD_MS = 1500;
const nowIso = () => new Date().toISOString();
const numOf = (nodeId: string) => parseInt(nodeId.slice(1), 16) >>> 0;
const toNumOf = (m: MessageRow) => (m.to_node_id === null ? BROADCAST : numOf(m.to_node_id));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function ChatProvider({ children }: { children: ReactNode }) {
  const { status, info, pairing, sendToMesh, subscribe } = useDevice();
  const { db, uploadNow } = useSync();
  const { nodes } = useNodes();
  const { focusNode } = useAlerts();

  const role = pairing?.role ?? null;
  const pairedAt = pairing?.pairedAt ?? null;
  const ownId = pairing?.nodeId ?? null;

  const [rows, setRows] = useState<LocalMessage[]>([]);
  const [lastRead, setLastRead] = useState<Record<string, string>>({});
  const [nextSendAt, setNextSendAt] = useState(0);
  const [nowMs, setNowMs] = useState(Date.now);
  const [openThread, setOpenThread] = useState<ConvKey | null>(null);

  const ctx = useRef({ role, pairedAt, ownId, ownNum: info.nodeNum, status });
  ctx.current = { role, pairedAt, ownId, ownNum: info.nodeNum, status };
  const rowsRef = useRef<LocalMessage[]>([]);
  const lastReadRef = useRef<Record<string, string>>({});
  const sosRef = useRef<SosNoticeState>({});
  const nextSendAtRef = useRef(0);
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;
  const chain = useRef<Promise<void>>(Promise.resolve());
  const outboxBusy = useRef(false);
  const sosReloadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const nameOf = useCallback((nodeId: string) => {
    const n = nodesRef.current.find((x) => x.nodeId === nodeId);
    return n?.longName || n?.shortName || nodeId;
  }, []);

  const readKey = (pa: string) => `chat-read:${pa}`;
  const sosKey = (pa: string) => `chat-sos:${pa}`;

  const reload = useCallback(async () => {
    const pa = ctx.current.pairedAt;
    if (!pa) {
      rowsRef.current = [];
      setRows([]);
      return;
    }
    const next = await (await db).chatRowsSince(pa);
    if (ctx.current.pairedAt !== pa) return;
    rowsRef.current = next;
    setRows(next);
  }, [db]);

  // A new pairing starts an empty chat: load this pairing's rows, read times and SOS notices.
  useEffect(() => {
    rowsRef.current = [];
    setRows([]);
    lastReadRef.current = {};
    setLastRead({});
    sosRef.current = {};
    if (!pairedAt) return;
    setupChatNotifications();
    let cancelled = false;
    (async () => {
      const d = await db;
      const read = JSON.parse((await d.getState(readKey(pairedAt))) ?? "{}") as Record<string, string>;
      const sos = JSON.parse((await d.getState(sosKey(pairedAt))) ?? "{}") as SosNoticeState;
      if (cancelled) return;
      lastReadRef.current = read;
      setLastRead(read);
      sosRef.current = sos;
      await reload();
    })().catch((e) => console.warn("[chat] load", e));
    return () => {
      cancelled = true;
    };
  }, [pairedAt, db, reload]);

  const saveState = useCallback(
    (key: (pa: string) => string, value: unknown) => {
      const pa = ctx.current.pairedAt;
      if (!pa) return;
      void db.then((d) => d.setState(key(pa), JSON.stringify(value))).catch((e) => console.warn("[chat] save", e));
    },
    [db],
  );

  const markRead = useCallback(
    (key: ConvKey) => {
      const own = ctx.current.ownId;
      if (!own) return;
      // The newest row in it, or now: a device clock slightly ahead must not leave it unread.
      let newest = nowIso();
      for (const r of rowsRef.current) if (convKeyOf(r, own) === key && r.sent_at > newest) newest = r.sent_at;
      if (lastReadRef.current[key] === newest) return;
      const next = { ...lastReadRef.current, [key]: newest };
      lastReadRef.current = next;
      setLastRead(next);
      saveState(readKey, next);
      void clearChat(key);
    },
    [saveState],
  );

  const startGap = () => {
    const at = Date.now() + SEND_GAP_MS;
    nextSendAtRef.current = at;
    setNextSendAt(at);
    setNowMs(Date.now());
  };

  /** Hands one waiting message to the Heltec. False if it couldn't (it stays waiting). */
  const transmit = useCallback(
    async (m: MessageRow): Promise<boolean> => {
      try {
        await sendToMesh(encodeText({ text: m.text, packetId: m.packet_id, to: toNumOf(m), wantAck: true }));
      } catch {
        return false;
      }
      await (await db).markHanded(m.sender_node_id, m.packet_id);
      uploadNow();
      return true;
    },
    [sendToMesh, db, uploadNow],
  );

  /** Sends what's waiting (oldest first, 5 s apart) and fails what waited 10 min or more. */
  const runOutbox = useCallback(async () => {
    const c = ctx.current;
    if (outboxBusy.current || !c.ownId || !c.pairedAt) return;
    outboxBusy.current = true;
    try {
      const d = await db;
      const waiting = await d.ownWaiting(c.ownId, c.pairedAt);
      for (const m of waiting) {
        if (isStale(m.sent_at, Date.now())) {
          await d.setOwnStatus(m.sender_node_id, m.packet_id, "failed");
          continue;
        }
        if (ctx.current.status !== "ready") continue;
        const wait = nextSendAtRef.current - Date.now();
        if (wait > 0) await sleep(wait);
        if (ctx.current.status !== "ready") continue;
        if (await transmit(m)) startGap();
      }
      await reload();
    } catch (e) {
      console.warn("[chat] outbox", e);
    } finally {
      outboxBusy.current = false;
    }
  }, [db, transmit, reload]);

  // Reconnected: send what waited. Every 30 s: same, and fail anything 10 min old.
  useEffect(() => {
    if (status === "ready") void runOutbox();
  }, [status, runOutbox]);
  useEffect(() => {
    const id = setInterval(() => {
      void runOutbox();
      void reload().catch(() => {});
    }, TICK_MS);
    return () => clearInterval(id);
  }, [runOutbox, reload]);

  // The countdown after a send.
  useEffect(() => {
    if (nextSendAt <= Date.now()) return;
    const id = setInterval(() => {
      setNowMs(Date.now());
      if (Date.now() >= nextSendAtRef.current) clearInterval(id);
    }, 250);
    return () => clearInterval(id);
  }, [nextSendAt]);

  const send = useCallback(
    async (key: ConvKey, text: string) => {
      const c = ctx.current;
      const body = text.trim();
      if (!c.ownId || !checkText(body).canSend || Date.now() < nextSendAtRef.current) return;
      const m: MessageRow = {
        packet_id: newPacketId(),
        sender_node_id: c.ownId,
        to_node_id: key === EVERYONE ? null : key,
        channel_index: key === EVERYONE ? 0 : null,
        message_type: "chat",
        text: body,
        status: "pending",
        sent_at: nowIso(),
        received_at: null,
      };
      startGap();
      const d = await db;
      await d.addOwnMessage(m);
      await reload();
      if (ctx.current.status === "ready" && (await transmit(m))) await reload();
    },
    [db, reload, transmit],
  );

  const resend = useCallback(
    async (m: LocalMessage) => {
      const own = ctx.current.ownId;
      if (!own) return;
      if (m.ever_sent === 0) {
        await (await db).requeueUnsent(m.sender_node_id, m.packet_id, nowIso());
        await reload();
        await runOutbox();
      } else {
        await send(convKeyOf(m, own), m.text);
      }
    },
    [db, reload, runOutbox, send],
  );

  const hide = useCallback(
    async (m: LocalMessage) => {
      await (await db).hideMessage(m.sender_node_id, m.packet_id);
      await reload();
    },
    [db, reload],
  );

  const onText = useCallback(
    (t: HeardText) => {
      const c = ctx.current;
      if (!c.ownId || c.ownNum === undefined || !c.pairedAt) return;
      const active = AppState.currentState === "active";
      const p = parseSos(t.text);
      if (p) {
        // The SOS code stores it; show its line soon. Hikers also get a notice.
        if (sosReloadTimer.current) clearTimeout(sosReloadTimer.current);
        sosReloadTimer.current = setTimeout(() => void reload().catch(() => {}), SOS_RELOAD_MS);
        if (c.role !== "hiker" || t.to >>> 0 !== BROADCAST || t.channel !== 0) return;
        const atMs = t.rxTime ? t.rxTime * 1000 : Date.now();
        if (atMs < Date.parse(c.pairedAt)) return;
        const r = sosNotice(sosRef.current, p, atMs, c.ownId);
        if (r.state !== sosRef.current) {
          sosRef.current = r.state;
          saveState(sosKey, r.state);
        }
        if (!r.notify || active) return;
        const name = nameOf(p.nodeId);
        if (r.notify === "start") {
          const title = p.noResponse ? `SOS · no response from ${name}` : `SOS · ${name} needs help`;
          const body = p.lat !== undefined && p.lon !== undefined ? formatCoords(p.lat, p.lon) : "Position unknown";
          void showSosNotice(p.nodeId, title, body);
        } else {
          void showSosNotice(p.nodeId, `${name} is safe`, "Their SOS has ended.");
        }
        return;
      }
      const row = incomingRow(t, { id: c.ownId, num: c.ownNum }, Date.parse(c.pairedAt), Date.now());
      if (!row) return;
      chain.current = chain.current
        .then(async () => {
          const isNew = await (await db).addMessage(row);
          if (!isNew) return;
          await reload();
          uploadNow();
          if (AppState.currentState === "active") return;
          const key = convKeyOf(row, c.ownId!);
          const name = nameOf(row.sender_node_id);
          void showChatMessage(key, key === EVERYONE ? `Everyone · ${name}` : name, row.text);
        })
        .catch((e) => console.warn("[chat] receive", e));
    },
    [db, reload, uploadNow, saveState, nameOf],
  );

  // Looked up in SQLite, not the on-screen list: the ack can come before the list reloads.
  const onRouting = useCallback(
    (r: HeardRouting) => {
      const own = ctx.current.ownId;
      if (!own) return;
      chain.current = chain.current
        .then(async () => {
          const d = await db;
          const m = await d.getOwnMessage(own, r.requestId);
          if (!m || m.message_type !== "chat") return;
          const next = statusFromAck(m.status, toNumOf(m), r);
          if (!next) return;
          await d.setAckStatus(m.sender_node_id, m.packet_id, next);
          await reload();
          uploadNow();
        })
        .catch((e) => console.warn("[chat] ack", e));
    },
    [db, reload, uploadNow],
  );

  useEffect(
    () =>
      subscribe((msg) => {
        const t = textFrom(msg);
        if (t) return onText(t);
        const r = routingFrom(msg);
        if (r) onRouting(r);
      }),
    [subscribe, onText, onRouting],
  );

  // An open thread on screen counts as read as messages arrive.
  useEffect(() => {
    if (openThread && AppState.currentState === "active") markRead(openThread);
  }, [rows, openThread, markRead]);

  useEffect(
    () =>
      onChatTapped((t) => {
        if (t.kind === "chat") router.navigate(`/messages/${t.key}` as Href);
        else focusNode(t.nodeId);
      }),
    [focusNode],
  );

  const conversations = useMemo(
    () => (ownId ? buildConversations(rows, ownId, lastRead) : buildConversations([], "", {})),
    [rows, ownId, lastRead],
  );
  const unreadTotal = conversations.reduce((n, c) => n + c.unread, 0);

  const rowsFor = useCallback(
    (key: ConvKey) => (ownId ? rows.filter((r) => convKeyOf(r, ownId) === key) : []),
    [rows, ownId],
  );
  const sosLinesFor = useCallback(() => sosLines(rows), [rows]);

  const value = useMemo<ChatValue>(
    () => ({
      conversations,
      unreadTotal,
      rowsFor,
      sosLinesFor,
      send,
      resend,
      hide,
      markRead,
      waitMs: Math.max(0, nextSendAt - nowMs),
      quickReplies: role ? QUICK_REPLIES[role] : [],
      openThread,
      setOpenThread,
      nameOf,
    }),
    [conversations, unreadTotal, rowsFor, sosLinesFor, send, resend, hide, markRead, nextSendAt, nowMs, role, openThread, nameOf],
  );
  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}

export function useChat(): ChatValue {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error("useChat must be used inside ChatProvider");
  return ctx;
}
