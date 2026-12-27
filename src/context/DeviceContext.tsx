// Owns the Bluetooth connection to the paired Heltec, the saved pairing and reconnects.
import { create } from "@bufbuild/protobuf";
import { Admin, Channel, Config } from "@meshtastic/protobufs";
import type { Mesh } from "@meshtastic/protobufs";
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
import { backoffDelayMs } from "@/lib/backoff";
import { encodeAdminToSelf } from "@/lib/mesh/codec";
import { applyFromRadio, type DeviceInfo } from "@/lib/mesh/deviceInfo";
import { MeshtasticLink } from "@/lib/mesh/link";
import { requestBlePermissions } from "@/lib/permissions";
import { MAX_THRESHOLD, MIN_THRESHOLD, withThreshold } from "@/lib/signalLossSetting";
import {
  clearPairing,
  loadPairing,
  savePairing,
  type Role,
  type SavedPairing,
} from "@/lib/pairingStore";

export type DeviceStatus = "idle" | "connecting" | "syncing" | "ready" | "reconnecting" | "error";

type DeviceContextValue = {
  status: DeviceStatus;
  error: string | null;
  info: DeviceInfo;
  pairing: SavedPairing | null;
  /** The connected device's Bluetooth name. */
  connectionName: string | null;
  /** The Bluetooth signal now, or null when there is no reading. */
  readSignal(): Promise<number | null>;
  connect(deviceId: string): Promise<void>;
  savePairingSettings(role: Role, thresholdMinutes: number): Promise<void>;
  /** Base: changes the signal-loss alert time (Settings). Keeps the pairing time, so the trip goes on. */
  setThresholdMinutes(minutes: number): Promise<void>;
  forget(): Promise<void>;
  writeChannel(channel0: Channel.ChannelSettings, lora: Config.Config_LoRaConfig): Promise<void>;
  /** Sends a ready-made ToRadio message to the mesh. Throws when the device isn't ready. */
  sendToMesh(bytes: Uint8Array): Promise<void>;
  /** Every FromRadio message from the connected device. Returns an unsubscribe function. */
  subscribe(fn: (msg: Mesh.FromRadio) => void): () => void;
};

const DeviceContext = createContext<DeviceContextValue | null>(null);

const CONFIG_TIMEOUT_MS = 20000;
// After a settings commit the Heltec reboots within a few seconds. Keep reconnecting to it
// for this long even if no pairing is saved.
const REBOOT_WINDOW_MS = 30000;
const REBOOT_WAIT_MS = 10000;
export const BLE_PERMISSION_TEXT = "Bluetooth permission is needed to find your device";

const randomId = () => Math.floor(Math.random() * 0xfffffffe) + 1;

function errorText(e: unknown): string {
  if (e instanceof Error && e.message) return e.message;
  return "Could not connect to the device";
}

