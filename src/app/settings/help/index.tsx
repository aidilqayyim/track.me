// Help & Documentation: the list of topics, with a search over their text too.
import { router, type Href } from "expo-router";
import { useState } from "react";
import { Card, Hint, Screen } from "@/components/ui/layout";
import { Menu } from "@/components/ui/Menu";
import { SearchBox } from "@/components/ui/SearchBox";
import { findTopics } from "@/lib/help";

export default function HelpScreen() {
  const [search, setSearch] = useState("");
  const topics = findTopics(search);
  return (
    <Screen title="Help" back>
      <SearchBox value={search} onChange={setSearch} placeholder="Search help" />
      <Menu
        title="User guide"
        items={topics.map((t) => ({
          key: t.id,
          label: t.title,
          icon: t.icon,
          onPress: () => router.navigate(`/settings/help/${t.id}` as Href),
        }))}
      />
      {topics.length === 0 && (
        <Card>
          <Hint>{`No help found for "${search.trim()}"`}</Hint>
        </Card>
      )}
    </Screen>
  );
}
