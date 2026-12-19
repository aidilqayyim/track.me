import "../global.css";

import { BlurTargetView } from "expo-blur";
import { Tabs } from "expo-router/js-tabs";
import { StatusBar } from "expo-status-bar";
import { useRef, type ComponentRef } from "react";
import { View } from "react-native";
import { AlertDialog } from "@/components/AlertDialog";
import { BackgroundKeeper } from "@/components/BackgroundKeeper";
import { SosDialog } from "@/components/SosDialog";
import { AreYouOkDialog } from "@/components/AreYouOkDialog";
import { TabBar } from "@/components/TabBar";
import { TopBars } from "@/components/TopBars";
import { AlertsProvider } from "@/context/AlertsContext";
import { ChatProvider } from "@/context/ChatContext";
import { DeviceProvider } from "@/context/DeviceContext";
import { NodesProvider } from "@/context/NodesContext";
import { OkCheckProvider } from "@/context/OkCheckContext";
import { PositionRequestProvider } from "@/context/PositionRequestContext";
import { SosProvider } from "@/context/SosContext";
import { SyncProvider } from "@/context/SyncContext";

// The Map sits in the middle of the tab bar but is still the tab the app opens on.
export const unstable_settings = { anchor: "index" };

export default function RootLayout() {
  // What the frosted tab bar blurs: the screens behind it.
  const blurTarget = useRef<ComponentRef<typeof View>>(null);
  return (
    <DeviceProvider>
      <SyncProvider>
        <NodesProvider>
          <PositionRequestProvider>
            <AlertsProvider>
              <SosProvider>
                <OkCheckProvider>
                  <ChatProvider>
                    <StatusBar style="dark" />
                    <BackgroundKeeper />
                    <TopBars />
                    <View style={{ flex: 1 }}>
                      <BlurTargetView ref={blurTarget} style={{ flex: 1 }}>
                        {/* Tab order: Chat · Nodes · Map · Connect · Settings. The bar itself is TabBar. */}
                        <Tabs
                          backBehavior="initialRoute"
                          // Build every tab at startup, so switching only shows a screen that's already there.
                          screenOptions={{ headerShown: false, lazy: false, animation: "none" }}
                          tabBar={() => null}
                        >
                          <Tabs.Screen name="messages" options={{ title: "Chat" }} />
                          <Tabs.Screen name="nodes" options={{ title: "Nodes" }} />
                          <Tabs.Screen name="index" options={{ title: "Map" }} />
                          <Tabs.Screen name="pairing" options={{ title: "Connect" }} />
                          <Tabs.Screen name="settings" options={{ title: "Settings" }} />
                        </Tabs>
                      </BlurTargetView>
                      <TabBar blurTarget={blurTarget} />
                    </View>
                    <AlertDialog />
                    <SosDialog />
                    <AreYouOkDialog />
                  </ChatProvider>
                </OkCheckProvider>
              </SosProvider>
            </AlertsProvider>
          </PositionRequestProvider>
        </NodesProvider>
      </SyncProvider>
    </DeviceProvider>
  );
}
