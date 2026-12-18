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

/** When the app comes on screen with alert boxes open, their notifications are cleared. Clearing a
 * notification stops its alarm sound, so the in-app siren doesn't play over it. */
export function idsToClearOnShow(wasActive: boolean, isActive: boolean, boxIds: string[]): string[] {
  return !wasActive && isActive ? [...boxIds] : [];
}
