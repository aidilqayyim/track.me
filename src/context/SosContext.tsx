// Emergency (SOS), Phase 5b-4. Hiker: the Map's emergency button sends "[SOS]" on channel 0
// every 30 s with the latest position until "I'm safe". Base: siren, red box and notification;
// it answers each SOS by itself ("[RECEIVED]", or "[COMING]" once "I'm coming" is tapped).
// Every SOS message sent or heard is stored and uploaded as a `messages` row of type `sos`.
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
import { clearSos, onSosDismissed, showSos } from "@/lib/alerts/notify";
import { idsToClearOnShow } from "@/lib/alerts/presentation";
import { startSiren, stopSiren } from "@/lib/alerts/siren";
import { BROADCAST, encodeChannelText, textFrom } from "@/lib/mesh/textMessage";
import { formatCoords, type MeshNode } from "@/lib/mesh/nodes";
import {
  dueToResend,
  markComing,
  noteSent,
  onBaseReply,
  onSafeHeard,
  onSosHeard,
  replyFor,
  startSos,
  type BaseSos,
  type BaseSosState,
  type HikerSos,
} from "@/lib/sos/state";
import { parseSos, sosText, type ParsedSos } from "@/lib/sos/text";

const HIKER_KEY = "sos";
const BASE_KEY = "sosBase";
const TICK_MS = 5_000;
/** A reply heard this long before the SOS started still counts (the two clocks differ a little). */
const CLOCK_SLACK_MS = 60_000;
const EMPTY: BaseSosState = { open: {}, safeAt: {} };
export const PREVIEW_ID = "preview";

type SosValue = {
  /** Hiker: the SOS this phone is sending, or null. */
  mine: HikerSos | null;
  /** Hiker: the last send couldn't reach the Heltec. */
  sendFailed: boolean;
  /** Hiker: starts the SOS. False if the first send couldn't reach the Heltec (it keeps retrying). */
  sendSos(): Promise<boolean>;
  /** Hiker: sends "[SAFE]" and ends the SOS. False if it couldn't be sent. */
  imSafe(): Promise<boolean>;
  /** Base: open SOSes, oldest first. */
  open: BaseSos[];
  /** Base: SOSes in the box (not yet dismissed). Includes the dev preview. */
  dialog: BaseSos[];
  dismiss(): void;
  reopenDialog(): void;
  /** Base: sends "[COMING]". False if it couldn't be sent. */
  imComing(nodeId: string): Promise<boolean>;
  showOnMap(nodeId: string): void;
  /** Dev only: opens the box with a sample SOS. */
  preview(): void;
};

const SosContext = createContext<SosValue | null>(null);

const iso = (ms: number) => new Date(ms).toISOString();
const randomId = () => Math.floor(Math.random() * 0xfffffffe) + 1;

