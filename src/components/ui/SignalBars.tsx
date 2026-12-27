// Three signal bars, for Bluetooth and LoRa (colours: user, 2026-12-28): light green when strong, yellow when fair,
// red when weak, and all three near-black with no signal.
import { View } from "react-native";
import { colors } from "./theme";

const LABEL = ["No signal reading", "Weak signal", "Fair signal", "Strong signal"];
const COLOR = ["#2b323b", "#ef4444", "#facc15", "#33d46b"];

export function SignalBars({ level, size = 20 }: { level: 0 | 1 | 2 | 3; size?: number }) {
  return (
    <View accessible accessibilityLabel={LABEL[level]} className="flex-row items-end gap-1" style={{ height: size }}>
      {[1, 2, 3].map((n) => (
        <View
          key={n}
          style={{
            width: size * 0.24,
            height: size * (n / 3),
            borderRadius: size * 0.12,
            backgroundColor: level === 0 || n <= level ? COLOR[level] : colors.line,
          }}
        />
      ))}
    </View>
  );
}
