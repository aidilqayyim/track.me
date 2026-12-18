// "Are you OK?" check on the hiker phone (Phase 5b-5). If the hiker's own GPS fixes show no real
// movement for the set time (15 min by default; 50 m between 5-minute averages), the phone sounds
// the siren and asks "Are you OK?" for 60 s. No answer sends the SOS by itself, marked
// "no response". No fixes (no GPS, or the Heltec isn't connected) means no check.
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
import { router } from "expo-router";
import { AppState } from "react-native";
import { useAlerts } from "@/context/AlertsContext";
import { useDevice } from "@/context/DeviceContext";
import { useSos } from "@/context/SosContext";
import { useSync } from "@/context/SyncContext";
import { clearAreYouOk, onAreYouOkAnswered, showAreYouOk } from "@/lib/alerts/notify";
import { boxNotice } from "@/lib/alerts/presentation";
import { startSiren, stopSiren } from "@/lib/alerts/siren";
import {
  COUNTDOWN_MS,
  DEFAULT_CHECK_MIN,
  PAUSE_MS,
  answerOk as answered,
  clampMinutes,
  pause as paused,
  pruneFixes,
  startCheck,
  tick,
  type CheckState,
  type Fix,
} from "@/lib/sos/stillness";
import { rowsFromRadio } from "@/lib/sync/rows";

const SETTINGS_KEY = "okCheck";
const TICK_MS = 5_000;
const iso = (ms: number) => new Date(ms).toISOString();

type OkCheckValue = {
  /** True on a hiker phone. */
  enabled: boolean;
  minutes: number;
  setMinutes(m: number): void;
  pausedUntilMs: number | null;
  pauseHour(): void;
  resume(): void;
  /** When the countdown ends, while "Are you OK?" is showing. */
  askingUntilMs: number | null;
  imOk(): void;
  /** Dev only: asks now, as if the time had passed. Not answering really sends the SOS. */
  askNow(): void;
};

const OkCheckContext = createContext<OkCheckValue | null>(null);

