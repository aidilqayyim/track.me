// The phone's saved pairing. The channel key is never stored here.
import { Storage } from "expo-sqlite/kv-store";

export type Role = "hiker" | "base";

export type SavedPairing = {
  deviceId: string;
  nodeId: string;
  role: Role;
  thresholdMinutes: number;
  pairedAt: string;
};

const KEY = "pairing";

export async function loadPairing(): Promise<SavedPairing | null> {
  const raw = await Storage.getItem(KEY);
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Partial<SavedPairing>;
    if (
      typeof p.deviceId === "string" &&
      typeof p.nodeId === "string" &&
      (p.role === "hiker" || p.role === "base") &&
      typeof p.thresholdMinutes === "number" &&
      typeof p.pairedAt === "string"
    ) {
      return p as SavedPairing;
    }
    return null;
  } catch {
    return null;
  }
}

export async function savePairing(p: SavedPairing): Promise<void> {
  await Storage.setItem(KEY, JSON.stringify(p));
}

export async function clearPairing(): Promise<void> {
  await Storage.removeItem(KEY);
}
