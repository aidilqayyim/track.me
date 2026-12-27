// Page, card and row building blocks shared by every screen.
import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useRef, type ComponentRef, type ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePanel } from "@/context/MapPictureContext";
import { useTopSpace } from "@/context/TopBarsContext";
import { Icon } from "./Icon";
import { PressableScale } from "./PressableScale";
import { Text } from "./Text";
import { colors } from "./theme";

// The floating navigation bar (TabBar): its height, and its space at the sides.
export const TAB_BAR_HEIGHT = 60;
export const TAB_BAR_MARGIN = 16;

// The strip at the top of every page but the map: the title's line, and the gap above and below it. It
// grows when a large text size needs more.
const TITLE_LINE = 56;
const TITLE_GAP = 4;
export const TITLE_STRIP = TITLE_LINE + TITLE_GAP * 2;

const TITLE_CLASS = "text-center text-[22px] font-bold tracking-tight text-ink";

/** Gap between the screen's bottom edge and the navigation bar. */
export function useTabBarBottom(): number {
  return Math.max(useSafeAreaInsets().bottom, 24);
}

/** Space the navigation bar takes at the bottom of a screen, plus a margin. */
export function useTabBarSpace(): number {
  return useTabBarBottom() + TAB_BAR_HEIGHT + 16;
}

/** A page: the title in a fixed strip at the top, the content scrolling below it. It has no colour of
 * its own: the blurred map picture shows behind it (MapBackdrop), or plain white without one.
 * `back`: a page inside Settings, with a round back button at the left. `fromTop`: it always opens at
 * its top (the pages stay built, so they would open where they were left). */
type ScreenProps = { title: string; back?: boolean; fromTop?: boolean; children: ReactNode };

export function Screen({ title, back = false, fromTop = false, children }: ScreenProps) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  useFocusEffect(
    useCallback(() => {
      if (fromTop) scroll.current?.scrollTo({ y: 0, animated: false });
    }, [fromTop]),
  );
  const top = useTopSpace();
  const bottom = useTabBarSpace();
  return (
    <View className="flex-1" style={{ paddingTop: top }}>
      <View style={{ minHeight: TITLE_STRIP }} className={`justify-center ${back ? "px-20" : "px-5"}`}>
        {back && <BackButton />}
        <Text accessibilityRole="header" className={TITLE_CLASS}>
          {title}
        </Text>
      </View>
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="gap-3.5 px-5"
        contentContainerStyle={{ paddingBottom: bottom }}
      >
        {children}
      </ScrollView>
    </View>
  );
}

function BackButton() {
  const panel = usePanel();
  return (
    <View className="absolute bottom-0 left-5 top-0 justify-center">
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel="Back"
        onPress={() => (router.canGoBack() ? router.back() : router.navigate("/settings" as Href))}
        hitSlop={8}
        pressedScale={0.88}
        style={panel}
        className="h-11 w-11 items-center justify-center rounded-full"
      >
        <Icon name="back" size={22} color={colors.ink} />
      </PressableScale>
    </View>
  );
}

/** The grey words above a card. */
export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <Text accessibilityRole="header" className="mb-2 ml-5 mt-2 text-sm font-semibold text-muted">
      {children}
    </Text>
  );
}

export function Card({ title, children }: { title?: string; children: ReactNode }) {
  const panel = usePanel();
  return (
    <View style={panel} className="gap-3 rounded-3xl p-5">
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
  const panel = usePanel();
  const look =
    tone === "error"
      ? "bg-danger-soft text-danger"
      : tone === "warn"
        ? "bg-warn-soft text-warn"
        : "text-ink";
  return <Text style={tone === "plain" ? panel : undefined} className={`rounded-2xl px-4 py-3 text-center text-sm ${look}`}>{children}</Text>;
}

// Text size and line height of the explanations and the notes. Rows and buttons are 14 (user, 2026-12-28).
export const INFO_TEXT = "text-[13px] leading-[18px]";
const NOTE_TEXT = "text-[12px] leading-[16px]";

const NOTE = {
  info: "font-medium text-muted",
  warn: "font-semibold text-warn-text",
  alert: "font-semibold text-danger",
  ok: "font-semibold text-ok",
};
export type NoteTone = keyof typeof NOTE;

/** A note in its own colour: grey for extra information, orange for a warning, red for an alert or
 * error, green for something that worked. */
export function Note({ tone, children }: { tone: NoteTone; children: ReactNode }) {
  return <Text className={`${NOTE_TEXT} ${NOTE[tone]}`}>{children}</Text>;
}

/** Muted helper text inside a card. */
export function Hint({ children }: { children: ReactNode }) {
  return <Text className="text-sm leading-5 text-muted">{children}</Text>;
}