export function DeviceProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<DeviceStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<DeviceInfo>({});
  const [pairing, setPairing] = useState<SavedPairing | null>(null);
  const [connectionName, setConnectionName] = useState<string | null>(null);

  const linkRef = useRef<MeshtasticLink | null>(null);
  const infoRef = useRef<DeviceInfo>({});
  const pairingRef = useRef<SavedPairing | null>(null);
  const deviceIdRef = useRef<string | null>(null);
  const genRef = useRef(0);
  const attemptRef = useRef(0);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const expectRebootUntil = useRef(0);
  const configWaiter = useRef<{ id: number; resolve(): void } | null>(null);
  const listeners = useRef(new Set<(msg: Mesh.FromRadio) => void>());
  const connectRef = useRef<(deviceId: string) => Promise<void>>(async () => {});

  const setInfoBoth = (next: DeviceInfo) => {
    infoRef.current = next;
    setInfo(next);
  };

  const clearRetry = () => {
    if (retryTimer.current) clearTimeout(retryTimer.current);
    retryTimer.current = null;
  };

  // Reconnect target: the saved device, or the current one while it reboots after a settings write.
  const retryTarget = () =>
    pairingRef.current?.deviceId ??
    (Date.now() < expectRebootUntil.current ? deviceIdRef.current : null);

  const scheduleRetry = useCallback(() => {
    const target = retryTarget();
    if (!target) return false;
    clearRetry();
    setStatus("reconnecting");
    const delay = backoffDelayMs(attemptRef.current++);
    retryTimer.current = setTimeout(() => void connectRef.current(target), delay);
    return true;
  }, []);

  const connect = useCallback(
    async (deviceId: string) => {
      const gen = ++genRef.current;
      clearRetry();
      const old = linkRef.current;
      linkRef.current = null;
      if (old) await old.disconnect();
      if (deviceIdRef.current !== deviceId) setConnectionName(null);
      deviceIdRef.current = deviceId;
      setError(null);
      // A retry stays "reconnecting", so the bar keeps saying the link is lost.
      setStatus(attemptRef.current > 0 ? "reconnecting" : "connecting");
      setInfoBoth({});
      try {
        const link = await MeshtasticLink.connect(deviceId, {
          onFromRadio: (msg) => {
            if (gen !== genRef.current) return;
            for (const fn of listeners.current) fn(msg);
            const next = applyFromRadio(infoRef.current, msg);
            setInfoBoth(next);
            const w = configWaiter.current;
            if (w && next.configCompleteId === w.id) w.resolve();
          },
          onDisconnect: () => {
            if (gen !== genRef.current) return;
            linkRef.current = null;
            if (!scheduleRetry()) {
              setStatus("error");
              setError("Device disconnected");
            }
          },
        });
        if (gen !== genRef.current) {
          await link.disconnect();
          return;
        }
        linkRef.current = link;
        if (link.name) setConnectionName(link.name);
        setStatus("syncing");
        let done!: () => void;
        const complete = new Promise<void>((resolve) => (done = resolve));
        const id = randomId();
        configWaiter.current = { id, resolve: done };
        await link.requestConfig(id);
        if (infoRef.current.configCompleteId !== id) {
          await Promise.race([
            complete,
            new Promise<void>((_, reject) =>
              setTimeout(() => reject(new Error("Device did not send its settings")), CONFIG_TIMEOUT_MS),
            ),
          ]);
        }
        configWaiter.current = null;
        if (gen !== genRef.current) return;
        attemptRef.current = 0;
        setStatus("ready");
      } catch (e) {
        configWaiter.current = null;
        if (gen !== genRef.current) return;
        const link = linkRef.current;
        linkRef.current = null;
        if (link) await link.disconnect();
        if (!scheduleRetry()) {
          setStatus("error");
          setError(errorText(e));
        }
      }
    },
    [scheduleRetry],
  );
  connectRef.current = connect;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const saved = await loadPairing();
      if (cancelled || !saved) return;
      pairingRef.current = saved;
      setPairing(saved);
      if (!(await requestBlePermissions())) {
        setStatus("error");
        setError(BLE_PERMISSION_TEXT);
        return;
      }
      if (!cancelled) void connect(saved.deviceId);
    })();
    return () => {
      cancelled = true;
      genRef.current++;
      clearRetry();
      void linkRef.current?.disconnect();
    };
  }, [connect]);

  const savePairingSettings = useCallback(async (role: Role, thresholdMinutes: number) => {
    const nodeId = infoRef.current.nodeId;
    const deviceId = deviceIdRef.current;
    if (!linkRef.current || !nodeId || !deviceId) throw new Error("Connect to your device first");
    if (!Number.isInteger(thresholdMinutes) || thresholdMinutes < MIN_THRESHOLD || thresholdMinutes > MAX_THRESHOLD) {
      throw new Error(`Threshold must be a whole number from ${MIN_THRESHOLD} to ${MAX_THRESHOLD} minutes`);
    }
    const next: SavedPairing = {
      deviceId,
      nodeId,
      role,
      thresholdMinutes,
      pairedAt: new Date().toISOString(),
    };
    await savePairing(next);
    pairingRef.current = next;
    setPairing(next);
  }, []);

  const setThresholdMinutes = useCallback(async (minutes: number) => {
    const current = pairingRef.current;
    if (!current) throw new Error("Pair a device first");
    if (!Number.isInteger(minutes) || minutes < MIN_THRESHOLD || minutes > MAX_THRESHOLD) {
      throw new Error(`Enter a whole number from ${MIN_THRESHOLD} to ${MAX_THRESHOLD} minutes`);
    }
    const next = withThreshold(current, minutes);
    await savePairing(next);
    pairingRef.current = next;
    setPairing(next);
  }, []);

  const forget = useCallback(async () => {
    genRef.current++;
    clearRetry();
    expectRebootUntil.current = 0;
    attemptRef.current = 0;
    await clearPairing();
    const link = linkRef.current;
    linkRef.current = null;
    deviceIdRef.current = null;
    pairingRef.current = null;
    // All at once, before the slow disconnect: a device that is connected but not saved would open
    // the "Please choose a role" box.
    setPairing(null);
    setInfoBoth({});
    setConnectionName(null);
    setError(null);
    setStatus("idle");
    if (link) await link.disconnect();
  }, []);

  const writeChannel = useCallback(
    async (channel0: Channel.ChannelSettings, lora: Config.Config_LoRaConfig) => {
      const link = linkRef.current;
      const nodeNum = infoRef.current.nodeNum;
      if (!link || nodeNum === undefined) throw new Error("Connect to your device first");
      const admin = (payloadVariant: Admin.AdminMessage["payloadVariant"]) =>
        encodeAdminToSelf(nodeNum, create(Admin.AdminMessageSchema, { payloadVariant }), randomId());
      const channel = create(Channel.ChannelSchema, {
        index: 0,
        role: Channel.Channel_Role.PRIMARY,
        settings: channel0,
      });
      expectRebootUntil.current = Date.now() + REBOOT_WINDOW_MS;
      await link.sendToRadio(admin({ case: "beginEditSettings", value: true }));
      const config = create(Config.ConfigSchema, { payloadVariant: { case: "lora", value: lora } });
      await link.sendToRadio(admin({ case: "setConfig", value: config }));
      await link.sendToRadio(admin({ case: "setChannel", value: channel }));
      await link.sendToRadio(admin({ case: "commitEditSettings", value: true }));
      // The device usually reboots a few seconds later to apply LoRa settings; the reconnect
      // path re-reads it. If it stays up, re-read so the screen shows the new channel.
      setStatus("syncing");
      await new Promise((r) => setTimeout(r, REBOOT_WAIT_MS));
      if (linkRef.current === link && deviceIdRef.current) {
        await connect(deviceIdRef.current);
      }
    },
    [connect],
  );

  const statusRef = useRef<DeviceStatus>("idle");
  statusRef.current = status;
  const sendToMesh = useCallback(async (bytes: Uint8Array) => {
    const link = linkRef.current;
    if (!link || statusRef.current !== "ready") throw new Error("Connect to your device first");
    await link.sendToRadio(bytes);
  }, []);

  const readSignal = useCallback(async () => {
    try {
      return (await linkRef.current?.readRssi()) ?? null;
    } catch {
      return null; // The link just dropped.
    }
  }, []);

  const subscribe = useCallback((fn: (msg: Mesh.FromRadio) => void) => {
    listeners.current.add(fn);
    return () => {
      listeners.current.delete(fn);
    };
  }, []);

  const value = useMemo(
    () => ({ status, error, info, pairing, connectionName, readSignal, connect, savePairingSettings, setThresholdMinutes, forget, writeChannel, sendToMesh, subscribe }),
    [status, error, info, pairing, connectionName, readSignal, connect, savePairingSettings, setThresholdMinutes, forget, writeChannel, sendToMesh, subscribe],
  );
  return <DeviceContext.Provider value={value}>{children}</DeviceContext.Provider>;
}

export function useDevice(): DeviceContextValue {
  const ctx = useContext(DeviceContext);
  if (!ctx) throw new Error("useDevice must be used inside DeviceProvider");
  return ctx;
}
