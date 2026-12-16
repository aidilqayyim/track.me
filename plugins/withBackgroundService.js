// Expo config plugin for react-native-background-actions, which ships no plugin of its own.
// Declares its foreground service as "connectedDevice" (a Bluetooth link, no time limit;
// "dataSync" is capped at 6 hours on Android 15+) and adds the permissions it needs.
// Lives here so `expo prebuild --clean` keeps it.
const { AndroidConfig, withAndroidManifest } = require("expo/config-plugins");

const SERVICE = "com.asterinet.react.bgactions.RNBackgroundActionsTask";
const PERMISSIONS = [
  "android.permission.FOREGROUND_SERVICE",
  "android.permission.FOREGROUND_SERVICE_CONNECTED_DEVICE",
  "android.permission.POST_NOTIFICATIONS",
  // React Native's HeadlessJsTaskService, which the service extends, takes a wake lock on start.
  "android.permission.WAKE_LOCK",
];

module.exports = function withBackgroundService(config) {
  config = AndroidConfig.Permissions.withPermissions(config, PERMISSIONS);
  return withAndroidManifest(config, (cfg) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    app.service = (app.service ?? []).filter((s) => s.$["android:name"] !== SERVICE);
    app.service.push({
      $: {
        "android:name": SERVICE,
        "android:foregroundServiceType": "connectedDevice",
        "android:exported": "false",
      },
    });
    return cfg;
  });
};
