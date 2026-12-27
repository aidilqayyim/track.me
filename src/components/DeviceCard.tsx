// The card at the top of the Connect page: no device, connecting, or the connected device's details
// (user, 2026-12-28, after the Meshtastic app's Connect page).
import type { ReactNode } from "react";
import { View } from "react-native";
import { Avatar } from "@/components/chat/Avatar";
import { Battery } from "@/components/ui/Battery";
import { Icon } from "@/components/ui/Icon";
import { LoadingText } from "@/components/ui/LoadingText";
import { PressableScale } from "@/components/ui/PressableScale";
import { SignalBars } from "@/components/ui/SignalBars";
import { Card } from "@/components/ui/layout";
import { Text } from "@/components/ui/Text";
import { colors } from "@/components/ui/theme";
import { useDevice } from "@/context/DeviceContext";
import { connectionStateText } from "@/lib/barText";
import { presetText, signalLevel } from "@/lib/mesh/connectView";
import type { FoundDevice } from "@/lib/mesh/link";

type Props = {
  /** The device just tapped in the list, shown while it connects. */
  picked: FoundDevice | null;
  rssi: number | null;
  busy: boolean;
  onForget(): void;
};

export function DeviceCard({ picked, rssi, busy, onForget }: Props) {
  const { status, info, pairing, connectionName } = useDevice();
  const name = connectionName ?? picked?.name;

  if (status === "idle" || status === "error") {
    return (
      <Card>
        <BigState icon={<Icon name="unlinked" size={64} color={colors.danger} />} text="No device connected" />
        {pairing && <Leave label="Forget device" busy={busy} onPress={onForget} />}
      </Card>
    );
  }

  if (status !== "ready") {
    return (
      <Card>
        {!pairing && name ? (
          <View className="flex-row items-center gap-4">
            <Avatar size={84} />
            <View className="flex-1 gap-1">
              <ConnectionName name={name} />
              <Signal rssi={picked?.rssi ?? null} />
              <LoadingText text={connectionStateText(status)} className="text-sm font-semibold text-warn" />
            </View>
          </View>
        ) : (
          <BigState
            icon={<Icon name="connect" size={64} color={colors.warn} />}
            text={connectionStateText(status)}
            warn
          />
        )}
        <Leave label={pairing ? "Forget device" : "Cancel"} busy={busy} onPress={onForget} />
      </Card>
    );
  }

  const preset = presetText(info.lora);
  return (
    <Card>
      <View className="flex-row items-center gap-4">
        <View className="items-center gap-2">
          <Avatar nodeId={info.nodeId} shortName={info.shortName} size={84} />
          {info.batteryLevel !== undefined && <Battery level={info.batteryLevel} />}
        </View>
        <View className="flex-1 gap-1">
          <Text className="text-lg font-bold text-ink">{info.longName ?? info.nodeId}</Text>
          {name && <ConnectionName name={name} />}
          <Signal rssi={rssi} />
          {info.firmwareVersion && <Detail>Firmware: {info.firmwareVersion}</Detail>}
          {preset && <Detail>Preset: {preset}</Detail>}
          {pairing && pairing.nodeId === info.nodeId && (
            <Detail>Role: {pairing.role === "base" ? "Base" : "Hiker"}</Detail>
          )}
          <Text className="text-sm font-semibold text-ok">Connected</Text>
        </View>
      </View>
      <Leave label="Forget device" busy={busy} onPress={onForget} />
    </Card>
  );
}

function BigState({ icon, text, warn = false }: { icon: ReactNode; text: string; warn?: boolean }) {
  return (
    <View className="min-h-[96px] flex-row items-center gap-5 px-2">
      {icon}
      <View className="flex-1">
        {warn ? (
          <LoadingText text={text} className="text-base font-semibold text-warn" />
        ) : (
          <Text className="text-base font-semibold text-ink">{text}</Text>
        )}
      </View>
    </View>
  );
}

function Detail({ children }: { children: ReactNode }) {
  return <Text className="text-sm text-muted">{children}</Text>;
}

function ConnectionName({ name }: { name: string }) {
  return <Detail>Connection name: {name}</Detail>;
}

/** The Bluetooth label, with its icon. */
export function BluetoothLabel() {
  return (
    <View className="flex-row items-center gap-1.5">
      <Icon name="bluetooth" size={16} color={colors.info} />
      <Text className="text-sm text-muted">Bluetooth</Text>
    </View>
  );
}

function Signal({ rssi }: { rssi: number | null }) {
  return (
    <View className="flex-row items-center gap-3">
      <BluetoothLabel />
      <SignalBars level={signalLevel(rssi)} size={18} />
    </View>
  );
}

/** The last row of the card, under a line: leaves this device. */
function Leave({ label, busy, onPress }: { label: string; busy: boolean; onPress(): void }) {
  return (
    <View className="border-t border-line pt-1">
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: busy }}
        disabled={busy}
        onPress={onPress}
        className={`min-h-[44px] flex-row items-center gap-3 ${busy ? "opacity-45" : ""}`}
      >
        <Icon name={label === "Cancel" ? "close" : "unlinked"} size={20} color={colors.danger} />
        <Text className="font-semibold text-danger">{label}</Text>
      </PressableScale>
    </View>
  );
}
