// Signal-loss alert on the base phone (Phase 5b-2). Watches every node that has sent a position
// since pairing, writes the Map's Log, raises and resolves `alerts` rows, and drives the
// siren, the dialog and the notification. The Log itself is on both phones: hikers' SOS lines
// (5b-4) go in it too.
import { router } from "expo-router";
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
import { useDevice } from "@/context/DeviceContext";
import { useNodes } from "@/context/NodesContext";
import { useSync } from "@/context/SyncContext";
import { countUnread, type LogEntry } from "@/lib/alerts/logText";
import { clearSignalLoss, onSignalLossDismissed, setupAlertNotifications, showSignalLoss } from "@/lib/alerts/notify";
import { boxNotice } from "@/lib/alerts/presentation";
import { startSiren, stopSiren } from "@/lib/alerts/siren";
import {
  canCheck,
  checkSilence,
  notePosition,
  resolvedAtFor,
  unwatch,
  type Stage,
  type WatchEvent,
  type WatchResult,
  type WatchState,
} from "@/lib/alerts/watch";
import { formatCoords, type MeshNode } from "@/lib/mesh/nodes";
import { rowsFromRadio } from "@/lib/sync/rows";

const CHECK_MS = 15_000;
const STATE_KEY = "watch";
const SEEN_KEY = "logSeen";
const PREVIEW_MAP_MS = 30_000;

/** How the Map flags a node: silent ("Reconnecting…"), lost ("Signal Lost") or an open SOS. */
export type FlagStage = Exclude<Stage, "ok"> | "sos";

export type OpenAlert = {
  nodeId: string;
  raisedAt: string;
  thresholdMinutes: number;
  /** A sample shown by the dev-only Preview button. Never saved. */
  preview?: boolean;
};

const PREVIEW_ID = "preview";

type AlertsValue = {
  /** True on the base phone only. */
  enabled: boolean;
  /** Newest first, since pairing. */
  log: LogEntry[];
  watch: WatchState;
  openAlerts: OpenAlert[];
  /** Alerts in the dialog (not yet dismissed). */
  dialog: OpenAlert[];
  dismiss(): void;
  reopenDialog(): void;
  /** Closes the dialog, switches to the Map and centres on the node. */
  showOnMap(nodeId: string): void;
  /** Base: the hiker has checked in. Closes its alert and drops it until it sends a position. */
  stopWatching(nodeId: string): void;
  /** Dev only: opens the alert with sample data, without saving anything. */
  preview(): void;
  /** Dev only: draws a node on the Map as silent or lost for 30 s. False if no node has a position. */
  previewMap(stage: FlagStage): boolean;
  /** The node the Map preview is drawing, if any. */
  mapPreview: { nodeId: string; stage: FlagStage } | null;
  /** Silent and alert lines the base hasn't seen in the Log yet. */
  unread: number;
  /** The Log is open: everything in it is seen. */
  markLogRead(): void;
  /** Adds a Log line (SOS, 5b-4) and refreshes the Log. */
  addLog(e: Omit<LogEntry, "id">): void;
  /** Switches to the Map and centres on the node. */
  focusNode(nodeId: string): void;
  /** The Map centres on and selects this node when `seq` changes. */
  focus: { nodeId: string; seq: number } | null;
};

const AlertsContext = createContext<AlertsValue | null>(null);

