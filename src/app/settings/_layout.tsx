// Settings: the list, and the page of each row. The pages slide exactly like the main tabs, easing in
// and out (user, 2026-12-28). A native stack, as in Messages, builds the page while it slides, and the
// frames lost there hid the easing. So this is a second tab navigator without a bar: its pages are
// built beforehand, and a page further down this list comes in from the right.
import { useFocusEffect, useNavigation } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import { CommonActions } from "expo-router/react-navigation";
import { useCallback, useRef } from "react";
import { MOVE_MS } from "@/components/ui/motion";
import { usePageMotion } from "@/components/usePageMotion";

export const unstable_settings = { anchor: "index" };

/** Every page comes after the one it's opened from, so back always slides the other way. */
const PAGES = ["index", "about", "help/index", "help/[topic]", "signal-loss", "ok-check", "offline-map", "sync", "background", "preview"];

const slide = () => "slide" as const;

type PagesState = { key: string; index: number; routes: { key: string; name: string }[] };

/** Leaving Settings closes the open page, so its tab always opens the list. Only once Settings has
 * slid out of view. */
function useListAfterLeaving() {
  const navigation = useNavigation();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useFocusEffect(
    useCallback(() => {
      clearTimeout(timer.current);
      return () => {
        timer.current = setTimeout(() => {
          const routes = navigation.getState()?.routes as { name: string; state?: PagesState }[] | undefined;
          const pages = routes?.find((r) => r.name === "settings")?.state;
          const list = pages?.routes.findIndex((r) => r.name === "index") ?? -1;
          if (!pages || list < 0 || pages.index === list) return;
          const history = [{ type: "route", key: pages.routes[list].key }];
          navigation.dispatch({ ...CommonActions.reset({ ...pages, index: list, history } as never), target: pages.key });
        }, MOVE_MS + 100);
      };
    }, [navigation]),
  );
}

export default function SettingsLayout() {
  const { layout, motion } = usePageMotion(slide);
  useListAfterLeaving();
  return (
    <Tabs
      // Back goes to the page before, such as from a help topic to the list of topics.
      backBehavior="history"
      layout={layout}
      // See-through: the blurred map picture shows behind every page.
      screenOptions={{ headerShown: false, lazy: false, sceneStyle: { backgroundColor: "transparent" }, ...motion }}
      tabBar={() => null}
    >
      {PAGES.map((name) => (
        <Tabs.Screen key={name} name={name} />
      ))}
    </Tabs>
  );
}
