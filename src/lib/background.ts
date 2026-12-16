// Android foreground service that keeps Track.Me running when it's in the background or the
// screen is locked: the Bluetooth link stays up and the app's timers (sync, last heard) keep
// firing. Android shows a notification while it runs. Start it only while the app is open:
// Android 12+ refuses to start it from the background.
import { PermissionsAndroid, Platform } from "react-native";
import BackgroundService, { type BackgroundTaskOptions } from "react-native-background-actions";
import { SERVICE_TITLE } from "./backgroundText";

const OPTIONS: BackgroundTaskOptions = {
  taskName: "TrackMeKeepAlive",
  taskTitle: SERVICE_TITLE,
  taskDesc: "",
  taskIcon: { name: "ic_launcher", type: "mipmap" },
  color: "#14713a",
  // Must match the manifest entry made by plugins/withBackgroundService.js.
  foregroundServiceType: ["connectedDevice"],
};

// Never finishes by itself. While it is pending, Android counts the app as busy with a
// background task and keeps its timers running. stop() ends it.
const keepAlive = () => new Promise<void>(() => {});

// Start, update and stop run one after another, so a quick stop-then-start can't overlap.
let queue: Promise<void> = Promise.resolve();
function run(job: () => Promise<void>) {
  queue = queue.then(job).catch((e) => console.warn("[background]", e instanceof Error ? e.message : e));
}

const isAndroid = Platform.OS === "android";

/** Starts the service, or updates its text if it is already running. */
export function startBackground(text: string) {
  if (!isAndroid) return;
  run(async () => {
    if (BackgroundService.isRunning()) {
      await BackgroundService.updateNotification({ taskDesc: text });
      return;
    }
    await BackgroundService.start(keepAlive, { ...OPTIONS, taskDesc: text });
  });
}

/** Changes the notification text. Does nothing when the service isn't running. */
export function updateBackground(text: string) {
  if (!isAndroid) return;
  run(async () => {
    if (BackgroundService.isRunning()) await BackgroundService.updateNotification({ taskDesc: text });
  });
}

export function stopBackground() {
  if (!isAndroid) return;
  run(async () => {
    if (BackgroundService.isRunning()) await BackgroundService.stop();
  });
}

/** Android 13+ needs this before the notification shows. The service runs either way. */
export async function requestNotificationPermission(): Promise<boolean> {
  if (!isAndroid || Number(Platform.Version) < 33) return true;
  const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
  if (await PermissionsAndroid.check(permission)) return true;
  return (await PermissionsAndroid.request(permission)) === PermissionsAndroid.RESULTS.GRANTED;
}
