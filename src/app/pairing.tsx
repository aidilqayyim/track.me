import { getRandomBytes } from "expo-crypto";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ChannelQr } from "@/components/ChannelQr";
import { OfflineMapSection } from "@/components/OfflineMapSection";
import { QrScanner } from "@/components/QrScanner";
import { BLE_PERMISSION_TEXT, useDevice } from "@/context/DeviceContext";
import {
  buildChannelUrl,
  isPrivatePsk,
  makePrivateChannel,
  parseChannelUrl,
} from "@/lib/mesh/channelUrl";
import { formatBattery } from "@/lib/mesh/deviceInfo";
import { bluetoothIsOn, scanForMeshtastic, type FoundDevice } from "@/lib/mesh/link";
import type { Role } from "@/lib/pairingStore";
import { requestBlePermissions } from "@/lib/permissions";

const SCAN_MS = 15000;
const BLUETOOTH_OFF_TEXT = "Bluetooth is off. Turn it on to scan for devices.";
const DEFAULT_THRESHOLD = 10;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="gap-3 rounded-2xl bg-white p-4">
      <Text className="text-lg font-bold text-slate-900">{title}</Text>
      {children}
    </View>
  );
}

function Button({
  label,
  onPress,
  disabled,
  tone = "primary",
}: {
  label: string;
  onPress(): void;
  disabled?: boolean;
  tone?: "primary" | "plain" | "danger";
}) {
  const bg = disabled
    ? "bg-slate-300"
    : tone === "primary"
      ? "bg-emerald-600"
      : tone === "danger"
        ? "bg-red-600"
        : "bg-slate-200";
  const fg = tone === "plain" && !disabled ? "text-slate-900" : "text-white";
  return (
    <Pressable disabled={disabled} onPress={onPress} className={`items-center rounded-lg py-3 ${bg}`}>
      <Text className={`font-semibold ${fg}`}>{label}</Text>
    </Pressable>
  );
}

function Row({ label, value }: { label: string; value?: string | number }) {
  return (
    <View className="flex-row justify-between">
      <Text className="text-slate-500">{label}</Text>
      <Text className="font-medium text-slate-900">{value ?? "–"}</Text>
    </View>
  );
}

