import { getRandomBytes } from "expo-crypto";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { ChannelQr } from "@/components/ChannelQr";
import { OfflineMapSection } from "@/components/OfflineMapSection";
import { QrScanner } from "@/components/QrScanner";
import { Button, Segmented } from "@/components/ui/Button";
import { PressableScale } from "@/components/ui/PressableScale";
import { Card, Hint, Notice, Row, Screen } from "@/components/ui/layout";
import { Text, TextInput } from "@/components/ui/Text";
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
    <Screen title="Connect">
      {notice && <Notice>{notice}</Notice>}

      <Card title="Device">
        {status === "idle" || status === "error" ? (
          <>
            <Button
              label={scanning ? "Scanning…" : "Scan for devices"}
              icon="connect"
              onPress={startScan}
              disabled={scanning}
            />
            {found.map((d) => (
              <PressableScale
                key={d.id}
                accessibilityRole="button"
                onPress={() => pick(d)}
                pressedScale={0.97}
                className="flex-row justify-between rounded-2xl bg-card-alt p-4"
              >
                <Text className="font-semibold text-ink">{d.name}</Text>
                <Text className="text-muted">{d.rssi ?? "–"} dBm</Text>
              </PressableScale>
            ))}
            {!scanning && found.length === 0 && (
              <Hint>Turn on your Heltec and make sure the Meshtastic app is not connected to it.</Hint>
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
      </Card>

      <Card title="Role">
        <Segmented<Role>
          options={[
            { value: "hiker", label: "Hiker" },
            { value: "base", label: "Base" },
          ]}
          value={role}
          onChange={setRole}
        />
        {role === "base" && (
          <View className="flex-row items-center justify-between gap-3">
            <Text className="shrink text-ink">Signal-loss alert (minutes)</Text>
            <TextInput
              value={threshold}
              onChangeText={setThreshold}
              keyboardType="number-pad"
              maxLength={3}
              className="w-20 rounded-2xl border border-line bg-card-alt px-3 py-2 text-center text-ink"
            />
          </View>
        )}
      </Card>

      <Card title="Channel">
        {!ready ? (
          <Hint>Connect to your device first.</Hint>
        ) : role === "base" ? (
          qrUrl ? (
            <>
              <Hint>Hikers scan this to join channel "{info.channel0?.name || "(no name)"}".</Hint>
              <ChannelQr url={qrUrl} />
            </>
          ) : (
            <>
              <Notice tone="warn">
                This device uses the default public channel key. Make a private channel before sharing it
                with hikers.
              </Notice>
              <Button label="Make private channel" onPress={onMakePrivate} disabled={busy} />
            </>
          )
        ) : scannerOpen ? (
          <QrScanner onScanned={onScanned} onCancel={() => setScannerOpen(false)} />
        ) : (
          <>
            <Row label="Current channel" value={info.channel0?.name || "(default)"} />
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
        {channelMsg && <Hint>{channelMsg}</Hint>}
      </Card>

      <OfflineMapSection />

      <Card title="Pairing">
        {pairing && (
          <Hint>
            Paired {new Date(pairing.pairedAt).toLocaleString()} as {pairing.role}
          </Hint>
        )}
        <Button label="Save" tone="success" onPress={onSave} disabled={!ready || busy} />
        {(pairing || status !== "idle") && (
          <Button label="Forget device" tone="danger" onPress={() => void run(forget)} disabled={busy} />
        )}
      </Card>
    </Screen>
  );
}
