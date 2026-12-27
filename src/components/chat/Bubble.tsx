// One chat message. Own: blue on the right, with time and status mark. Theirs: a card colour on the left.
import { View } from "react-native";
import { Icon } from "@/components/ui/Icon";
import { PressableScale } from "@/components/ui/PressableScale";
import { Text } from "@/components/ui/Text";
import { colors } from "@/components/ui/theme";
import { usePanel } from "@/context/MapPictureContext";
import { formatClock } from "@/lib/mesh/nodes";
import type { LocalMessage } from "@/lib/sync/db";

const clockOf = (iso: string) => formatClock(Date.parse(iso) / 1000);

function Mark({ status }: { status: LocalMessage["status"] }) {
  switch (status) {
    case "pending":
      return <Icon name="clock" size={14} color={colors.muted} />;
    case "sent":
      return <Icon name="check" size={14} color={colors.muted} />;
    case "delivered":
      return <Icon name="checks" size={14} color={colors.infoText} />;
    case "failed":
      return (
        <View className="h-4 w-4 items-center justify-center rounded-full bg-danger">
          <Text className="text-[10px] font-extrabold text-white">!</Text>
        </View>
      );
    default:
      return null;
  }
}

const LABEL: Record<string, string> = {
  pending: "Waiting to send",
  sent: "Sent",
  delivered: "Delivered",
  failed: "Not sent. Tap for options",
};

type Props = { m: LocalMessage; own: boolean; senderName?: string; onFailedPress?(): void };

export function Bubble({ m, own, senderName, onFailedPress }: Props) {
  const panel = usePanel();
  const failed = own && m.status === "failed";
  const body = (
    <View className={`max-w-[80%] ${own ? "self-end items-end" : "self-start items-start"}`}>
      {senderName && <Text className="mb-1 ml-3 text-xs font-semibold text-ink">{senderName}</Text>}
      <View
        style={own ? undefined : panel}
        className={`rounded-3xl px-4 py-2.5 ${own ? "rounded-br-md bg-info-text" : "rounded-bl-md"}`}
      >
        <Text className={`text-[15px] leading-5 ${own ? "text-white" : "text-ink"}`}>{m.text}</Text>
      </View>
      <View className={`mt-1 flex-row items-center gap-1 ${own ? "mr-2" : "ml-3"}`}>
        <Text className="text-[11px] text-ink">{clockOf(m.sent_at)}</Text>
        {own && <Mark status={m.status} />}
      </View>
    </View>
  );
  if (!failed) return <View accessibilityLabel={own && m.status ? LABEL[m.status] : undefined}>{body}</View>;
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={LABEL.failed} onPress={onFailedPress} pressedScale={0.97}>
      {body}
    </PressableScale>
  );
}

/** A red SOS line in "Everyone", centred. Tap: the Map on that hiker. */
export function SosLineRow({ text, onPress }: { text: string; onPress(): void }) {
  return (
    <PressableScale accessibilityRole="button" onPress={onPress} pressedScale={0.97} className="items-center">
      <View className="rounded-full bg-danger-soft px-4 py-1.5">
        <Text className="text-center text-xs font-semibold text-danger">{text}</Text>
      </View>
    </PressableScale>
  );
}

/** "Today" / "Yesterday" / "18 Dec" between days. */
export function DayPill({ label }: { label: string }) {
  return (
    <View className="items-center">
      <Text className="rounded-full bg-card-alt px-3 py-1 text-xs font-medium text-muted">{label}</Text>
    </View>
  );
}
