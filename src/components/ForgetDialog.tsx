// "Forget this device?": asked before the saved device is forgotten (user, 2026-12-28).
import { View } from "react-native";
import { Button } from "@/components/ui/Button";
import { FadeModal } from "@/components/ui/FadeModal";
import { Text } from "@/components/ui/Text";

/** `busy`: forgetting now. The box stays until it's done. */
type Props = { visible: boolean; busy: boolean; onCancel(): void; onForget(): void };

export function ForgetDialog({ visible, busy, onCancel, onForget }: Props) {
  return (
    <FadeModal visible={visible} onRequestClose={() => !busy && onCancel()}>
      <View className="flex-1 items-center justify-center bg-black/60 px-5">
        <View className="w-full max-w-[420px] gap-4 rounded-3xl bg-card p-5">
          <Text accessibilityRole="header" className="text-center text-xl font-bold text-ink">
            Forget this device?
          </Text>
          <Text className="text-center text-sm leading-5 text-muted">
            This ends the trip on this phone. When you pair again, Messages and the Log start empty.
          </Text>
          <View className="flex-row gap-3">
            <Button label="Cancel" tone="plain" grow disabled={busy} onPress={onCancel} />
            <Button label="Forget" tone="danger" grow busy={busy} busyLabel="Forgetting…" onPress={onForget} />
          </View>
        </View>
      </View>
    </FadeModal>
  );
}
