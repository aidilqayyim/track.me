// Expo config plugin: changing Android's text size while the app is open must not restart its screen.
// Without this Android builds the screen again next to the running app, which goes black
// (found 2026-12-28). React Native then sizes the text again by itself.
const { AndroidConfig, withAndroidManifest } = require("expo/config-plugins");

module.exports = function withFontScale(config) {
  return withAndroidManifest(config, (cfg) => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(cfg.modResults);
    const changes = (activity.$["android:configChanges"] ?? "").split("|").filter(Boolean);
    if (!changes.includes("fontScale")) changes.push("fontScale");
    activity.$["android:configChanges"] = changes.join("|");
    return cfg;
  });
};
