// Quick-reply chips, the text box and the send button, with the byte counter and the 5 s wait.
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { Icon } from "@/components/ui/Icon";
import { PressableScale } from "@/components/ui/PressableScale";
import { Text, TextInput } from "@/components/ui/Text";
import { colors } from "@/components/ui/theme";
import { checkText } from "@/lib/chat/rules";
import { MAX_TEXT_BYTES } from "@/lib/sos/text";

type Props = { quickReplies: string[]; waitMs: number; onSend(text: string): void };

export function Composer({ quickReplies, waitMs, onSend }: Props) {
  const [text, setText] = useState("");
  const check = checkText(text);
  const waiting = waitMs > 0;
  const canSend = check.canSend && !waiting;
  const secs = Math.ceil(waitMs / 1000);

  const send = () => {
    if (!canSend) return;
    onSend(text);
    setText("");
  };

  return (
    <View className="gap-2 border-t border-line bg-page pb-2 pt-2">
      <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 px-4">
        {quickReplies.map((q) => (
          <PressableScale
            key={q}
            accessibilityRole="button"
            accessibilityLabel={`Send ${q}`}
            accessibilityState={{ disabled: waiting }}
            disabled={waiting}
            onPress={() => onSend(q)}
            className={`rounded-full border border-line bg-card px-3.5 py-2 ${waiting ? "opacity-45" : ""}`}
          >
            <Text className="text-sm font-medium text-ink">{q}</Text>
          </PressableScale>
        ))}
      </ScrollView>
      <View className="flex-row items-end gap-2 px-4">
        <View className="flex-1 rounded-3xl border border-line bg-card px-4 py-1">
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Message"
            multiline
            accessibilityLabel="Message"
            className="max-h-28 py-2 text-[15px] text-ink"
          />
        </View>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={waiting ? `Wait ${secs} seconds` : "Send"}
          accessibilityState={{ disabled: !canSend }}
          disabled={!canSend}
          onPress={send}
          className={`h-12 w-12 items-center justify-center rounded-full ${canSend ? "bg-info" : "bg-card-alt"}`}
        >
          {waiting ? (
            <Text className="font-bold text-muted">{secs}</Text>
          ) : (
            <Icon name="send" size={20} color={canSend ? "#ffffff" : colors.faint} />
          )}
        </PressableScale>
      </View>
      {(check.hint || check.showCounter) && (
        <View className="flex-row justify-between px-6">
          <Text className="text-xs text-danger">{check.hint ?? ""}</Text>
          {check.showCounter && (
            <Text className={`text-xs ${check.bytes > MAX_TEXT_BYTES ? "text-danger" : "text-muted"}`}>
              {check.bytes}/{MAX_TEXT_BYTES}
            </Text>
          )}
        </View>
      )}
    </View>
  );
}