export function SosProvider({ children }: { children: ReactNode }) {
  const { subscribe, sendToMesh, pairing } = useDevice();
  const { db, uploadNow } = useSync();
  const { nodes, myNodeNum } = useNodes();
  const { addLog, focusNode } = useAlerts();

  const role = pairing?.role ?? null;
  const pairedAt = pairing?.pairedAt;

  const [mine, setMine] = useState<HikerSos | null>(null);
  const [sendFailed, setSendFailed] = useState(false);
  const [base, setBase] = useState<BaseSosState>(EMPTY);
  const [dialogIds, setDialogIds] = useState<string[]>([]);
  const [previewing, setPreviewing] = useState(false);
  const [appActive, setAppActive] = useState(AppState.currentState === "active");

  const mineRef = useRef<HikerSos | null>(null);
  const baseRef = useRef<BaseSosState>(EMPTY);
  const loadedRef = useRef(false);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const nodesRef = useRef<MeshNode[]>(nodes);
  nodesRef.current = nodes;
  const ctx = useRef({ role, pairedAt, ownId: pairing?.nodeId, myNodeNum });
  ctx.current = { role, pairedAt, ownId: pairing?.nodeId, myNodeNum };

  const nameOf = (nodeId: string) => {
    const n = nodesRef.current.find((x) => x.nodeId === nodeId);
    return n?.longName || n?.shortName || nodeId;
  };

  const save = useCallback(
    (key: string, value: unknown) => {
      const pa = ctx.current.pairedAt;
      void db
        .then((d) => d.setState(key, JSON.stringify({ pairedAt: pa, value })))
        .catch((e) => console.warn("[sos] save", e));
    },
    [db],
  );
  const setMineSaved = useCallback(
    (next: HikerSos | null) => {
      mineRef.current = next;
      setMine(next);
      save(HIKER_KEY, next);
    },
    [save],
  );
  const setBaseSaved = useCallback(
    (next: BaseSosState) => {
      baseRef.current = next;
      setBase(next);
      save(BASE_KEY, next);
    },
    [save],
  );

  // Load this pairing's SOS state.
  useEffect(() => {
    loadedRef.current = false;
    mineRef.current = null;
    baseRef.current = EMPTY;
    setMine(null);
    setBase(EMPTY);
    setDialogIds([]);
    setSendFailed(false);
    if (!pairedAt || !role) return;
    let cancelled = false;
    (async () => {
      const d = await db;
      const read = async <T,>(key: string): Promise<T | null> => {
        try {
          const s = JSON.parse((await d.getState(key)) ?? "null") as { pairedAt: string; value: T } | null;
          return s?.pairedAt === pairedAt ? s.value : null;
        } catch {
          return null;
        }
      };
      const m = role === "hiker" ? await read<HikerSos>(HIKER_KEY) : null;
      const b = role === "base" ? await read<BaseSosState>(BASE_KEY) : null;
      if (cancelled) return;
      mineRef.current = m;
      setMine(m);
      baseRef.current = b ?? EMPTY;
      setBase(b ?? EMPTY);
      loadedRef.current = true;
    })().catch((e) => console.warn("[sos] load", e));
    return () => {
      cancelled = true;
    };
  }, [role, pairedAt, db]);

  /** Sends an SOS message on channel 0 and queues its row. False if the Heltec can't be reached. */
  const send = useCallback(
    async (text: string): Promise<boolean> => {
      const packetId = randomId();
      try {
        await sendToMesh(encodeChannelText(text, packetId));
      } catch {
        return false;
      }
      const own = ctx.current.ownId;
      if (own) {
        const d = await db;
        await d.addMessage({
          packet_id: packetId,
          sender_node_id: own,
          to_node_id: null,
          channel_index: 0,
          message_type: "sos",
          text,
          status: "sent",
          sent_at: new Date().toISOString(),
          received_at: null,
        });
        uploadNow();
      }
      return true;
    },
    [sendToMesh, db, uploadNow],
  );

  const ownSos = () => {
    const c = ctx.current;
    const me = nodesRef.current.find((n) => n.nodeNum === c.myNodeNum);
    const fix = me?.lat !== undefined && me.lon !== undefined ? { lat: me.lat, lon: me.lon } : undefined;
    return sosText("sos", { name: me?.longName || me?.shortName || c.ownId || "", nodeId: c.ownId ?? "" }, fix);
  };

  // ---------- Hiker ----------

  const sendSos = useCallback(async () => {
    const c = ctx.current;
    if (c.role !== "hiker" || !c.ownId || mineRef.current) return true;
    const ok = await send(ownSos());
    const now = Date.now();
    setMineSaved(startSos(now));
    setSendFailed(!ok);
    addLog({ at: iso(now), kind: "sos-sent", nodeId: c.ownId, minutes: 0, threshold: 0 });
    return ok;
  }, [send, setMineSaved, addLog]);

  const imSafe = useCallback(async () => {
    const c = ctx.current;
    if (!mineRef.current || !c.ownId) return true;
    const ok = await send(sosText("safe", { name: nameOf(c.ownId), nodeId: c.ownId }));
    if (!ok) return false;
    setMineSaved(null);
    setSendFailed(false);
    addLog({ at: iso(Date.now()), kind: "sos-safe", nodeId: c.ownId, minutes: 0, threshold: 0 });
    return true;
  }, [send, setMineSaved, addLog]);

  // Resend every 30 s with the latest position, until "I'm safe".
  useEffect(() => {
    if (role !== "hiker") return;
    let busy = false;
    const id = setInterval(() => {
      const now = Date.now();
      if (busy || !dueToResend(mineRef.current, now)) return;
      busy = true;
      void send(ownSos())
        .then((ok) => {
          if (mineRef.current) setMineSaved(noteSent(mineRef.current, now));
          setSendFailed(!ok);
        })
        .finally(() => {
          busy = false;
        });
    }, TICK_MS);
    return () => clearInterval(id);
  }, [role, send, setMineSaved]);

  // ---------- Base ----------

  const handleBase = useCallback(
    async (p: ParsedSos, fromId: string, atMs: number) => {
      // Only the hiker itself can send its SOS or say it's safe.
      if (fromId !== p.nodeId) return;
      if (p.kind === "sos") {
        const fix = p.lat !== undefined && p.lon !== undefined ? { lat: p.lat, lon: p.lon } : undefined;
        const r = onSosHeard(baseRef.current, p.nodeId, atMs, fix);
        if (r.state === baseRef.current) return;
        setBaseSaved(r.state);
        const entry = r.state.open[p.nodeId];
        if (r.isNew) {
          addLog({ at: iso(atMs), kind: "sos", nodeId: p.nodeId, minutes: 0, threshold: 0 });
          setDialogIds((cur) => (cur.includes(p.nodeId) ? cur : [...cur, p.nodeId]));
          const where = entry.lat !== undefined && entry.lon !== undefined ? ` at ${formatCoords(entry.lat, entry.lon)}` : "";
          void showSos(p.nodeId, `SOS from ${nameOf(p.nodeId)}`, `${nameOf(p.nodeId)} needs help${where}.`);
        }
        // Answer every SOS, so the hiker learns it got through even if an answer is lost.
        await send(sosText(replyFor(entry), { name: nameOf(p.nodeId), nodeId: p.nodeId }));
      } else if (p.kind === "safe") {
        const r = onSafeHeard(baseRef.current, p.nodeId, atMs);
        setBaseSaved(r.state);
        if (r.wasOpen) {
          addLog({ at: iso(atMs), kind: "safe", nodeId: p.nodeId, minutes: 0, threshold: 0 });
          setDialogIds((cur) => cur.filter((id) => id !== p.nodeId));
          void clearSos(p.nodeId);
        }
      }
    },
    [send, setBaseSaved, addLog],
  );

  const handleHiker = useCallback(
    (p: ParsedSos, atMs: number) => {
      const c = ctx.current;
      const cur = mineRef.current;
      if (!cur || p.nodeId !== c.ownId || (p.kind !== "received" && p.kind !== "coming")) return;
      if (atMs < cur.startedMs - CLOCK_SLACK_MS) return;
      const next = onBaseReply(cur, p.kind);
      if (next === cur || !next || !c.ownId) return;
      setMineSaved(next);
      addLog({
        at: iso(atMs),
        kind: p.kind === "received" ? "sos-reached" : "sos-coming",
        nodeId: c.ownId,
        minutes: 0,
        threshold: 0,
      });
    },
    [setMineSaved, addLog],
  );

  // Every SOS message heard on channel 0 since pairing: stored once (replays are ignored),
  // uploaded, then handled by the role.
  useEffect(
    () =>
      subscribe((msg) => {
        const t = textFrom(msg);
        if (!t || t.channel !== 0 || t.to !== BROADCAST) return;
        const p = parseSos(t.text);
        const c = ctx.current;
        if (!p || !c.pairedAt || !c.ownId || !loadedRef.current) return;
        const atMs = t.rxTime ? t.rxTime * 1000 : Date.now();
        if (atMs < Date.parse(c.pairedAt)) return;
        chain.current = chain.current
          .then(async () => {
            const d = await db;
            const isNew = await d.addMessage({
              packet_id: t.packetId,
              sender_node_id: t.fromId,
              to_node_id: null,
              channel_index: 0,
              message_type: "sos",
              text: t.text,
              status: null,
              sent_at: iso(atMs),
              received_at: iso(atMs),
            });
            if (!isNew) return;
            uploadNow();
            if (c.role === "base") await handleBase(p, t.fromId, atMs);
            else if (c.role === "hiker") handleHiker(p, atMs);
          })
          .catch((e) => console.warn("[sos]", e));
      }),
    [subscribe, db, uploadNow, handleBase, handleHiker],
  );

  const imComing = useCallback(
    async (nodeId: string) => {
      if (nodeId === PREVIEW_ID) {
        setPreviewing(false);
        return true;
      }
      const ok = await send(sosText("coming", { name: nameOf(nodeId), nodeId }));
      if (!ok) return false;
      const was = baseRef.current.open[nodeId]?.coming;
      setBaseSaved(markComing(baseRef.current, nodeId));
      if (!was) addLog({ at: iso(Date.now()), kind: "coming", nodeId, minutes: 0, threshold: 0 });
      return true;
    },
    [send, setBaseSaved, addLog],
  );

  // Dismiss on the notification closes that hiker's box too.
  useEffect(() => {
    if (role !== "base") return;
    return onSosDismissed((nodeId) => setDialogIds((cur) => cur.filter((id) => id !== nodeId)));
  }, [role]);

  const open = useMemo(() => Object.values(base.open).sort((a, b) => a.firstMs - b.firstMs), [base]);
  const dialog = useMemo(() => {
    const shown = open.filter((e) => dialogIds.includes(e.nodeId));
    if (!previewing) return shown;
    const now = Date.now();
    return [
      ...shown,
      { nodeId: PREVIEW_ID, firstMs: now - 90_000, lastMs: now, lat: 2.9926, lon: 101.7072, coming: false, sends: 4 },
    ];
  }, [open, dialogIds, previewing]);

  // The siren loops while the box is open and the app is on screen. Coming on screen clears the
  // open SOSes' notifications first, so their alarm sound stops before the siren starts.
  const dialogIdsRef = useRef<string[]>([]);
  dialogIdsRef.current = dialogIds;
  useEffect(() => {
    let wasActive = AppState.currentState === "active";
    const sub = AppState.addEventListener("change", (s) => {
      const active = s === "active";
      for (const id of idsToClearOnShow(wasActive, active, dialogIdsRef.current)) void clearSos(id);
      wasActive = active;
      setAppActive(active);
    });
    return () => sub.remove();
  }, []);
  const sirenOn = dialog.length > 0 && appActive;
  useEffect(() => {
    if (sirenOn) startSiren("sos");
    else stopSiren("sos");
  }, [sirenOn]);
  useEffect(() => () => stopSiren("sos"), []);

  const dismiss = useCallback(() => {
    setDialogIds([]);
    setPreviewing(false);
  }, []);
  const reopenDialog = useCallback(() => setDialogIds(open.map((e) => e.nodeId)), [open]);
  const showOnMap = useCallback(
    (nodeId: string) => {
      setDialogIds([]);
      setPreviewing(false);
      if (nodeId !== PREVIEW_ID) focusNode(nodeId);
    },
    [focusNode],
  );
  const preview = useCallback(() => setPreviewing(true), []);

  const value = useMemo<SosValue>(
    () => ({ mine, sendFailed, sendSos, imSafe, open, dialog, dismiss, reopenDialog, imComing, showOnMap, preview }),
    [mine, sendFailed, sendSos, imSafe, open, dialog, dismiss, reopenDialog, imComing, showOnMap, preview],
  );
  return <SosContext.Provider value={value}>{children}</SosContext.Provider>;
}

export function useSos(): SosValue {
  const ctx = useContext(SosContext);
  if (!ctx) throw new Error("useSos must be used inside SosProvider");
  return ctx;
}
