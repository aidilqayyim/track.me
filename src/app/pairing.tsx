// Connect: the device card, the list of radios to connect to, and the channel once a role is saved
// (user, 2026-12-28, after the Meshtastic app's Connect page). The role is asked by RoleDialog.
import { getRandomBytes } from "expo-crypto";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { ChannelQr } from "@/components/ChannelQr";
import { BluetoothLabel, DeviceCard } from "@/components/DeviceCard";
import { ForgetDialog } from "@/components/ForgetDialog";
import { QrScanner } from "@/components/QrScanner";
import { Button } from "@/components/ui/Button";
import { BusyText } from "@/components/ui/LoadingText";
import { SignalBars } from "@/components/ui/SignalBars";
import { Icon } from "@/components/ui/Icon";
import { PressableScale } from "@/components/ui/PressableScale";
import { Card, Hint, Notice, Row, Screen } from "@/components/ui/layout";
import { Text } from "@/components/ui/Text";
import { colors } from "@/components/ui/theme";
import { BLE_PERMISSION_TEXT, useDevice } from "@/context/DeviceContext";
import {
  buildChannelUrl,
  isPrivatePsk,
  makePrivateChannel,
  parseChannelUrl,
} from "@/lib/mesh/channelUrl";
import { needsRole, signalLevel } from "@/lib/mesh/connectView";
import { bluetoothIsOn, scanForMeshtastic, type FoundDevice } from "@/lib/mesh/link";
import { requestBlePermissions } from "@/lib/permissions";

const SCAN_MS = 15000;
// How often the signal bars are read while the page is open.
const SIGNAL_MS = 5000;
const BLUETOOTH_OFF_TEXT = "Bluetooth is off. Turn it on to scan for devices.";

const FORGET_FAILED = "Couldn't forget the device. Try again.";

