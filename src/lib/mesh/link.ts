// Meshtastic BLE link: moves ToRadio/FromRadio bytes over react-native-ble-plx.
import { BleManager, State, type Subscription } from "react-native-ble-plx";
import type { Mesh } from "@meshtastic/protobufs";
import { base64ToBytes, bytesToBase64, decodeFromRadio, encodeWantConfig } from "./codec";

export const SERVICE_UUID = "6ba1b218-15a8-461f-9fa8-5dcae273eafd";
const TORADIO_UUID = "f75c76d2-129e-4dad-a1dd-7866124401e7";
const FROMRADIO_UUID = "2c55e69e-4993-11ed-b878-0242ac120002";
// Notifies when FromRadio has new data. Checked against firmware 2.7.26 on 2026-12-16.
const FROMNUM_UUID = "ed9da18c-a800-4f66-a670-aa7547e34453";

let manager: BleManager | null = null;
function ble(): BleManager {
  if (!manager) manager = new BleManager();
  return manager;
}

/** True only when the phone's Bluetooth adapter is powered on. */
export async function bluetoothIsOn(): Promise<boolean> {
  return (await ble().state()) === State.PoweredOn;
}

export type FoundDevice ={ id: string; name: string; rssi: number | null };

export function scanForMeshtastic(onFound: (d: FoundDevice) => void): () => void {
  const seen = new Set<string>();
  ble().startDeviceScan([SERVICE_UUID], null, (error, device) => {
    if (error || !device || seen.has(device.id)) return;
    seen.add(device.id);
    onFound({ id: device.id, name: device.name ?? device.localName ?? device.id, rssi: device.rssi });
  });
  return () => {
    ble().stopDeviceScan();
  };
}

type Handlers = {
  onFromRadio(msg: Mesh.FromRadio): void;
  onDisconnect(error: unknown | null): void;
};

export class MeshtasticLink {
  private subs: Subscription[] = [];
  private draining: Promise<void> = Promise.resolve();
  private closedByUs = false;
  /** The name the device shows over Bluetooth, e.g. "Meshtastic_f074". */
  name: string | null = null;

  private constructor(
    private readonly deviceId: string,
    private readonly handlers: Handlers,
  ) {}

  static async connect(deviceId: string, handlers: Handlers): Promise<MeshtasticLink> {
    const link = new MeshtasticLink(deviceId, handlers);
    const m = ble();
    const device = await m.connectToDevice(deviceId, { requestMTU: 512 });
    link.name = device.name ?? device.localName;
    try {
      await m.discoverAllServicesAndCharacteristicsForDevice(deviceId);
      link.subs.push(
        m.onDeviceDisconnected(deviceId, (error) => {
          link.cleanup();
          if (!link.closedByUs) handlers.onDisconnect(error ?? null);
        }),
      );
      // Without FromNum the app only gets data when it connects, so fail loudly instead.
      const chars = await m.characteristicsForDevice(deviceId, SERVICE_UUID);
      if (!chars.some((c) => c.uuid.toLowerCase() === FROMNUM_UUID)) {
        throw new Error("This device's Bluetooth API isn't supported (no FromNum)");
      }
      link.subs.push(
        m.monitorCharacteristicForDevice(deviceId, SERVICE_UUID, FROMNUM_UUID, (error) => {
          if (error) {
            // Errors after our own cleanup are expected; any other one means live updates stopped.
            if (link.closedByUs || link.subs.length === 0) return;
            console.warn(`FromNum notifications failed: ${error.message}. Reconnecting.`);
            void m.cancelDeviceConnection(deviceId).catch(() => {}); // fires onDisconnect → retry
            return;
          }
          void link.drain().catch((e) => console.warn(`FromRadio read failed: ${String(e?.message ?? e)}`));
        }),
      );
      await link.drain();
    } catch (e) {
      link.closedByUs = true;
      link.cleanup();
      await m.cancelDeviceConnection(deviceId).catch(() => {});
      throw e;
    }
    return link;
  }

  /** Reads FromRadio until it comes back empty. Calls never overlap. */
  drain(): Promise<void> {
    this.draining = this.draining.then(async () => {
      for (;;) {
        const c = await ble().readCharacteristicForDevice(this.deviceId, SERVICE_UUID, FROMRADIO_UUID);
        if (!c.value) return;
        const bytes = base64ToBytes(c.value);
        if (bytes.length === 0) return;
        try {
          this.handlers.onFromRadio(decodeFromRadio(bytes));
        } catch {
          // Skip a packet we can't decode rather than stall the link.
        }
      }
    });
    const result = this.draining;
    this.draining = result.catch(() => {});
    return result;
  }

  /** Asks for the full config dump; it ends with config_complete_id === id. */
  async requestConfig(id: number): Promise<void> {
    await this.sendToRadio(encodeWantConfig(id));
    await this.drain();
  }

  async sendToRadio(bytes: Uint8Array): Promise<void> {
    await ble().writeCharacteristicWithResponseForDevice(
      this.deviceId,
      SERVICE_UUID,
      TORADIO_UUID,
      bytesToBase64(bytes),
    );
  }

  /** How strongly the phone hears the device now, in dBm. */
  async readRssi(): Promise<number | null> {
    return (await ble().readRSSIForDevice(this.deviceId)).rssi;
  }

  async disconnect(): Promise<void> {
    this.closedByUs = true;
    this.cleanup();
    await ble().cancelDeviceConnection(this.deviceId).catch(() => {});
  }

  private cleanup() {
    for (const s of this.subs) s.remove();
    this.subs = [];
  }
}
