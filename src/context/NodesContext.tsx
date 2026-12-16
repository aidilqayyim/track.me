// Live node table built from the connected device's messages. Memory only (SQLite is Phase 4).
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useDevice } from "@/context/DeviceContext";
import { applyNodeUpdate, deviceOfMessage, positionLogLine, type MeshNode, type NodeTable } from "@/lib/mesh/nodes";

const DEFAULT_THRESHOLD = 10;
const TICK_MS = 30000;

type NodesContextValue = {
  /** Sorted by last heard, newest first. Excludes deleted_ nodes. */
  nodes: MeshNode[];
  nowSec: number;
  thresholdMinutes: number;
  myNodeNum?: number;
};

const NodesContext = createContext<NodesContextValue | null>(null);
const nowSeconds = () => Math.floor(Date.now() / 1000);

export function NodesProvider({ children }: { children: ReactNode }) {
  const { subscribe, info, pairing } = useDevice();
  const [table, setTable] = useState<NodeTable>({});
  const [nowSec, setNowSec] = useState(nowSeconds);
  const tableRef = useRef<NodeTable>({});
  const deviceRef = useRef<number | undefined>(undefined);

  useEffect(
    () =>
      subscribe((msg) => {
        // Live positions in the Metro terminal: device ID, coordinates, time.
        const line = positionLogLine(msg, nowSeconds());
        if (line) console.log(line);
        // Keep every dot across reconnects to the same Heltec (they turn silent until heard
        // again). Start clean only when a different device answers. myInfo comes first on
        // connect, before the device re-sends its node list.
        const device = deviceOfMessage(msg);
        if (device !== undefined && device !== deviceRef.current) {
          deviceRef.current = device;
          tableRef.current = {};
          setTable({});
        }
        const next = applyNodeUpdate(tableRef.current, msg, nowSeconds());
        if (next !== tableRef.current) {
          tableRef.current = next;
          setTable(next);
        }
      }),
    [subscribe],
  );

  useEffect(() => {
    const id = setInterval(() => setNowSec(nowSeconds()), TICK_MS);
    return () => clearInterval(id);
  }, []);

  const value = useMemo<NodesContextValue>(() => {
    const nodes = Object.values(table)
      .filter((n) => !n.nodeId.startsWith("deleted_"))
      .sort((a, b) => (b.lastHeard ?? 0) - (a.lastHeard ?? 0));
    return {
      nodes,
      nowSec,
      thresholdMinutes: pairing?.thresholdMinutes ?? DEFAULT_THRESHOLD,
      myNodeNum: info.nodeNum,
    };
  }, [table, nowSec, pairing, info.nodeNum]);

  return <NodesContext.Provider value={value}>{children}</NodesContext.Provider>;
}

export function useNodes(): NodesContextValue {
  const ctx = useContext(NodesContext);
  if (!ctx) throw new Error("useNodes must be used inside NodesProvider");
  return ctx;
}
