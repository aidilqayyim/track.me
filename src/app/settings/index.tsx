// Settings: a list of pages, with a search box (user, 2026-12-28, after the Meshtastic app's page).
import { router, type Href } from "expo-router";
import { useState } from "react";
import { Platform } from "react-native";
import type { IconName } from "@/components/ui/Icon";
import { Card, Hint, Screen } from "@/components/ui/layout";
import { Menu } from "@/components/ui/Menu";
import { SearchBox } from "@/components/ui/SearchBox";
import { useDevice } from "@/context/DeviceContext";
import { matches } from "@/lib/help";

/** `words`: what else the search finds the row by. */
type Entry = { path: string; label: string; icon: IconName; words: string; show?: boolean };

export default function SettingsScreen() {
  const role = useDevice().pairing?.role;
  const [search, setSearch] = useState("");

  const groups: { title?: string; entries: Entry[] }[] = [
    {
      entries: [
        { path: "about", label: "About Track.Me", icon: "info", words: "version hardware project credits" },
        { path: "help", label: "Help & Documentation", icon: "book", words: "guide how to docs" },
      ],
    },
    {
      title: "Safety",
      entries: [
        { path: "signal-loss", label: "Signal-loss alert", icon: "bell", words: "siren minutes", show: role === "base" },
        { path: "ok-check", label: "Are you OK? check", icon: "heart", words: "sos minutes pause", show: role === "hiker" },
      ],
    },
    {
      title: "App",
      entries: [
        { path: "offline-map", label: "Offline map", icon: "download", words: "download internet" },
        { path: "sync", label: "Sync", icon: "sync", words: "upload internet online" },
        { path: "background", label: "Background", icon: "phone", words: "battery notification running", show: Platform.OS === "android" },
      ],
    },
    { title: "Developer", entries: [{ path: "preview", label: "Preview", icon: "eye", words: "dev test", show: __DEV__ }] },
  ];
  const shown = groups.map((g) => ({
    title: g.title,
    items: g.entries
      .filter((e) => e.show !== false && matches(search, [e.label, e.words]))
      .map((e) => ({ key: e.path, label: e.label, icon: e.icon, onPress: () => router.navigate(`/settings/${e.path}` as Href) })),
  }));

  return (
    <Screen title="Settings">
      <SearchBox value={search} onChange={setSearch} placeholder="Search settings" />
      {shown.map((g, i) => (
        <Menu key={i} title={g.title} items={g.items} />
      ))}
      {shown.every((g) => g.items.length === 0) && (
        <Card>
          <Hint>{`No setting matches "${search.trim()}"`}</Hint>
        </Card>
      )}
    </Screen>
  );
}
