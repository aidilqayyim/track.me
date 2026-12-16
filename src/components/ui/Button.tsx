import { View } from "react-native";
import { Icon, type IconName } from "./Icon";
import { PressableScale } from "./PressableScale";
import { Text } from "./Text";
import { colors } from "./theme";

export type ButtonTone = "primary" | "success" | "danger" | "plain";

const LOOK: Record<ButtonTone, { bg: string; fg: string; icon: string }> = {
  primary: { bg: "bg-info-soft", fg: "text-info", icon: colors.info },
  success: { bg: "bg-ok-soft", fg: "text-ok", icon: colors.ok },
  danger: { bg: "bg-danger-soft", fg: "text-danger", icon: colors.danger },
  plain: { bg: "bg-card-alt", fg: "text-ink", icon: colors.ink },
};

type Props = {
  label: string;
  onPress(): void;
  disabled?: boolean;
  tone?: ButtonTone;
  icon?: IconName;
  /** Grow to fill a row. */
  grow?: boolean;
};

/** Soft pill button. */
export function Button({ label, onPress, disabled = false, tone = "primary", icon, grow }: Props) {
  const look = LOOK[tone];
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      containerClassName={grow ? "flex-1" : undefined}
      className={`min-h-[46px] flex-row items-center justify-center gap-2 rounded-2xl px-4 py-3 ${look.bg} ${disabled ? "opacity-45" : ""}`}
    >
      {icon && (
        <View>
          <Icon name={icon} size={20} color={look.icon} />
        </View>
      )}
      <Text className={`text-sm font-semibold ${look.fg}`}>{label}</Text>
    </PressableScale>
  );
}

/** Two-way choice, such as Hiker / Base. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange(v: T): void;
}) {
  return (
    <View className="flex-row gap-1 rounded-2xl bg-card-alt p-1">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <PressableScale
            key={o.value}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            containerClassName="flex-1"
            className={`items-center rounded-xl py-2.5 ${on ? "bg-info-soft" : ""}`}
          >
            <Text className={`font-semibold ${on ? "text-info" : "text-muted"}`}>{o.label}</Text>
          </PressableScale>
        );
      })}
    </View>
  );
}
