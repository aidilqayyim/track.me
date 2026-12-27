// A small battery with its level, red when low, or empty with a "?" when it isn't known. On external
// power it only says so.
import { View } from "react-native";
import { formatBattery } from "@/lib/mesh/deviceInfo";
import { Text } from "./Text";

export function Battery({ level }: { level?: number }) {
  const text = formatBattery(level) ?? "?";
  const shown = level ?? 0;
  return (
    <View accessible accessibilityLabel={level === undefined ? "Battery unknown" : `Battery ${text}`} className="flex-row items-center gap-1">
      {shown <= 100 && (
        <View className="h-3 w-6 rounded border border-muted p-px">
          <View className={`h-full rounded-sm ${shown <= 20 ? "bg-danger" : "bg-muted"}`} style={{ width: `${Math.max(0, shown)}%` }} />
        </View>
      )}
      <Text className="text-xs text-muted">{text}</Text>
    </View>
  );
}
