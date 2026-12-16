// Runs the background service while a device is paired. Renders nothing.
import { useEffect, useRef } from "react";
import { AppState, Platform } from "react-native";
import { useDevice } from "@/context/DeviceContext";
import {
  requestNotificationPermission,
  startBackground,
  stopBackground,
  updateBackground,
} from "@/lib/background";
import { serviceText } from "@/lib/backgroundText";

export function BackgroundKeeper() {
  const { pairing, status, info } = useDevice();
  const paired = pairing !== null;
  const text = serviceText(status, info.longName);
  const textRef = useRef(text);
  textRef.current = text;
  const askedRef = useRef(false);

  // Start when paired and the app is open; start again whenever the app comes back to the
  // front (Android may have stopped it). Stop when the device is forgotten.
  useEffect(() => {
    if (Platform.OS !== "android" || !paired) return;
    if (AppState.currentState === "active") startBackground(textRef.current);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") startBackground(textRef.current);
    });
    return () => {
      sub.remove();
      stopBackground();
    };
  }, [paired]);

  useEffect(() => {
    if (paired) updateBackground(text);
  }, [paired, text]);

  // Ask for notification permission once connected, so it never overlaps the Bluetooth
  // permission prompt. Re-post the notification afterwards so it shows straight away.
  useEffect(() => {
    if (!paired || status !== "ready" || askedRef.current) return;
    askedRef.current = true;
    void requestNotificationPermission().then((granted) => {
      if (granted) updateBackground(textRef.current);
    });
  }, [paired, status]);

  return null;
}
