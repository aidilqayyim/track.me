// How a signal-loss notification is shown. Pure, so it can be tested.
// The background service keeps the app's JS running while the phone is locked, so the
// notification handler runs then too: it must only go quiet while the app is on screen.

export type Presentation = {
  shouldShowBanner: boolean;
  shouldShowList: boolean;
  shouldPlaySound: boolean;
  shouldSetBadge: boolean;
};

/** `appState` is React Native's AppState.currentState. */
export function presentationFor(appState: string): Presentation {
  const onScreen = appState === "active";
  return { shouldShowBanner: !onScreen, shouldShowList: true, shouldPlaySound: !onScreen, shouldSetBadge: false };
}

/** Every alert box (Signal lost, SOS, Are you OK?) follows one rule, so a siren and a notification
 * never sound together: the in-app box and siren alert while the app is on screen, and the
 * notification only while it's off screen (a notification posted on screen would be silent, and
 * locking would then leave nothing ringing). `event` is "open" when a box opens (wasActive =
 * isActive = the current state) or "change" when the app goes on or off screen. "clear" comes
 * before the siren starts, and clearing a notification stops its alarm sound. */
export function boxNotice(event: "open" | "change", wasActive: boolean, isActive: boolean, boxOpen: boolean): "show" | "clear" | null {
  if (!boxOpen) return null;
  if (event === "open") return isActive ? null : "show";
  if (wasActive && !isActive) return "show";
  if (!wasActive && isActive) return "clear";
  return null;
}

/** Several boxes posting at once (locking with two open, or two alerts together) must not ring
 * twice: after an alarm, notifications for the next 5 s go to the quiet channel. */
export const RING_GAP_MS = 5000;
export function shouldRing(lastRingMs: number | null, nowMs: number): boolean {
  return lastRingMs === null || nowMs - lastRingMs >= RING_GAP_MS;
}