export default function PairingScreen() {
  const { status, info, pairing, connect, savePairingSettings, forget, writeChannel } = useDevice();
  const ready = status === "ready";

  const [found, setFound] = useState<FoundDevice[]>([]);
  const [scanning, setScanning] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const stopScan = useRef<(() => void) | null>(null);

  const [role, setRole] = useState<Role>(pairing?.role ?? "hiker");
  const [threshold, setThreshold] = useState(String(pairing?.thresholdMinutes ?? DEFAULT_THRESHOLD));
  const [scannerOpen, setScannerOpen] = useState(false);
  const [channelMsg, setChannelMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (pairing) {
      setRole(pairing.role);
      setThreshold(String(pairing.thresholdMinutes));
    }
  }, [pairing]);

  useEffect(() => () => stopScan.current?.(), []);

  const endScan = () => {
    stopScan.current?.();
    stopScan.current = null;
    setScanning(false);
  };

  const startScan = async () => {
    setNotice(null);
    if (!(await requestBlePermissions())) {
      setNotice(BLE_PERMISSION_TEXT);
      return;
    }
    if (!(await bluetoothIsOn())) {
      setNotice(BLUETOOTH_OFF_TEXT);
      return;
    }
    setFound([]);
    setScanning(true);
    stopScan.current = scanForMeshtastic((d) => setFound((list) => [...list, d]));
    setTimeout(endScan, SCAN_MS);
  };

  const pick = (d: FoundDevice) => {
    endScan();
    void connect(d.id);
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setNotice(null);
    try {
      await fn();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const onSave = () =>
    run(async () => {
      const minutes = role === "base" ? Number(threshold) : (pairing?.thresholdMinutes ?? DEFAULT_THRESHOLD);
      await savePairingSettings(role, minutes);
      setNotice("Pairing saved");
    });

  const onMakePrivate = () =>
    run(async () => {
      if (!info.lora) throw new Error("Device LoRa settings not read yet");
      await writeChannel(makePrivateChannel(getRandomBytes(32)), info.lora);
    });

  const onScanned = (data: string) => {
    setScannerOpen(false);
    const parsed = parseChannelUrl(data);
    if (!parsed) {
      setChannelMsg("Not a Track.Me channel QR");
      return;
    }
    void run(async () => {
      setChannelMsg("Writing channel to your device…");
      await writeChannel(parsed.channel0, parsed.lora);
      setChannelMsg(`Channel set: ${parsed.channel0.name || "(no name)"}`);
    });
  };

  const isPrivate = isPrivatePsk(info.channel0?.psk);
  const qrUrl =
    ready && isPrivate && info.channel0 && info.lora ? buildChannelUrl(info.channel0, info.lora) : null;

  return (
    <SafeAreaView className="flex-1 bg-slate-100" edges={["top"]}>
      <ScrollView contentContainerClassName="gap-4 p-4">
        {notice && (
          <Text className="rounded-lg bg-slate-800 p-3 text-center text-white">{notice}</Text>
        )}

        <Section title="Device">
          {status === "idle" || status === "error" ? (
            <>
              <Button
                label={scanning ? "Scanning…" : "Scan for devices"}
                onPress={startScan}
                disabled={scanning}
              />
              {found.map((d) => (
                <Pressable
                  key={d.id}
                  onPress={() => pick(d)}
                  className="flex-row justify-between rounded-lg bg-slate-100 p-3"
                >
                  <Text className="font-medium text-slate-900">{d.name}</Text>
                  <Text className="text-slate-500">{d.rssi ?? "–"} dBm</Text>
                </Pressable>
              ))}
              {!scanning && found.length === 0 && (
                <Text className="text-slate-500">
                  Turn on your Heltec and make sure the Meshtastic app is not connected to it.
                </Text>
              )}
            </>
          ) : (
            <>
              <Row label="Node ID" value={info.nodeId} />
              <Row label="Name" value={info.longName} />
              <Row label="Short name" value={info.shortName} />
              <Row label="Hardware" value={info.hwModel} />
              <Row label="Battery" value={formatBattery(info.batteryLevel) ?? "Reading…"} />
              <Row label="Firmware" value={info.firmwareVersion} />
            </>
          )}
        </Section>

        <Section title="Role">
          <View className="flex-row gap-2">
            {(["hiker", "base"] as const).map((r) => (
              <Pressable
                key={r}
                onPress={() => setRole(r)}
                className={`flex-1 items-center rounded-lg py-3 ${role === r ? "bg-emerald-600" : "bg-slate-200"}`}
              >
                <Text className={`font-semibold ${role === r ? "text-white" : "text-slate-900"}`}>
                  {r === "hiker" ? "Hiker" : "Base"}
                </Text>
              </Pressable>
            ))}
          </View>
          {role === "base" && (
            <View className="flex-row items-center justify-between">
              <Text className="text-slate-700">Signal-loss alert (minutes)</Text>
              <TextInput
                value={threshold}
                onChangeText={setThreshold}
                keyboardType="number-pad"
                maxLength={3}
                className="w-20 rounded-lg bg-slate-100 px-3 py-2 text-center text-slate-900"
              />
            </View>
          )}
        </Section>

        <Section title="Channel">
          {!ready ? (
            <Text className="text-slate-500">Connect to your device first.</Text>
          ) : role === "base" ? (
            qrUrl ? (
              <>
                <Text className="text-slate-700">
                  Hikers scan this to join channel "{info.channel0?.name || "(no name)"}".
                </Text>
                <ChannelQr url={qrUrl} />
              </>
            ) : (
              <>
                <Text className="text-amber-700">
                  This device uses the default public channel key. Make a private channel before
                  sharing it with hikers.
                </Text>
                <Button label="Make private channel" onPress={onMakePrivate} disabled={busy} />
              </>
            )
          ) : scannerOpen ? (
            <QrScanner onScanned={onScanned} onCancel={() => setScannerOpen(false)} />
          ) : (
            <>
              <Text className="text-slate-700">
                Current channel: {info.channel0?.name || "(default)"}
              </Text>
              <Button
                label="Scan channel QR"
                onPress={() => {
                  setChannelMsg(null);
                  setScannerOpen(true);
                }}
                disabled={busy}
              />
            </>
          )}
          {channelMsg && <Text className="text-slate-700">{channelMsg}</Text>}
        </Section>

        <OfflineMapSection />

        <Section title="Pairing">
          {pairing && (
            <Text className="text-slate-700">
              Paired {new Date(pairing.pairedAt).toLocaleString()} as {pairing.role}
            </Text>
          )}
          <Button label="Save" onPress={onSave} disabled={!ready || busy} />
          {(pairing || status !== "idle") && (
            <Button label="Forget device" tone="danger" onPress={() => void run(forget)} disabled={busy} />
          )}
        </Section>
      </ScrollView>
    </SafeAreaView>
  );
}
