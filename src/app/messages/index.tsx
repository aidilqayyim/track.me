// Messages page: "Everyone" and one row per person, the newest message first. "+" starts a direct message.
import { router, type Href } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { Avatar } from "@/components/chat/Avatar";
import { PersonPicker } from "@/components/chat/PersonPicker";
import { Icon } from "@/components/ui/Icon";
import { Card, Hint, Screen, useTabBarSpace } from "@/components/ui/layout";
import { PressableScale } from "@/components/ui/PressableScale";
import { Text } from "@/components/ui/Text";
import { useChat } from "@/context/ChatContext";
import { useDevice } from "@/context/DeviceContext";
import { usePanel } from "@/context/MapPictureContext";
import { useNodes } from "@/context/NodesContext";
import { EVERYONE, dayLabel, type Conversation } from "@/lib/chat/conversations";
import { sosLineText, sosLines } from "@/lib/chat/sosLines";
import { formatClock, nodeStatus } from "@/lib/mesh/nodes";

const clockOf = (iso: string) => formatClock(Date.parse(iso) / 1000);

function whenOf(iso: string): string {
  const day = dayLabel(iso, Date.now());
  return day === "Today" ? clockOf(iso) : day;
}

function ConversationRow({ c }: { c: Conversation }) {
  const { nameOf } = useChat();
  const { pairing } = useDevice();
  const panel = usePanel();
  const { nodes, nowSec, thresholdMinutes, myNodeNum } = useNodes();
  const ownId = pairing?.nodeId;
  const everyone = c.key === EVERYONE;
  const node = everyone ? undefined : nodes.find((n) => n.nodeId === c.key);
  const online = node ? nodeStatus(node, myNodeNum, nowSec, thresholdMinutes) === "online" : false;

  let preview = everyone ? "No messages yet" : "";
  let sos = false;
  if (c.last) {
    if (c.last.message_type === "sos") {
      const line = sosLines([c.last])[0];
      sos = true;
      preview = line
        ? sosLineText(line, line.nodeId === ownId ? "You" : nameOf(line.nodeId), clockOf(c.last.sent_at), line.nodeId === ownId)
        : c.last.text;
    } else {
      const who = c.last.sender_node_id === ownId ? "You" : everyone ? nameOf(c.last.sender_node_id) : "";
      preview = who ? `${who}: ${c.last.text}` : c.last.text;
    }
  }

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${everyone ? "Everyone" : nameOf(c.key)}${c.unread ? `, ${c.unread} unread` : ""}`}
      onPress={() => router.navigate(`/messages/${c.key}` as Href)}
      pressedScale={0.97}
      style={panel}
      className="flex-row items-center gap-3 rounded-3xl p-4"
    >
      <Avatar everyone={everyone} nodeId={c.key} shortName={node?.shortName} online={online} />
      <View className="flex-1 gap-1">
        <View className="flex-row items-center justify-between gap-2">
          <Text className="shrink text-base font-bold text-ink" numberOfLines={2}>
            {everyone ? "Everyone" : nameOf(c.key)}
          </Text>
          {c.last && <Text className="text-xs text-faint">{whenOf(c.last.sent_at)}</Text>}
        </View>
        <View className="flex-row items-center justify-between gap-2">
          <Text className={`shrink text-sm ${sos ? "font-semibold text-danger" : "text-muted"}`} numberOfLines={2}>
            {preview}
          </Text>
          {c.unread > 0 && (
            <View className="min-w-[24px] items-center rounded-full bg-info-text px-2 py-0.5">
              <Text className="text-xs font-bold text-white">{c.unread}</Text>
            </View>
          )}
        </View>
      </View>
    </PressableScale>
  );
}

export default function MessagesScreen() {
  const { conversations } = useChat();
  const { pairing } = useDevice();
  const [picking, setPicking] = useState(false);
  const bottom = useTabBarSpace();

  return (
    <View className="flex-1">
      <Screen title="Messages">
        {!pairing && (
          <Card>
            <Hint>Pair with your device on the Connect page to start chatting.</Hint>
          </Card>
        )}
        {pairing && conversations.map((c) => <ConversationRow key={c.key} c={c} />)}
      </Screen>
      {pairing && (
        <View className="absolute right-5" style={{ bottom }}>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="New message"
            onPress={() => setPicking(true)}
            className="h-14 w-14 items-center justify-center rounded-full bg-info shadow-lg"
          >
            <Icon name="plus" size={26} color="#ffffff" />
          </PressableScale>
        </View>
      )}
      <PersonPicker visible={picking} onClose={() => setPicking(false)} />
    </View>
  );
}
