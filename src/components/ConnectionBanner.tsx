import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/ui/Text";
import { useDevice } from "@/context/DeviceContext";

const TEXT = {
  connecting: "Connecting…",
  syncing: "Syncing device…",
  reconnecting: "Reconnecting…",
} as const;

export function ConnectionBanner() {
  const { status, error } = useDevice();
  const insets = useSafeAreaInsets();
  if (status === "idle" || status === "ready") return null;
  const isError = status === "error";
  const text = isError ? (error ?? "Device error") : TEXT[status];
  return (
    <View
      style={{ paddingTop: insets.top + 6 }}
      className={`border-b border-line px-4 pb-2 ${isError ? "bg-danger-soft" : "bg-warn-soft"}`}
    >
      <Text className={`text-center text-sm font-semibold ${isError ? "text-danger" : "text-warn"}`}>{text}</Text>
    </View>
  );
}
