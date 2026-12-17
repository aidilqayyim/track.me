// Signal-loss notifications (Phase 5b-2). Local only, no push. The channel plays the siren as
// an alarm sound, so it rings even when the phone is on silent.
import * as Notifications from "expo-notifications";
import { AppState, Platform } from "react-native";
import { presentationFor } from "./presentation";

// Android fixes a channel's sound when it's created, so a new sound needs a new channel ID.
const CHANNEL = "signal-loss-v1";
const SOUND = "siren.wav";
// The notification's Dismiss button.
const CATEGORY = "signal-loss";
const DISMISS = "dismiss";

let channelReady: Promise<unknown> | null = null;

export function setupAlertNotifications() {
  if (Platform.OS !== "android" || channelReady) return;
  // On screen, the in-app box and siren take over: list it, no banner or sound. Locked or in the
  // background, it pops up and rings (this handler runs then too, kept alive by the service).
  Notifications.setNotificationHandler({
    handleNotification: async () => presentationFor(AppState.currentState ?? "unknown"),
  });
  const category = Notifications.setNotificationCategoryAsync(CATEGORY, [
    { identifier: DISMISS, buttonTitle: "Dismiss", options: { opensAppToForeground: false } },
  ]).catch((e) => console.warn("[alerts] category", e));
  const channel = Notifications.setNotificationChannelAsync(CHANNEL, {
    name: "Signal-loss alerts",
    description: "A hiker has sent no position for the alert time",
    importance: Notifications.AndroidImportance.MAX,
    sound: SOUND,
    audioAttributes: {
      usage: Notifications.AndroidAudioUsage.ALARM,
      contentType: Notifications.AndroidAudioContentType.SONIFICATION,
    },
    enableVibrate: true,
    vibrationPattern: [0, 800, 400, 800, 400, 800],
    bypassDnd: true,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  }).catch((e) => console.warn("[alerts] channel", e));
  channelReady = Promise.all([category, channel]);
}

const idFor = (nodeId: string) => `signal-loss-${nodeId}`;

export async function showSignalLoss(nodeId: string, title: string, body: string) {
  if (Platform.OS !== "android") return;
  await channelReady;
  await Notifications.scheduleNotificationAsync({
    identifier: idFor(nodeId),
    content: {
      title,
      body,
      sound: SOUND,
      priority: Notifications.AndroidNotificationPriority.MAX,
      data: { nodeId },
      categoryIdentifier: CATEGORY,
    },
    trigger: { channelId: CHANNEL },
  }).catch((e) => console.warn("[alerts] notify", e));
}

export async function clearSignalLoss(nodeId: string) {
  if (Platform.OS !== "android") return;
  await Notifications.dismissNotificationAsync(idFor(nodeId)).catch(() => {});
}

/** Calls back with the node ID when Dismiss is tapped on a signal-loss notification. Android
 * leaves the notification up after an action, so this also clears it. */
export function onSignalLossDismissed(cb: (nodeId: string) => void): () => void {
  if (Platform.OS !== "android") return () => {};
  const sub = Notifications.addNotificationResponseReceivedListener((r) => {
    if (r.actionIdentifier !== DISMISS) return;
    const nodeId = r.notification.request.content.data?.nodeId;
    if (typeof nodeId !== "string") return;
    void clearSignalLoss(nodeId);
    cb(nodeId);
  });
  return () => sub.remove();
}
