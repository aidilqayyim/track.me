// Round avatar for a person in the chat: the device's short name on a colour taken from its node
// ID, so each person keeps one colour. "Everyone" gets a group icon.
import { View } from "react-native";
import { Icon } from "@/components/ui/Icon";
import { Text } from "@/components/ui/Text";
import { colors } from "@/components/ui/theme";

// Calm, readable with white text, and never the danger red (red means SOS).
const PALETTE = ["#2563eb", "#14713a", "#8a5a06", "#7c3aed", "#0e7490", "#9d174d", "#4d7c0f", "#5b4636"];

export function avatarColor(nodeId: string): string {
  let h = 0;
  for (const ch of nodeId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

type Props = { nodeId?: string; shortName?: string; everyone?: boolean; online?: boolean; size?: number };

export function Avatar({ nodeId, shortName, everyone, online, size = 48 }: Props) {
  const label = (shortName || nodeId?.slice(-4) || "?").slice(0, 4);
  return (
    <View style={{ width: size, height: size }}>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: everyone ? colors.infoSoft : avatarColor(nodeId ?? ""),
        }}
        className="items-center justify-center"
      >
        {everyone ? (
          <Icon name="users" size={size * 0.5} color={colors.info} />
        ) : (
          // Always fits its circle: the full name is written beside it.
          <Text allowFontScaling={false} className="font-bold text-white" style={{ fontSize: size * (label.length > 2 ? 0.26 : 0.34) }}>
            {label}
          </Text>
        )}
      </View>
      {online && (
        <View
          accessibilityLabel="Online"
          className="absolute bottom-0 right-0 rounded-full border-2 border-card bg-ok"
          style={{ width: size * 0.3, height: size * 0.3 }}
        />
      )}
    </View>
  );
}
