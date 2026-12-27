import "../global.css";

import { BlurTargetView } from "expo-blur";
import { Tabs } from "expo-router/js-tabs";
import { StatusBar } from "expo-status-bar";
import { useRef, type ComponentRef } from "react";
import { View } from "react-native";
import { AlertDialog } from "@/components/AlertDialog";
import { BackgroundKeeper } from "@/components/BackgroundKeeper";
import { MapBackdrop } from "@/components/MapBackdrop";
import { RoleDialog } from "@/components/RoleDialog";
import { SosDialog } from "@/components/SosDialog";
import { AreYouOkDialog } from "@/components/AreYouOkDialog";
import { TabBar } from "@/components/TabBar";
import { TopBars } from "@/components/TopBars";
import { colors } from "@/components/ui/theme";
import { usePageMotion } from "@/components/usePageMotion";
import { AlertsProvider } from "@/context/AlertsContext";
import { ChatProvider } from "@/context/ChatContext";
import { DeviceProvider } from "@/context/DeviceContext";
import { MapPictureProvider } from "@/context/MapPictureContext";
import { NodesProvider } from "@/context/NodesContext";
import { OkCheckProvider } from "@/context/OkCheckContext";
import { PositionRequestProvider } from "@/context/PositionRequestContext";
import { SosProvider } from "@/context/SosContext";
import { SyncProvider } from "@/context/SyncContext";

// The Map sits in the middle of the tab bar but is still the page the app opens on.
export const unstable_settings = { anchor: "index" };

export default function RootLayout() {
  // What the glass tab bar blurs: the screens behind it.
  const blurTarget = useRef<ComponentRef<typeof View>>(null);
  const { layout, motion } = usePageMotion();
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
                    <TopBars>
                      <MapPictureProvider>
                        <View style={{ flex: 1 }}>
                          <BlurTargetView ref={blurTarget} style={{ flex: 1, backgroundColor: colors.page }}>
                            <MapBackdrop />
                            {/* Same order as the bar (TABS in lib/nav/tabs): the pages slide by it. The bar itself is TabBar. */}
                            <Tabs
                              backBehavior="initialRoute"
                              layout={layout}
                              // Build every page at startup, so switching only shows a screen that's already there.
                              // See-through pages: MapBackdrop stays still behind them while they move.
                              screenOptions={{ headerShown: false, lazy: false, sceneStyle: { backgroundColor: "transparent" }, ...motion }}
                              tabBar={() => null}
                            >
                              {/* Leaving Messages closes an open chat, so its tab always opens the list. Settings does the same in its own layout. */}
                              <Tabs.Screen name="messages" options={{ title: "Messages", popToTopOnBlur: true }} />
                              <Tabs.Screen name="nodes" options={{ title: "Nodes" }} />
                              {/* The Map stays in place and fades itself (useMapFade). */}
                              <Tabs.Screen name="index" options={{ title: "Map", sceneStyleInterpolator: undefined }} />
                              <Tabs.Screen name="pairing" options={{ title: "Connect" }} />
                              <Tabs.Screen name="settings" options={{ title: "Settings" }} />
                            </Tabs>
                          </BlurTargetView>
                          <TabBar blurTarget={blurTarget} />
                        </View>
                      </MapPictureProvider>
                    </TopBars>
                    <RoleDialog />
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
