// Meshtastic BLE link: moves ToRadio/FromRadio bytes over react-native-ble-plx.
import { BleManager, State, type Subscription } from "react-native-ble-plx";
import type { Mesh } from "@meshtastic/protobufs";
import { base64ToBytes, bytesToBase64, decodeFromRadio, encodeWantConfig } from "./codec";

export const SERVICE_UUID = "6ba1b218-15a8-461f-9fa8-5dcae273eafd";
const TORADIO_UUID = "f75c76d2-129e-4dad-a1dd-7866124401e7";
const FROMRADIO_UUID = "2c55e69e-4993-11ed-b878-0242ac120002";
const FROMNUM_UUID = "ed9da18b-2221-42ba-a3d3-e4891cc1bd7a";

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

  private constructor(
    private readonly deviceId: string,
    private readonly handlers: Handlers,
  ) {}

  static async connect(deviceId: string, handlers: Handlers): Promise<MeshtasticLink> {
    const link = new MeshtasticLink(deviceId, handlers);
    const m = ble();
    await m.connectToDevice(deviceId, { requestMTU: 512 });
    try {
      await m.discoverAllServicesAndCharacteristicsForDevice(deviceId);
      link.subs.push(
        m.onDeviceDisconnected(deviceId, (error) => {
          link.cleanup();
          if (!link.closedByUs) handlers.onDisconnect(error ?? null);
        }),
      );
      link.subs.push(
        m.monitorCharacteristicForDevice(deviceId, SERVICE_UUID, FROMNUM_UUID, (error) => {
          if (!error) void link.drain();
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
