// The in-app siren: loops while an alert or SOS box is open and the app is on screen. In the
// background the notification's own alarm sound plays instead. Each box asks for it under its
// own name, and it plays while any of them wants it.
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

const wanted = new Set<string>();

export function startSiren(owner: string) {
  wanted.add(owner);
  try {
    const p = get();
    if (!p.playing) p.play();
  } catch (e) {
    console.warn("[alerts] siren", e);
  }
}

export function stopSiren(owner: string) {
  wanted.delete(owner);
  if (!player || wanted.size > 0) return;
  try {
    player.pause();
    void player.seekTo(0);
  } catch {
    // Nothing to stop.
  }
}
