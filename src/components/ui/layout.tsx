// Page, card and row building blocks shared by every screen.
import type { ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "./Text";

export const TAB_BAR_HEIGHT = 60;

/** Gap from the screen bottom to the top of the floating tab bar's offset (the bar sits above this). */
export function useTabBarBottom(): number {
  return Math.max(useSafeAreaInsets().bottom, 24);
}

/** Space the floating tab bar takes at the bottom of a screen, plus a margin. */
export function useTabBarSpace(): number {
  return useTabBarBottom() + TAB_BAR_HEIGHT + 16;
}

type ScreenProps = { title: string; right?: ReactNode; children: ReactNode };

/** Cream page with the brand line and a large title, scrolling above the floating tab bar. */
export function Screen({ title, right, children }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const bottom = useTabBarSpace();
  return (
    <View className="flex-1 bg-page" style={{ paddingTop: insets.top }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="px-5"
        contentContainerStyle={{ paddingBottom: bottom }}
      >
        <View className="flex-row items-center justify-between pb-6 pt-5">
          <View>
            <Text className="mb-3 text-xs font-bold tracking-[2px] text-ok">TRACK.ME</Text>
            <Text accessibilityRole="header" className="text-4xl font-extrabold text-ink">
              {title}
            </Text>
          </View>
          {right}
        </View>
        <View className="gap-3.5">{children}</View>
      </ScrollView>
    </View>
  );
}

export function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View className="gap-3 rounded-3xl bg-card p-5">
      {title && <Text className="text-lg font-bold text-ink">{title}</Text>}
      {children}
    </View>
  );
}

export function Row({ label, value }: { label: string; value?: string | number }) {
  return (
    <View className="flex-row justify-between gap-3">
      <Text className="text-muted">{label}</Text>
      <Text className="shrink text-right font-medium text-ink">{value ?? "–"}</Text>
    </View>
  );
}

/** A short message in a card-coloured box (errors in red). */
export function Notice({ children, tone = "plain" }: { children: ReactNode; tone?: "plain" | "error" | "warn" }) {
  const look =
    tone === "error"
      ? "bg-danger-soft text-danger"
      : tone === "warn"
        ? "bg-warn-soft text-warn"
        : "border border-line bg-card text-ink";
  return <Text className={`rounded-2xl px-4 py-3 text-center text-sm ${look}`}>{children}</Text>;
}

/** Muted helper text inside a card. */
export function Hint({ children }: { children: ReactNode }) {
  return <Text className="text-sm leading-5 text-muted">{children}</Text>;
}