export function OkCheckProvider({ children }: { children: ReactNode }) {
  const { subscribe, pairing } = useDevice();
  const { db } = useSync();
  const { addLog } = useAlerts();
  const sos = useSos();
  const enabled = pairing?.role === "hiker";
  const ownId = pairing?.nodeId;

  const [minutes, setMinutesState] = useState(DEFAULT_CHECK_MIN);
  const [pausedUntilMs, setPausedUntil] = useState<number | null>(null);
  const [askingUntilMs, setAskingUntil] = useState<number | null>(null);
  const [appActive, setAppActive] = useState(AppState.currentState === "active");

  const stateRef = useRef<CheckState>(startCheck(Date.now()));
  const fixes = useRef<Fix[]>([]);
  const minutesRef = useRef(minutes);
  minutesRef.current = minutes;
  const sosActive = useRef(false);
  sosActive.current = sos.mine !== null;
  const sendSosRef = useRef(sos.sendSos);
  sendSosRef.current = sos.sendSos;

  const save = useCallback(
    (m: number, until: number | null) => {
      void db
        .then((d) => d.setState(SETTINGS_KEY, JSON.stringify({ minutes: m, pausedUntilMs: until })))
        .catch((e) => console.warn("[ok-check] save", e));
    },
    [db],
  );

  const apply = useCallback((next: CheckState) => {
    stateRef.current = next;
    setPausedUntil(next.pausedUntilMs ?? null);
    setAskingUntil(next.askedMs !== undefined ? next.askedMs + COUNTDOWN_MS : null);
  }, []);

  // Load the setting and any pause; start a fresh window for this pairing.
  useEffect(() => {
    fixes.current = [];
    apply(startCheck(Date.now()));
    if (!enabled) return;
    let cancelled = false;
    void db
      .then((d) => d.getState(SETTINGS_KEY))
      .then((raw) => {
        if (cancelled || !raw) return;
        const s = JSON.parse(raw) as { minutes?: number; pausedUntilMs?: number | null };
        if (s.minutes) setMinutesState(clampMinutes(s.minutes));
        if (s.pausedUntilMs && s.pausedUntilMs > Date.now()) apply({ resetMs: Date.now(), pausedUntilMs: s.pausedUntilMs });
      })
      .catch((e) => console.warn("[ok-check] load", e));
    return () => {
      cancelled = true;
    };
  }, [enabled, pairing?.pairedAt, db, apply]);

  // The hiker's own GPS fixes, as its Heltec broadcasts them.
  useEffect(
    () =>
      subscribe((msg) => {
        if (!enabled || !ownId) return;
        const pos = rowsFromRadio(msg, Date.now()).position;
        if (!pos || pos.node_id !== ownId) return;
        // The phone's clock, the same one the check runs on.
        const atMs = Date.now();
        fixes.current = pruneFixes(
          [...fixes.current, { atMs, lat: pos.latitude, lon: pos.longitude }],
          Date.now(),
          (minutesRef.current + 5) * 60_000,
        );
      }),
    [subscribe, enabled, ownId],
  );

  const ring = useCallback(() => {
    void showAreYouOk("Are you OK?", "You haven't moved for a while. Tap I'm OK, or an SOS goes to the base in 60 s.");
  }, []);

  const ask = useCallback(() => {
    // The box opens over the Map, so the hiker sees where they are.
    router.navigate("/");
    const active = AppState.currentState === "active";
    if (boxNotice("open", active, active, true) === "show") ring();
  }, [ring]);

  const step = useCallback(() => {
    const now = Date.now();
    const r = tick(stateRef.current, now, fixes.current, minutesRef.current * 60_000, sosActive.current);
    if (r.state !== stateRef.current) apply(r.state);
    if (r.action === "ask") ask();
    if (r.action === "sendSos") {
      void clearAreYouOk();
      void sendSosRef.current({ noResponse: true });
    }
  }, [apply, ask]);

  useEffect(() => {
    if (!enabled) return;
    const id = setInterval(step, TICK_MS);
    return () => clearInterval(id);
  }, [enabled, step]);

  const imOk = useCallback(() => {
    if (stateRef.current.askedMs === undefined) return;
    apply(answered(stateRef.current, Date.now()));
    void clearAreYouOk();
    if (ownId) addLog({ at: iso(Date.now()), kind: "ok-answered", nodeId: ownId, minutes: 0, threshold: 0 });
  }, [apply, addLog, ownId]);

  // "I'm OK" on the notification.
  useEffect(() => {
    if (!enabled) return;
    return onAreYouOkAnswered(imOk);
  }, [enabled, imOk]);

  const setMinutes = useCallback(
    (m: number) => {
      const v = clampMinutes(m);
      setMinutesState(v);
      save(v, stateRef.current.pausedUntilMs ?? null);
    },
    [save],
  );
  const pauseHour = useCallback(() => {
    const next = paused(stateRef.current, Date.now(), PAUSE_MS);
    apply(next);
    void clearAreYouOk();
    save(minutesRef.current, next.pausedUntilMs ?? null);
  }, [apply, save]);
  const resume = useCallback(() => {
    apply(startCheck(Date.now()));
    save(minutesRef.current, null);
  }, [apply, save]);
  const askNow = useCallback(() => {
    if (sosActive.current) return;
    const now = Date.now();
    apply({ resetMs: now, askedMs: now });
    ask();
  }, [apply, ask]);

  // The siren loops while "Are you OK?" is on screen. Leaving the screen during the countdown
  // (locking the phone) rings the notification instead; coming back clears it first, so its alarm
  // sound stops before the siren starts.
  useEffect(() => {
    let wasActive = AppState.currentState === "active";
    const sub = AppState.addEventListener("change", (s) => {
      const active = s === "active";
      const notice = boxNotice("change", wasActive, active, stateRef.current.askedMs !== undefined);
      if (notice === "show") ring();
      if (notice === "clear") void clearAreYouOk();
      wasActive = active;
      setAppActive(active);
    });
    return () => sub.remove();
  }, [ring]);
  const sirenOn = askingUntilMs !== null && appActive;
  useEffect(() => {
    if (sirenOn) startSiren("ok-check");
    else stopSiren("ok-check");
  }, [sirenOn]);
  useEffect(() => () => stopSiren("ok-check"), []);

  const value = useMemo<OkCheckValue>(
    () => ({ enabled, minutes, setMinutes, pausedUntilMs, pauseHour, resume, askingUntilMs, imOk, askNow }),
    [enabled, minutes, setMinutes, pausedUntilMs, pauseHour, resume, askingUntilMs, imOk, askNow],
  );
  return <OkCheckContext.Provider value={value}>{children}</OkCheckContext.Provider>;
}

export function useOkCheck(): OkCheckValue {
  const ctx = useContext(OkCheckContext);
  if (!ctx) throw new Error("useOkCheck must be used inside OkCheckProvider");
  return ctx;
}
