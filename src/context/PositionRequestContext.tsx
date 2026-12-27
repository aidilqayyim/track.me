// "Request position": one active request at a time and its result. Cooldown is off for now.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useDevice } from "@/context/DeviceContext";
import { useNodes } from "@/context/NodesContext";
import {
  REQUEST_TIMEOUT_MS,
  RESULT_SHOW_MS,
  encodePositionRequest,
  positionFrom,
  type OwnFix,
} from "@/lib/mesh/positionRequest";

export type RequestPhase = "pending" | "success" | "error";
export type ActiveRequest = {
  nodeNum: number;
  phase: RequestPhase;
  seq: number;
  fix?: { lat: number; lon: number };
  /** The error: the request couldn't be handed to this phone's own device. Without it: no answer in time. */
  notSent?: boolean;
};

type PositionRequestValue = {
  active: ActiveRequest | null;
  lastRequestAt: Record<number, number>;
  /** No-op while a request is still waiting for its answer. */
  request(nodeNum: number): void;
};

const PositionRequestContext = createContext<PositionRequestValue | null>(null);
const randomId = () => Math.floor(Math.random() * 0xfffffffe) + 1;

export function PositionRequestProvider({ children }: { children: ReactNode }) {
  const { sendToMesh, subscribe } = useDevice();
  const { nodes, myNodeNum } = useNodes();
  const [active, setActive] = useState<ActiveRequest | null>(null);
  const [lastRequestAt, setLastRequestAt] = useState<Record<number, number>>({});
  const activeRef = useRef<ActiveRequest | null>(null);
  const lastRef = useRef<Record<number, number>>({});
  const seqRef = useRef(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  // Own position, sent with the request as Meshtastic apps do.
  const ownFixRef = useRef<OwnFix | undefined>(undefined);
  const me = nodes.find((n) => n.nodeNum === myNodeNum);
  ownFixRef.current =
    me?.lat !== undefined && me.lon !== undefined
      ? { latitudeI: Math.round(me.lat * 1e7), longitudeI: Math.round(me.lon * 1e7), altitude: me.altitude }
      : undefined;

  const clearTimers = () => {
    for (const t of timers.current) clearTimeout(t);
    timers.current = [];
  };

  const set = (next: ActiveRequest | null) => {
    activeRef.current = next;
    setActive(next);
  };

  // Ends the request `seq` only if it's still the current one.
  const finish = useCallback((seq: number, phase: "success" | "error", more: Pick<ActiveRequest, "fix" | "notSent"> = {}) => {
    const cur = activeRef.current;
    if (!cur || cur.seq !== seq || cur.phase !== "pending") return;
    clearTimers();
    set({ ...cur, phase, ...more });
    timers.current.push(
      setTimeout(() => {
        if (activeRef.current?.seq === seq) set(null);
      }, RESULT_SHOW_MS),
    );
  }, []);

  const request = useCallback(
    (nodeNum: number) => {
      const now = Date.now();
      // Cooldown off for now (user, 2026-12-16): only block while a request is still pending.
      if (activeRef.current?.phase === "pending") return;
      lastRef.current = { ...lastRef.current, [nodeNum]: now };
      setLastRequestAt(lastRef.current);
      clearTimers();
      const seq = ++seqRef.current;
      set({ nodeNum, phase: "pending", seq });
      timers.current.push(setTimeout(() => finish(seq, "error"), REQUEST_TIMEOUT_MS));
      sendToMesh(encodePositionRequest(nodeNum, randomId(), ownFixRef.current)).catch(() => finish(seq, "error", { notSent: true }));
    },
    [sendToMesh, finish],
  );

  useEffect(
    () =>
      subscribe((msg) => {
        const cur = activeRef.current;
        if (!cur || cur.phase !== "pending") return;
        const fix = positionFrom(msg, cur.nodeNum);
        if (fix) finish(cur.seq, "success", { fix });
      }),
    [subscribe, finish],
  );

  useEffect(() => clearTimers, []);

  const value = useMemo(() => ({ active, lastRequestAt, request }), [active, lastRequestAt, request]);
  return <PositionRequestContext.Provider value={value}>{children}</PositionRequestContext.Provider>;
}

export function usePositionRequest(): PositionRequestValue {
  const ctx = useContext(PositionRequestContext);
  if (!ctx) throw new Error("usePositionRequest must be used inside PositionRequestProvider");
  return ctx;
}
