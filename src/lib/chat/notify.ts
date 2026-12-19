// Chat notifications (Phase 6): a normal message notification, never the siren or the alarm
// channels. Posted only while the app is off screen; the caller checks that.
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import type { ConvKey } from "@/lib/chat/conversations";

const CHANNEL = "messages-v1";
let ready: Promise<unknown> | null = null;

export function setupChatNotifications() {
  if (Platform.OS !== "android" || ready) return;
  ready = Notifications.setNotificationChannelAsync(CHANNEL, {
    name: "Messages",
    description: "New chat messages, and another hiker's SOS",
    importance: Notifications.AndroidImportance.HIGH,
    // No `sound` key: left out, the channel uses the phone's normal notification sound.
    // ("default" here is read as a file name and logs "Custom sound 'default' not found".)
    enableVibrate: true,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
  }).catch((e) => console.warn("[chat] channel", e));
}

async function post(identifier: string, title: string, body: string, data: Record<string, string>) {
  if (Platform.OS !== "android") return;
  await ready;
  await Notifications.scheduleNotificationAsync({
    identifier,
    content: { title, body, sound: "default", data },
    trigger: { channelId: CHANNEL },
  }).catch((e) => console.warn("[chat] notify", e));
}

const chatId = (key: ConvKey) => `chat-${key}`;

/** One per conversation, replaced by the newest message. */
export const showChatMessage = (key: ConvKey, title: string, body: string) =>
  post(chatId(key), title, body, { kind: "chat", key });

/** Hiker phones: another hiker's SOS started or ended. */
export const showSosNotice = (nodeId: string, title: string, body: string) =>
  post(`chat-sos-${nodeId}`, title, body, { kind: "chat-sos", nodeId });

export async function clearChat(key: ConvKey) {
  if (Platform.OS !== "android") return;
  await Notifications.dismissNotificationAsync(chatId(key)).catch(() => {});
}

export type ChatTap = { kind: "chat"; key: string } | { kind: "chat-sos"; nodeId: string };

function tapOf(r: Notifications.NotificationResponse | null): ChatTap | null {
  if (!r || r.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return null;
  const d = r.notification.request.content.data;
  if (d?.kind === "chat" && typeof d.key === "string") return { kind: "chat", key: d.key };
  if (d?.kind === "chat-sos" && typeof d.nodeId === "string") return { kind: "chat-sos", nodeId: d.nodeId };
  return null;
}

/** Calls back when a chat notification is tapped, including the one that opened the app. */
export function onChatTapped(cb: (t: ChatTap) => void): () => void {
  if (Platform.OS !== "android") return () => {};
  void Notifications.getLastNotificationResponseAsync()
    .then((r) => {
      const t = tapOf(r);
      if (!t) return;
      Notifications.clearLastNotificationResponse();
      cb(t);
    })
    .catch(() => {});
  const sub = Notifications.addNotificationResponseReceivedListener((r) => {
    const t = tapOf(r);
    if (t) cb(t);
  });
  return () => sub.remove();
}
