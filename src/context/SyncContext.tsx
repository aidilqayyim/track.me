// Caches what the device hears in SQLite and uploads it to Supabase whenever the phone is online.
import * as Network from "expo-network";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useDevice } from "@/context/DeviceContext";
import { backoffDelayMs } from "@/lib/backoff";
import { openSyncDb, type SyncCounts, type SyncDb } from "@/lib/sync/db";
import { ownNodePatch, rowsFromRadio, type CacheWrite } from "@/lib/sync/rows";
import { createRemote } from "@/lib/sync/supabase";
import { runUpload } from "@/lib/sync/uploader";

const DEBOUNCE_MS = 3000;
const INTERVAL_MS = 30000;
/** In the local app_state: when rows were last uploaded, kept across restarts. */
const LAST_UPLOAD_KEY = "lastUploadAt";

export type SyncState = {
  /** False when the Supabase settings are missing from .env. */
  enabled: boolean;
  online: boolean;
  counts: SyncCounts;
  lastUploadAt?: string;
  lastError?: string;
  uploading: boolean;
  uploadNow(): void;
  /** The local cache, shared with the signal-loss watch (alerts and the Log). */
  db: Promise<SyncDb>;
};

const SyncContext = createContext<SyncState | null>(null);

// Instead of Android's own long message. Not shown offline: the rows just wait for internet then.
const UNREACHABLE = "The server didn't answer. Trying again by itself.";

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function SyncProvider({ children }: { children: ReactNode }) {
  const { subscribe, info, pairing } = useDevice();
  const [remote] = useState(createRemote);
  const [dbPromise] = useState<Promise<SyncDb>>(openSyncDb);
  const [online, setOnline] = useState(false);
  const [counts, setCounts] = useState<SyncCounts>({ pending: 0, done: 0, parked: 0 });
  const [lastUploadAt, setLastUploadAt] = useState<string>();
  const [lastError, setLastError] = useState<string>();
  const [uploading, setUploading] = useState(false);

  const onlineRef = useRef(false);
  const ownIdRef = useRef<string | undefined>(undefined);
  const runningRef = useRef(false);
  const attemptRef = useRef(0);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const writeChain = useRef<Promise<void>>(Promise.resolve());

  ownIdRef.current = pairing?.nodeId ?? info.nodeId;

  useEffect(() => {
    void dbPromise
      .then((db) => db.getState(LAST_UPLOAD_KEY))
      .then((at) => at && setLastUploadAt((newer) => newer ?? at))
      .catch((e) => console.warn("[sync] last upload", e));
  }, [dbPromise]);

  const refreshCounts = useCallback(async () => {
    try {
      setCounts(await (await dbPromise).positionCounts());
    } catch (e) {
      setLastError(errorText(e));
    }
  }, [dbPromise]);

  const run = useCallback(async () => {
    if (!remote || runningRef.current || !onlineRef.current) return;
    runningRef.current = true;
    setUploading(true);
    if (retryTimer.current) clearTimeout(retryTimer.current);
    retryTimer.current = null;
    try {
      const db = await dbPromise;
      const r = await runUpload(db, remote, ownIdRef.current, (m) => {
        console.warn(`[sync] ${m}`);
        setLastError(m);
      });
      if (r.uploaded > 0) {
        const at = new Date().toISOString();
        setLastUploadAt(at);
        await db.setState(LAST_UPLOAD_KEY, at);
      }
      if (r.ok) {
        attemptRef.current = 0;
        if (r.parked === 0) setLastError(undefined);
      } else {
        if (!r.unreachable) setLastError(r.error ?? "Upload failed, will retry");
        else if (onlineRef.current) setLastError(UNREACHABLE);
        retryTimer.current = setTimeout(() => void runRef.current(), backoffDelayMs(attemptRef.current++));
      }
    } catch (e) {
      setLastError(errorText(e));
    } finally {
      runningRef.current = false;
      setUploading(false);
      void refreshCounts();
    }
  }, [remote, dbPromise, refreshCounts]);
  const runRef = useRef(run);
  runRef.current = run;

  // Writes one change to the cache (in order), then schedules an upload shortly after.
  const enqueue = useCallback(
    (write: (db: SyncDb) => Promise<boolean>) => {
      writeChain.current = writeChain.current
        .then(async () => {
          if (!(await write(await dbPromise))) return;
          if (debounceTimer.current) clearTimeout(debounceTimer.current);
          debounceTimer.current = setTimeout(() => {
            void refreshCounts();
            void runRef.current();
          }, DEBOUNCE_MS);
        })
        .catch((e) => setLastError(errorText(e)));
    },
    [dbPromise, refreshCounts],
  );

  useEffect(
    () =>
      subscribe((msg) => {
        const w: CacheWrite = rowsFromRadio(msg, Date.now());
        if (w.node || w.position) enqueue((db) => db.writeCache(w));
      }),
    [subscribe, enqueue],
  );

  // This phone's own node, with its role. Rewritten whenever the device info or role changes.
  const own = ownNodePatch(info, pairing);
  const ownKey = JSON.stringify(own);
  useEffect(() => {
    if (own) enqueue((db) => db.writeNode(own));
  }, [ownKey, enqueue]);

  useEffect(() => {
    const apply = (s: Network.NetworkState) => {
      const next = s.isInternetReachable ?? s.isConnected ?? false;
      const cameOnline = next && !onlineRef.current;
      onlineRef.current = next;
      setOnline(next);
      if (!next) setLastError((e) => (e === UNREACHABLE ? undefined : e));
      if (cameOnline) void runRef.current();
    };
    Network.getNetworkStateAsync().then(apply, () => {});
    const sub = Network.addNetworkStateListener(apply);
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!online || !remote) return;
    const id = setInterval(() => void runRef.current(), INTERVAL_MS);
    return () => clearInterval(id);
  }, [online, remote]);

  useEffect(() => {
    void refreshCounts();
    return () => {
      if (retryTimer.current) clearTimeout(retryTimer.current);
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
    };
  }, [refreshCounts]);

  const uploadNow = useCallback(() => void runRef.current(), []);

  const value = useMemo<SyncState>(
    () => ({ enabled: remote !== null, online, counts, lastUploadAt, lastError, uploading, uploadNow, db: dbPromise }),
    [remote, online, counts, lastUploadAt, lastError, uploading, uploadNow, dbPromise],
  );
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export function useSync(): SyncState {
  const ctx = useContext(SyncContext);
  if (!ctx) throw new Error("useSync must be used inside SyncProvider");
  return ctx;
}
