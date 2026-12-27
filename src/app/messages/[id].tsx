// One conversation: "everyone" (channel 0) or a node ID (direct messages). Own messages on the
// right with their status mark; SOS lines in "Everyone"; quick replies and the text box below.
import { router, useFocusEffect, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useMemo } from "react";
import { Alert, FlatList, KeyboardAvoidingView, View } from "react-native";
import { Avatar } from "@/components/chat/Avatar";
import { Bubble, DayPill, SosLineRow } from "@/components/chat/Bubble";
import { Composer } from "@/components/chat/Composer";
import { Icon } from "@/components/ui/Icon";
import { TITLE_STRIP, useTabBarBottom } from "@/components/ui/layout";
import { PressableScale } from "@/components/ui/PressableScale";
import { Text } from "@/components/ui/Text";
import { colors } from "@/components/ui/theme";
import { useAlerts } from "@/context/AlertsContext";
import { useChat } from "@/context/ChatContext";
import { useDevice } from "@/context/DeviceContext";
import { useNodes } from "@/context/NodesContext";
import { useTopBarsHeight, useTopSpace } from "@/context/TopBarsContext";
import { EVERYONE, dayLabel } from "@/lib/chat/conversations";
import { sosLineText, type SosLine } from "@/lib/chat/sosLines";
import { chatMemberCount, formatAgo, formatClock, nodeStatus } from "@/lib/mesh/nodes";
import type { LocalMessage } from "@/lib/sync/db";

type Item =
  | { kind: "day"; key: string; label: string }
  | { kind: "msg"; key: string; at: string; m: LocalMessage }
  | { kind: "sos"; key: string; at: string; line: SosLine };

const clockOf = (iso: string) => formatClock(Date.parse(iso) / 1000);

export default function ThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const key = id ?? EVERYONE;
  const everyone = key === EVERYONE;
  const chat = useChat();
  const { rowsFor, sosLinesFor, send, resend, hide, markRead, setOpenThread, waitMs, quickReplies, nameOf } = chat;
  const { pairing } = useDevice();
  const { nodes, nowSec, thresholdMinutes, myNodeNum } = useNodes();
  const { focusNode } = useAlerts();
  const top = useTopSpace();
  const barsHeight = useTopBarsHeight();
  // Room under the message box: as much as under the navigation bar.
  const bottom = useTabBarBottom();
  const ownId = pairing?.nodeId;

  useFocusEffect(
    useCallback(() => {
      setOpenThread(key);
      markRead(key);
      return () => setOpenThread(null);
    }, [key, setOpenThread, markRead]),
  );

  const items = useMemo<Item[]>(() => {
    const entries: Exclude<Item, { kind: "day" }>[] = rowsFor(key)
      .filter((m) => m.message_type === "chat")
      .map((m) => ({ kind: "msg", key: `m-${m.sender_node_id}-${m.packet_id}`, at: m.sent_at, m }));
    if (everyone) {
      for (const line of sosLinesFor()) {
        entries.push({ kind: "sos", key: `s-${line.nodeId}-${line.kind}-${line.at}`, at: line.at, line });
      }
    }
    entries.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
    const out: Item[] = [];
    let day = "";
    const now = Date.now();
    for (const e of entries) {
      const label = dayLabel(e.at, now);
      if (label !== day) {
        day = label;
        out.push({ kind: "day", key: `d-${e.at}`, label });
      }
      out.push(e);
    }
    // Newest first: the list is inverted, so it opens at the newest message.
    return out.reverse();
  }, [rowsFor, sosLinesFor, key, everyone]);

  const node = everyone ? undefined : nodes.find((n) => n.nodeId === key);
  const pairedSec = pairing ? Date.parse(pairing.pairedAt) / 1000 : 0;
  const memberCount = chatMemberCount(nodes, myNodeNum, pairedSec);
  const title = everyone ? "Everyone" : nameOf(key);
  const subtitle = everyone
    ? `${memberCount} ${memberCount === 1 ? "device" : "devices"}`
    : `heard ${formatAgo(node?.lastHeard, nowSec)}`;

  const onFailed = (m: LocalMessage) =>
    Alert.alert("Message not sent", m.text, [
      { text: "Send again", onPress: () => void resend(m) },
      { text: "Delete from this phone", style: "destructive", onPress: () => void hide(m) },
      { text: "Cancel", style: "cancel" },
    ]);

  const goBack = () => (router.canGoBack() ? router.back() : router.navigate("/messages" as Href));

  const render = ({ item }: { item: Item }) => {
    if (item.kind === "day") return <DayPill label={item.label} />;
    if (item.kind === "sos") {
      const l = item.line;
      const own = l.nodeId === ownId;
      return (
        <SosLineRow
          text={sosLineText(l, own ? "You" : nameOf(l.nodeId), clockOf(l.at), own)}
          onPress={() => focusNode(l.nodeId)}
        />
      );
    }
    const own = item.m.sender_node_id === ownId;
    return (
      <Bubble
        m={item.m}
        own={own}
        senderName={everyone && !own ? nameOf(item.m.sender_node_id) : undefined}
        onFailedPress={() => onFailed(item.m)}
      />
    );
  };

  return (
    // The offset: this page starts under the bars, not at the top of the screen.
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={barsHeight} className="flex-1">
      {/* As tall as the other pages' title strip. */}
      <View
        className="flex-row items-center gap-3 border-b border-line px-3"
        style={{ marginTop: top, minHeight: TITLE_STRIP }}
      >
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={goBack}
          android_ripple={{ color: colors.line, borderless: true, radius: 22 }}
          pressedScale={0.85}
          hitSlop={8}
          // The touch area is as tall as the strip; the arrow sits in its middle.
          className="flex-1 justify-center p-2"
        >
          <Icon name="back" size={24} color={colors.ink} />
        </PressableScale>
        <Avatar
          everyone={everyone}
          nodeId={key}
          shortName={node?.shortName}
          size={40}
          online={node ? nodeStatus(node, myNodeNum, nowSec, thresholdMinutes) === "online" : false}
        />
        <View className="flex-1">
          <Text accessibilityRole="header" className="text-lg font-bold text-ink" numberOfLines={2}>
            {title}
          </Text>
          <Text className="text-xs text-ink">{subtitle}</Text>
        </View>
      </View>
      {items.length === 0 ? (
        <View className="flex-1 justify-center">
          <Text className="text-center text-ink">No messages yet</Text>
        </View>
      ) : (
        <FlatList
          inverted
          data={items}
          keyExtractor={(i) => i.key}
          renderItem={render}
          contentContainerClassName="gap-3 px-4 py-4"
          keyboardShouldPersistTaps="handled"
        />
      )}
      {pairing ? (
        <View style={{ paddingBottom: bottom }}>
          <Composer quickReplies={quickReplies} waitMs={waitMs} onSend={(t) => void send(key, t)} />
        </View>
      ) : (
        <Text className="p-4 text-center text-ink">Pair with your device to send messages.</Text>
      )}
    </KeyboardAvoidingView>
  );
}