export default function PairingScreen() {
  const { status, info, pairing, connect, forget, readSignal, writeChannel } = useDevice();
  const ready = status === "ready";

  const [found, setFound] = useState<FoundDevice[]>([]);
  const [scanning, setScanning] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const stopScan = useRef<(() => void) | null>(null);

  const [picked, setPicked] = useState<FoundDevice | null>(null);
  const [rssi, setRssi] = useState<number | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [channelMsg, setChannelMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [askForget, setAskForget] = useState(false);
  /** Writing this channel to the device now (it takes 10 s or more). */
  const [writing, setWriting] = useState<"private" | "scanned" | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!ready) return;
      let open = true;
      const read = () => void readSignal().then((v) => open && setRssi(v));
      read();
      const id = setInterval(read, SIGNAL_MS);
      return () => {
        open = false;
        clearInterval(id);
      };
    }, [ready, readSignal]),
  );

  useEffect(() => () => stopScan.current?.(), []);

  const scanTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const endScan = () => {
    clearTimeout(scanTimer.current);
    stopScan.current?.();
    stopScan.current = null;
    setScanning(false);
  };

  const startScan = async () => {
    setNotice(null);
    setFound([]);
    setScanning(true);
    let problem: string | null = null;
    try {
      if (!(await requestBlePermissions())) problem = BLE_PERMISSION_TEXT;
      else if (!(await bluetoothIsOn())) problem = BLUETOOTH_OFF_TEXT;
    } catch (e) {
      problem = e instanceof Error ? e.message : "Couldn't start the scan";
    }
    if (problem) {
      setNotice(problem);
      setScanning(false);
      return;
    }
    stopScan.current = scanForMeshtastic((d) => setFound((list) => [...list, d]));
    scanTimer.current = setTimeout(endScan, SCAN_MS);
  };

  const pick = (d: FoundDevice) => {
    endScan();
    setPicked(d);
    setRssi(d.rssi);
    setFound([]);
    setChannelMsg(null);
    void connect(d.id);
  };

  /** `failed`: what to say when the error has no words of its own. */
  const run = async (fn: () => Promise<void>, failed: string) => {
    setBusy(true);
    setNotice(null);
    try {
      await fn();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : failed);
    } finally {
      setBusy(false);
      setWriting(null);
    }
  };

  const onMakePrivate = () =>
    run(async () => {
      if (!info.lora) throw new Error("Device LoRa settings not read yet");
      setWriting("private");
      await writeChannel(makePrivateChannel(getRandomBytes(32)), info.lora);
    }, "Couldn't make the channel private. Check your device's connection and try again.");

  const onScanned = (data: string) => {
    setScannerOpen(false);
    const parsed = parseChannelUrl(data);
    if (!parsed) {
      setChannelMsg("Not a Track.Me channel QR");
      return;
    }
    void run(async () => {
      setChannelMsg(null);
      setWriting("scanned");
      await writeChannel(parsed.channel0, parsed.lora);
      setChannelMsg(`Channel set: ${parsed.channel0.name || "(no name)"}`);
    }, "Couldn't set the channel. Check your device's connection and scan again.");
  };

  // The channel comes after the role has been confirmed, which saves the device.
  const saved = pairing !== null && !needsRole(status, info.nodeId, pairing);
  const isPrivate = isPrivatePsk(info.channel0?.psk);
  const qrUrl =
    ready && isPrivate && info.channel0 && info.lora ? buildChannelUrl(info.channel0, info.lora) : null;

  return (
    <Screen title="Connect">
      {notice && <Notice>{notice}</Notice>}

      <DeviceCard
        picked={picked}
        rssi={rssi}
        busy={busy}
        // Cancelling a connection that isn't saved yet loses nothing, so it doesn't ask.
        onForget={() => (pairing ? setAskForget(true) : void run(forget, FORGET_FAILED))}
      />
      <ForgetDialog
        visible={askForget}
        busy={busy}
        onCancel={() => setAskForget(false)}
        onForget={() => {
          void run(forget, FORGET_FAILED).finally(() => setAskForget(false));
        }}
      />

      {(status === "idle" || status === "error") && (
        <>
          <View className="mt-2 flex-row items-center justify-between px-2">
            <Text accessibilityRole="header" className="text-lg font-bold text-ink">
              Available radios
            </Text>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="Scan for devices"
              accessibilityState={{ disabled: scanning }}
              disabled={scanning}
              onPress={() => void startScan()}
              className="min-h-[44px] flex-row items-center gap-2"
            >
              <Icon name="connect" size={20} color={colors.infoText} />
              <BusyText busy={scanning} label="Scan" busyLabel="Scanning…" className="font-semibold text-info-text" />
            </PressableScale>
          </View>
          <Card>
            {found.length === 0 && (
              <Hint>
                {scanning
                  ? "Looking for devices nearby…"
                  : "Turn on your Heltec and make sure the Meshtastic app is not connected to it, then tap Scan."}
              </Hint>
            )}
            {found.map((d, i) => (
              <View key={d.id} className={i > 0 ? "border-t border-line pt-3" : ""}>
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel={`Connect to ${d.name}`}
                  onPress={() => pick(d)}
                  pressedScale={0.97}
                  className="min-h-[48px] flex-row items-center justify-between gap-3"
                >
                  <View className="shrink gap-1">
                    <Text className="font-semibold text-info-text">{d.name}</Text>
                    <BluetoothLabel />
                  </View>
                  <SignalBars level={signalLevel(d.rssi)} size={32} />
                </PressableScale>
              </View>
            ))}
          </Card>
        </>
      )}

      {saved && (
        <Card title="Channel">
          {writing ? (
            <Button
              label={writing === "private" ? "Make private channel" : "Scan channel QR"}
              busy
              busyLabel={writing === "private" ? "Making private channel…" : "Writing channel…"}
              onPress={() => {}}
            />
          ) : !ready ? (
            <Hint>Connect to your device first.</Hint>
          ) : pairing.role === "base" ? (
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
      )}
    </Screen>
  );
}