const iso = (ms: number) => new Date(ms).toISOString();
const timeOf = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export function AlertsProvider({ children }: { children: ReactNode }) {
  const { subscribe, status, pairing } = useDevice();
  const { db, uploadNow } = useSync();
  const { nodes } = useNodes();

  const isBase = pairing?.role === "base";
  const pairedAt = pairing?.pairedAt;

  const [watch, setWatch] = useState<WatchState>({});
  const [log, setLog] = useState<LogEntry[]>([]);
  const [openAlerts, setOpenAlerts] = useState<OpenAlert[]>([]);
  const [dialogIds, setDialogIds] = useState<string[]>([]);
  const [previewing, setPreviewing] = useState(false);
  const [mapPreview, setMapPreview] = useState<AlertsValue["mapPreview"]>(null);
  const [seenId, setSeenId] = useState(0);
  const [focus, setFocus] = useState<{ nodeId: string; seq: number } | null>(null);
  const [appActive, setAppActive] = useState(AppState.currentState === "active");

  const watchRef = useRef<WatchState>({});
  const openAlertsRef = useRef<OpenAlert[]>([]);
  openAlertsRef.current = openAlerts;
  const loadedRef = useRef(false);
  const readySince = useRef<number | null>(null);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const nodesRef = useRef<MeshNode[]>(nodes);
  nodesRef.current = nodes;
  const ctx = useRef({ isBase, pairedAt, ownId: pairing?.nodeId, threshold: pairing?.thresholdMinutes ?? 10 });
  ctx.current = { isBase, pairedAt, ownId: pairing?.nodeId, threshold: pairing?.thresholdMinutes ?? 10 };

  useEffect(() => {
    // Base: signal-loss and SOS. Hiker: "Are you OK?" (5b-5).
    if (pairing) setupAlertNotifications();
  }, [pairing]);

  // Load the saved watch, open alerts and Log for this pairing.
  useEffect(() => {
    loadedRef.current = false;
    watchRef.current = {};
    setWatch({});
    setLog([]);
    setOpenAlerts([]);
    setDialogIds([]);
    setSeenId(0);
    if (!pairedAt) return;
    let cancelled = false;
    (async () => {
      const d = await db;
      let state: WatchState = {};
      try {
        const saved = JSON.parse((await d.getState(STATE_KEY)) ?? "null") as { pairedAt: string; state: WatchState } | null;
        if (isBase && saved?.pairedAt === pairedAt) state = saved.state;
      } catch {
        // Start fresh.
      }
      let seen = 0;
      try {
        const s = JSON.parse((await d.getState(SEEN_KEY)) ?? "null") as { pairedAt: string; id: number } | null;
        if (s?.pairedAt === pairedAt) seen = s.id;
      } catch {
        // Nothing seen yet.
      }
      const opens = isBase ? (await d.openAlerts()).filter((a) => a.raised_at >= pairedAt) : [];
      const entries = await d.logSince(pairedAt);
      if (cancelled) return;
      watchRef.current = state;
      setWatch(state);
      setOpenAlerts(opens.map((a) => ({ nodeId: a.node_id, raisedAt: a.raised_at, thresholdMinutes: a.threshold_minutes })));
      setLog(entries);
      setSeenId(seen);
      loadedRef.current = true;
    })().catch((e) => console.warn("[alerts] load", e));
    return () => {
      cancelled = true;
    };
  }, [isBase, pairedAt, db]);

  const nameOf = (nodeId: string) => {
    const n = nodesRef.current.find((x) => x.nodeId === nodeId);
    return n?.longName || n?.shortName || nodeId;
  };
  // The text of each open box's notification, posted when the app is (or goes) off screen.
  const noticeText = useRef<Record<string, { title: string; body: string }>>({});
  const openNotice = (nodeId: string, title: string, body: string) => {
    noticeText.current[nodeId] = { title, body };
    const active = AppState.currentState === "active";
    if (boxNotice("open", active, active, true) === "show") void showSignalLoss(nodeId, title, body);
  };

  // Saves the Log lines and alerts for some events, in order.
  const handle = useCallback(
    (events: WatchEvent[]) => {
      chain.current = chain.current
        .then(async () => {
          const c = ctx.current;
          if (!c.pairedAt || !c.ownId) return;
          const d = await db;
          for (const e of events) {
            if (e.kind === "silent") {
              await d.addLog({ at: iso(e.atMs), kind: "silent", nodeId: e.nodeId, minutes: e.minutes, threshold: e.threshold });
            } else if (e.kind === "raised") {
              const raisedAt = iso(e.atMs);
              await d.addLog({ at: raisedAt, kind: "raised", nodeId: e.nodeId, minutes: e.threshold, threshold: e.threshold });
              await d.raiseAlert({
                node_id: e.nodeId,
                raised_at: raisedAt,
                resolved_at: null,
                threshold_minutes: e.threshold,
                raised_by: c.ownId,
              });
              setOpenAlerts((cur) => [...cur.filter((a) => a.nodeId !== e.nodeId), { nodeId: e.nodeId, raisedAt, thresholdMinutes: e.threshold }]);
              setDialogIds((cur) => (cur.includes(e.nodeId) ? cur : [...cur, e.nodeId]));
              const n = nodesRef.current.find((x) => x.nodeId === e.nodeId);
              const where = n?.lat !== undefined && n.lon !== undefined ? ` at ${formatCoords(n.lat, n.lon)}` : "";
              openNotice(
                e.nodeId,
                `${nameOf(e.nodeId)} has gone silent`,
                `No position for ${e.threshold} min. Last heard ${timeOf(e.lastPositionMs)}${where}.`,
              );
            } else {
              await d.addLog({ at: iso(e.atMs), kind: "heard", nodeId: e.nodeId, minutes: e.silentMinutes, threshold: c.threshold });
              if (e.alertRaisedMs !== undefined) {
                await d.resolveAlert(e.nodeId, iso(e.alertRaisedMs), iso(resolvedAtFor(e.alertRaisedMs, e.atMs)));
                setOpenAlerts((cur) => cur.filter((a) => a.nodeId !== e.nodeId));
                setDialogIds((cur) => cur.filter((id) => id !== e.nodeId));
                void clearSignalLoss(e.nodeId);
              }
            }
          }
          setLog(await d.logSince(c.pairedAt));
          uploadNow();
        })
        .catch((e) => console.warn("[alerts]", e));
    },
    [db, uploadNow],
  );

  const apply = useCallback(
    (r: WatchResult) => {
      if (r.state !== watchRef.current) {
        watchRef.current = r.state;
        setWatch(r.state);
        const pairedAtNow = ctx.current.pairedAt;
        void db
          .then((d) => d.setState(STATE_KEY, JSON.stringify({ pairedAt: pairedAtNow, state: r.state })))
          .catch((e) => console.warn("[alerts] save", e));
      }
      if (r.events.length > 0) handle(r.events);
    },
    [db, handle],
  );

  // Every position from another node, heard since pairing.
  useEffect(
    () =>
      subscribe((msg) => {
        const c = ctx.current;
        if (!c.isBase || !c.pairedAt || !loadedRef.current) return;
        const pos = rowsFromRadio(msg, Date.now()).position;
        if (!pos || pos.node_id === c.ownId) return;
        const at = Date.parse(pos.received_at);
        if (at < Date.parse(c.pairedAt)) return;
        apply(notePosition(watchRef.current, pos.node_id, at));
      }),
    [subscribe, apply],
  );

  // Only check while the base's own Heltec is connected, starting a minute after it connects.
  useEffect(() => {
    if (status === "ready") readySince.current ??= Date.now();
    else readySince.current = null;
  }, [status]);

  useEffect(() => {
    if (!isBase) return;
    const id = setInterval(() => {
      if (!loadedRef.current || !canCheck(readySince.current, Date.now())) return;
      apply(checkSilence(watchRef.current, Date.now(), ctx.current.threshold));
    }, CHECK_MS);
    return () => clearInterval(id);
  }, [isBase, apply]);

  // The siren loops while the box is open and the app is on screen; off screen, the notification
  // rings instead (boxNotice). Leaving the screen with a box open posts its notification, and
  // coming back clears it before the siren starts, so the two never sound together.
  useEffect(() => {
    let wasActive = AppState.currentState === "active";
    const sub = AppState.addEventListener("change", (s) => {
      const active = s === "active";
      for (const id of boxIdsRef.current) {
        const notice = boxNotice("change", wasActive, active, true);
        if (notice === "clear") void clearSignalLoss(id);
        if (notice === "show") {
          const t = noticeText.current[id] ?? { title: `${nameOf(id)} has gone silent`, body: "Open Track.Me to see the alert." };
          void showSignalLoss(id, t.title, t.body);
        }
      }
      wasActive = active;
      setAppActive(active);
    });
    return () => sub.remove();
  }, []);
  const sirenOn = (dialogIds.length > 0 || previewing) && appActive;
  useEffect(() => {
    if (sirenOn) startSiren("signal-loss");
    else stopSiren("signal-loss");
  }, [sirenOn]);
  useEffect(() => () => stopSiren("signal-loss"), []);

  const addLog = useCallback(
    (e: Omit<LogEntry, "id">) => {
      chain.current = chain.current
        .then(async () => {
          const pa = ctx.current.pairedAt;
          if (!pa) return;
          const d = await db;
          await d.addLog(e);
          setLog(await d.logSince(pa));
        })
        .catch((err) => console.warn("[alerts] log", err));
    },
    [db],
  );

  const focusNode = useCallback((nodeId: string) => {
    router.navigate("/");
    setFocus((f) => ({ nodeId, seq: (f?.seq ?? 0) + 1 }));
  }, []);

  const dismiss = useCallback(() => {
    setDialogIds([]);
    setPreviewing(false);
  }, []);
  const preview = useCallback(() => {
    setPreviewing(true);
    noticeText.current[PREVIEW_ID] = { title: "Hiker A has gone silent (preview)", body: "No position for 10 min." };
  }, []);

  const previewTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previewMap = useCallback((stage: FlagStage) => {
    const placed = nodesRef.current.filter((n) => n.lat !== undefined && n.lon !== undefined);
    const n = placed.find((x) => x.nodeId !== ctx.current.ownId) ?? placed[0];
    if (!n) return false;
    setMapPreview({ nodeId: n.nodeId, stage });
    if (previewTimer.current) clearTimeout(previewTimer.current);
    previewTimer.current = setTimeout(() => setMapPreview(null), PREVIEW_MAP_MS);
    router.navigate("/");
    setFocus((f) => ({ nodeId: n.nodeId, seq: (f?.seq ?? 0) + 1 }));
    return true;
  }, []);
  useEffect(() => () => {
    if (previewTimer.current) clearTimeout(previewTimer.current);
  }, []);

  // Dismiss on the notification closes that hiker's alert box too.
  useEffect(() => {
    if (!isBase) return;
    return onSignalLossDismissed((nodeId) => {
      if (nodeId === PREVIEW_ID) setPreviewing(false);
      setDialogIds((cur) => cur.filter((id) => id !== nodeId));
    });
  }, [isBase]);

  const unread = countUnread(log, seenId);
  const markLogRead = useCallback(() => {
    const newest = log[0]?.id ?? 0;
    if (newest <= seenId) return;
    setSeenId(newest);
    const pairedAtNow = ctx.current.pairedAt;
    void db
      .then((d) => d.setState(SEEN_KEY, JSON.stringify({ pairedAt: pairedAtNow, id: newest })))
      .catch((e) => console.warn("[alerts] seen", e));
  }, [log, seenId, db]);
  const reopenDialog = useCallback(() => setDialogIds(openAlerts.map((a) => a.nodeId)), [openAlerts]);
  const showOnMap = useCallback((nodeId: string) => {
    setDialogIds([]);
    setPreviewing(false);
    if (nodeId === PREVIEW_ID) return;
    router.navigate("/");
    setFocus((f) => ({ nodeId, seq: (f?.seq ?? 0) + 1 }));
  }, []);

  const stopWatching = useCallback(
    (nodeId: string) => {
      const open = openAlertsRef.current.find((a) => a.nodeId === nodeId);
      apply({ state: unwatch(watchRef.current, nodeId), events: [] });
      setOpenAlerts((cur) => cur.filter((a) => a.nodeId !== nodeId));
      setDialogIds((cur) => cur.filter((id) => id !== nodeId));
      void clearSignalLoss(nodeId);
      chain.current = chain.current
        .then(async () => {
          const c = ctx.current;
          if (!c.pairedAt) return;
          const d = await db;
          const now = Date.now();
          await d.addLog({ at: iso(now), kind: "stopped", nodeId, minutes: 0, threshold: c.threshold });
          if (open) {
            const raisedMs = Date.parse(open.raisedAt);
            await d.resolveAlert(nodeId, open.raisedAt, iso(resolvedAtFor(raisedMs, now)));
          }
          setLog(await d.logSince(c.pairedAt));
          uploadNow();
        })
        .catch((e) => console.warn("[alerts] stop watching", e));
    },
    [apply, db, uploadNow],
  );

  const boxIdsRef = useRef<string[]>([]);
  const dialog = useMemo(
    () => [
      ...openAlerts.filter((a) => dialogIds.includes(a.nodeId)),
      ...(previewing
        ? [{ nodeId: PREVIEW_ID, raisedAt: new Date().toISOString(), thresholdMinutes: ctx.current.threshold, preview: true }]
        : []),
    ],
    [openAlerts, dialogIds, previewing],
  );
  boxIdsRef.current = dialog.map((a) => a.nodeId);

  const value = useMemo<AlertsValue>(
    () => ({ enabled: isBase, log, watch, openAlerts, dialog, dismiss, reopenDialog, showOnMap, stopWatching, preview, previewMap, mapPreview, unread, markLogRead, addLog, focusNode, focus }),
    [isBase, log, watch, openAlerts, dialog, dismiss, reopenDialog, showOnMap, stopWatching, preview, previewMap, mapPreview, unread, markLogRead, addLog, focusNode, focus],
  );
  return <AlertsContext.Provider value={value}>{children}</AlertsContext.Provider>;
}

export function useAlerts(): AlertsValue {
  const ctx = useContext(AlertsContext);
  if (!ctx) throw new Error("useAlerts must be used inside AlertsProvider");
  return ctx;
}
