import { View } from "react-native";
import { Icon, type IconName } from "./Icon";
import { BusyText } from "./LoadingText";
import { PressableScale } from "./PressableScale";
import { Text } from "./Text";
import { colors } from "./theme";

export type ButtonTone = "primary" | "success" | "danger" | "plain";

const LOOK: Record<ButtonTone, { bg: string; fg: string; icon: string }> = {
  primary: { bg: "bg-info-soft", fg: "text-info-text", icon: colors.infoText },
  success: { bg: "bg-ok-soft", fg: "text-ok", icon: colors.ok },
  danger: { bg: "bg-danger-soft", fg: "text-danger", icon: colors.danger },
  plain: { bg: "bg-card-alt", fg: "text-ink", icon: colors.ink },
};

type Props = {
  label: string;
  onPress(): void;
  disabled?: boolean;
  /** Still working on the last tap: no more taps, and `busyLabel` shows with moving dots. */
  busy?: boolean;
  busyLabel?: string;
  tone?: ButtonTone;
  icon?: IconName;
  /** Grow to fill a row. */
  grow?: boolean;
};

/** Soft pill button. */
export function Button({ label, onPress, disabled = false, busy = false, busyLabel = label, tone = "primary", icon, grow }: Props) {
  const look = LOOK[tone];
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      containerClassName={grow ? "flex-1" : undefined}
      className={`min-h-[46px] flex-row items-center justify-center gap-2 rounded-2xl px-4 py-3 ${look.bg} ${disabled && !busy ? "opacity-45" : ""}`}
    >
      {icon && (
        <View>
          <Icon name={icon} size={20} color={look.icon} />
        </View>
      )}
      <BusyText busy={busy} label={label} busyLabel={busyLabel} className={`text-sm font-semibold ${look.fg}`} />
    </PressableScale>
  );
}

/** Two-way choice, such as Hiker / Base. null: nothing chosen yet. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T | null;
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
            className="items-center py-2.5"
          >
            {/* Its own view: Android draws square corners when a colour is added to one already on screen. */}
            {on && <View className="absolute inset-0 rounded-xl bg-info" />}
            <Text className={`font-semibold ${on ? "text-white" : "text-muted"}`}>{o.label}</Text>
          </PressableScale>
        );
      })}
    </View>
  );
}
