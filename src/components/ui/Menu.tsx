// A list of rows that open other pages, in one card (user, 2026-12-28, after the Meshtastic app's Settings).
import { View } from "react-native";
import { usePanel } from "@/context/MapPictureContext";
import { Icon, type IconName } from "./Icon";
import { SectionTitle } from "./layout";
import { PressableScale } from "./PressableScale";
import { Text } from "./Text";
import { colors } from "./theme";

export type MenuItem = { key: string; label: string; icon: IconName; color?: string; onPress(): void };

const ICON = 22;
const ICON_GAP = 18;

export function Menu({ title, items }: { title?: string; items: MenuItem[] }) {
  const panel = usePanel();
  if (items.length === 0) return null;
  return (
    <View>
      {title && <SectionTitle>{title}</SectionTitle>}
      <View style={panel} className="rounded-3xl px-5 py-1">
        {items.map((item, i) => (
          <View key={item.key}>
            {/* The line starts under the words, not under the icon. */}
            {i > 0 && <View style={{ height: 1, marginLeft: ICON + ICON_GAP, backgroundColor: "rgba(24, 34, 46, 0.14)" }} />}
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={item.label}
              onPress={item.onPress}
              pressedScale={0.97}
              style={{ gap: ICON_GAP }}
              className="min-h-[56px] flex-row items-center"
            >
              <Icon name={item.icon} size={ICON} color={item.color} />
              <Text className="flex-1 py-1 text-base font-medium text-ink">
                {item.label}
              </Text>
              <Icon name="chevron" size={18} color={colors.faint} />
            </PressableScale>
          </View>
        ))}
      </View>
    </View>
  );
}
