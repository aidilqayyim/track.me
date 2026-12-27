// The Messages page is a small stack: the conversation list, and a thread on top of it. A thread
// can't be a hidden tab: expo-router 58 redirects a hidden tab to the first visible one.
import { Stack } from "expo-router/stack";

// A thread opened straight from a notification still has the list under it.
export const unstable_settings = { anchor: "index" };

export default function ChatLayout() {
  // This slide eases in and out on every Android version; the default one doesn't. See-through: the
  // blurred map picture shows behind both screens.
  return (
    <Stack
      screenOptions={{ headerShown: false, animation: "slide_from_right", contentStyle: { backgroundColor: "transparent" } }}
    />
  );
}
