// The Chat tab is a small stack: the conversation list, and a thread on top of it. A thread
// can't be a hidden tab: expo-router 58 redirects a hidden tab to the first visible one.
import { Stack } from "expo-router/stack";
import { colors } from "@/components/ui/theme";

// A thread opened straight from a notification still has the list under it.
export const unstable_settings = { anchor: "index" };

export default function ChatLayout() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.page } }} />;
}
