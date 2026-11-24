import { Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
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
      className={`px-4 pb-2 ${isError ? "bg-red-600" : "bg-amber-500"}`}
    >
      <Text className="text-center text-sm font-medium text-white">{text}</Text>
    </View>
  );
}
