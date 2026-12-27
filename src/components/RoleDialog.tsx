// "Please choose a role": shown once a new device has connected (user, 2026-12-28). Confirm saves the
// pairing, which starts the trip. A saved device that reconnects doesn't ask again.
import { useEffect, useState } from "react";
import { View } from "react-native";
import { Segmented } from "@/components/ui/Button";
import { FadeModal } from "@/components/ui/FadeModal";
import { BusyText } from "@/components/ui/LoadingText";
import { PressableScale } from "@/components/ui/PressableScale";
import { Text } from "@/components/ui/Text";
import { useDevice } from "@/context/DeviceContext";
import { needsRole } from "@/lib/mesh/connectView";
import type { Role } from "@/lib/pairingStore";
import { DEFAULT_THRESHOLD } from "@/lib/signalLossSetting";

export function RoleDialog() {
  const { status, info, pairing, savePairingSettings } = useDevice();
  const visible = needsRole(status, info.nodeId, pairing);
  const [role, setRole] = useState<Role | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Every new device starts with nothing chosen.
  useEffect(() => {
    if (!visible) return;
    setRole(null);
    setError(null);
  }, [visible]);

  const confirm = async () => {
    if (!role) return;
    setSaving(true);
    setError(null);
    try {
      // The signal-loss alert time is set in Settings (base); saving here keeps it.
      await savePairingSettings(role, pairing?.thresholdMinutes ?? DEFAULT_THRESHOLD);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save");
    } finally {
      setSaving(false);
    }
  };

  return (
    // The back button doesn't close it: the device isn't saved until a role is confirmed.
    <FadeModal visible={visible} onRequestClose={() => {}}>
      <View className="flex-1 items-center justify-center bg-black/60 px-5">
        <View className="w-full max-w-[420px] gap-4 rounded-3xl bg-card p-5">
          <Text accessibilityRole="header" className="text-center text-xl font-bold text-ink">
            Please choose a role
          </Text>
          <Segmented<Role>
            options={[
              { value: "hiker", label: "Hiker" },
              { value: "base", label: "Base" },
            ]}
            value={role}
            onChange={setRole}
          />
          {error && <Text className="text-center text-sm text-danger">{error}</Text>}
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Confirm"
            accessibilityState={{ disabled: !role || saving, busy: saving }}
            disabled={!role || saving}
            onPress={() => void confirm()}
            className={`min-h-[50px] items-center justify-center rounded-2xl bg-info px-4 ${role ? "" : "opacity-45"}`}
          >
            <BusyText busy={saving} label="Confirm" busyLabel="Confirming…" className="text-base font-bold text-white" />
          </PressableScale>
        </View>
      </View>
    </FadeModal>
  );
}
