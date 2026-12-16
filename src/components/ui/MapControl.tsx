// Round floating button on the map.
import { View } from "react-native";
import { Icon, type IconName } from "./Icon";
import { PressableScale } from "./PressableScale";
import { colors } from "./theme";

const SHADOW = {
  shadowColor: colors.ink,
  shadowOffset: { width: 0, height: 4 },
  shadowOpacity: 0.16,
  shadowRadius: 9,
  elevation: 4,
};

type Props = { icon: IconName; label: string; onPress(): void; color?: string; active?: boolean };

export function MapControl({ icon, label, onPress, color = colors.info, active = false }: Props) {
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      pressedScale={0.88}
      style={SHADOW}
      className={`h-12 w-12 items-center justify-center rounded-full border border-line ${active ? "bg-info-soft" : "bg-card"}`}
    >
      <View>
        <Icon name={icon} size={23} color={color} />
      </View>
    </PressableScale>
  );
}

export const MAP_SHADOW = SHADOW;
