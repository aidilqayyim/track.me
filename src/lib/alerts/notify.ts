// Signal-loss notifications (Phase 5b-2). Local only, no push. The channel plays the siren as
// an alarm sound, so it rings even when the phone is on silent.
import * as Notifications from "expo-notifications";
import { AppState, Platform } from "react-native";
import { presentationFor, shouldRing } from "./presentation";

// Android fixes a channel's sound when it's created, so a new sound needs a new channel ID.
const CHANNEL = "signal-loss-v1";
const SOUND = "siren.wav";
// Same alerts without a sound, for a notification posted right after another one rang, so two
// boxes never give two alarms (2026-12-18).
const QUIET_CHANNEL = "alerts-quiet-v1";
let lastRingMs: number | null = null;
// The notification's Dismiss button.
const CATEGORY = "signal-loss";
const DISMISS = "dismiss";
// The hiker's "Are you OK?" notification (5b-5), with an "I'm OK" button.
const OK_CATEGORY = "are-you-ok";
const OK_ACTION = "im-ok";
const OK_ID = "are-you-ok";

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
  const okCategory = Notifications.setNotificationCategoryAsync(OK_CATEGORY, [
    { identifier: OK_ACTION, buttonTitle: "I'm OK", options: { opensAppToForeground: false } },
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
  const quiet = Notifications.setNotificationChannelAsync(QUIET_CHANNEL, {
    name: "Alerts (after another alert rang)",
    description: "An alert that came with another one: only the first rings",
    importance: Notifications.AndroidImportance.HIGH,
    sound: null,
    enableVibrate: false,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  }).catch((e) => console.warn("[alerts] channel", e));
  channelReady = Promise.all([category, okCategory, channel, quiet]);
}

/** Posts an alert notification: on the alarm channel, or quietly if another one rang in the last
 * 5 s. */
async function post(identifier: string, title: string, body: string, data: Record<string, string>, categoryIdentifier: string) {
  await channelReady;
  const now = Date.now();
  const ring = shouldRing(lastRingMs, now);
  if (ring) lastRingMs = now;
  await Notifications.scheduleNotificationAsync({
    identifier,
    content: {
      title,
      body,
      sound: ring ? SOUND : false,
      priority: Notifications.AndroidNotificationPriority.MAX,
      data,
      categoryIdentifier,
    },
    trigger: { channelId: ring ? CHANNEL : QUIET_CHANNEL },
  }).catch((e) => console.warn("[alerts] notify", e));
}

/** Signal-loss (5b-2) or SOS (5b-4). Both ring through the same alarm channel. */
export type AlertKind = "signal-loss" | "sos";

const idFor = (kind: AlertKind, nodeId: string) => `${kind}-${nodeId}`;

async function show(kind: AlertKind, nodeId: string, title: string, body: string) {
  if (Platform.OS !== "android") return;
  await post(idFor(kind, nodeId), title, body, { nodeId, kind }, CATEGORY);
}

async function clear(kind: AlertKind, nodeId: string) {
  if (Platform.OS !== "android") return;
  await Notifications.dismissNotificationAsync(idFor(kind, nodeId)).catch(() => {});
}

export const showSignalLoss = (nodeId: string, title: string, body: string) => show("signal-loss", nodeId, title, body);
export const clearSignalLoss = (nodeId: string) => clear("signal-loss", nodeId);
export const showSos = (nodeId: string, title: string, body: string) => show("sos", nodeId, title, body);
export const clearSos = (nodeId: string) => clear("sos", nodeId);

/** Calls back with the node ID when Dismiss is tapped on one kind of notification. Android
 * leaves the notification up after an action, so this also clears it. */
function onDismissed(kind: AlertKind, cb: (nodeId: string) => void): () => void {
  if (Platform.OS !== "android") return () => {};
  const sub = Notifications.addNotificationResponseReceivedListener((r) => {
    if (r.actionIdentifier !== DISMISS) return;
    const data = r.notification.request.content.data;
    if ((data?.kind ?? "signal-loss") !== kind || typeof data?.nodeId !== "string") return;
    void clear(kind, data.nodeId);
    cb(data.nodeId);
  });
  return () => sub.remove();
}

export const onSignalLossDismissed = (cb: (nodeId: string) => void) => onDismissed("signal-loss", cb);
export const onSosDismissed = (cb: (nodeId: string) => void) => onDismissed("sos", cb);

/** Hiker: "Are you OK?" rings through the same alarm channel, with an "I'm OK" button. */
export async function showAreYouOk(title: string, body: string) {
  if (Platform.OS !== "android") return;
  await post(OK_ID, title, body, { kind: "are-you-ok" }, OK_CATEGORY);
}

export async function clearAreYouOk() {
  if (Platform.OS !== "android") return;
  await Notifications.dismissNotificationAsync(OK_ID).catch(() => {});
}

/** Calls back when "I'm OK" is tapped on the notification, and clears it. */
export function onAreYouOkAnswered(cb: () => void): () => void {
  if (Platform.OS !== "android") return () => {};
  const sub = Notifications.addNotificationResponseReceivedListener((r) => {
    if (r.actionIdentifier !== OK_ACTION) return;
    void clearAreYouOk();
    cb();
  });
  return () => sub.remove();
}
