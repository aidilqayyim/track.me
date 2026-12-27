// One help topic. Its text is in lib/help.ts.
import { useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { Card, Hint, INFO_TEXT, Note, Screen, SectionTitle } from "@/components/ui/layout";
import { Text } from "@/components/ui/Text";
import { HELP_TOPICS } from "@/lib/help";

export default function HelpTopicScreen() {
  const { topic: id } = useLocalSearchParams<{ topic: string }>();
  const topic = HELP_TOPICS.find((t) => t.id === id);
  if (!topic) {
    return (
      <Screen title="Help" back>
        <Card>
          <Hint>This help page doesn't exist.</Hint>
        </Card>
      </Screen>
    );
  }
  return (
    <Screen title={topic.title} back fromTop>
      {topic.sections.map((s, i) => (
        <View key={i}>
          {s.title && <SectionTitle>{s.title}</SectionTitle>}
          <Card>
            {s.steps?.map((step, n) => (
              <View key={n} className="flex-row gap-3">
                <Text className={`w-5 ${INFO_TEXT} font-bold text-info-text`}>{n + 1}</Text>
                <Text className={`flex-1 ${INFO_TEXT} text-ink`}>{step}</Text>
              </View>
            ))}
            {s.text?.map((t, n) =>
              typeof t === "string" ? (
                <Text key={n} className={`${INFO_TEXT} text-ink`}>
                  {t}
                </Text>
              ) : (
                <Note key={n} tone={t.tone}>
                  {t.text}
                </Note>
              ),
            )}
          </Card>
        </View>
      ))}
    </Screen>
  );
}
