// The in-app siren: loops while an alert dialog is open and the app is on screen. In the
// background the notification's own alarm sound plays instead.
import { createAudioPlayer, type AudioPlayer } from "expo-audio";

let player: AudioPlayer | null = null;

function get(): AudioPlayer {
  if (!player) {
    player = createAudioPlayer(require("../../../assets/sounds/siren.wav"));
    player.loop = true;
    player.volume = 1;
  }
  return player;
}

export function startSiren() {
  try {
    const p = get();
    if (!p.playing) p.play();
  } catch (e) {
    console.warn("[alerts] siren", e);
  }
}

export function stopSiren() {
  if (!player) return;
  try {
    player.pause();
    void player.seekTo(0);
  } catch {
    // Nothing to stop.
  }
}
