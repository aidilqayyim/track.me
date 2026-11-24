import "../global.css";

import { Tabs } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ConnectionBanner } from "@/components/ConnectionBanner";
import { DeviceProvider } from "@/context/DeviceContext";
import { NodesProvider } from "@/context/NodesContext";

export default function RootLayout() {
  return (
    <DeviceProvider>
      <NodesProvider>
        <StatusBar style="dark" />
        <ConnectionBanner />
        <Tabs screenOptions={{ headerShown: false }}>
          <Tabs.Screen name="index" options={{ title: "Map" }} />
          <Tabs.Screen name="nodes" options={{ title: "Nodes" }} />
          <Tabs.Screen name="messages" options={{ title: "Messages" }} />
          <Tabs.Screen name="pairing" options={{ title: "Pairing" }} />
          <Tabs.Screen name="settings" options={{ title: "Settings" }} />
        </Tabs>
      </NodesProvider>
    </DeviceProvider>
  );
}
