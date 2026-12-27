// Quick-reply chips and the message box, with the byte counter and the 5 s wait. The box is one long
// pill that floats above the bottom edge, with the round send button inside it at the right. Longer
// text takes the full width, and the button its own row under it (user, 2026-12-28, after WhatsApp's).
// The quick replies then change from above the box to that row, beside the button, and slide sideways.
import { useEffect, useRef, useState } from "react";
import { Animated, PixelRatio, ScrollView, StyleSheet, View } from "react-native";
import { CARD_SHADOW } from "@/components/ui/Glass";
import { Icon } from "@/components/ui/Icon";
import { TAB_BAR_MARGIN } from "@/components/ui/layout";
import { EASE, MOVE_MS } from "@/components/ui/motion";
import { PressableScale } from "@/components/ui/PressableScale";
import { Text, TextInput } from "@/components/ui/Text";
import { colors } from "@/components/ui/theme";
import { useReduceMotion } from "@/components/ui/useReduceMotion";
import { usePanel } from "@/context/MapPictureContext";
import { checkText, wrapLength } from "@/lib/chat/rules";
import { MAX_TEXT_BYTES } from "@/lib/sos/text";

type Props = { quickReplies: string[]; waitMs: number; onSend(text: string): void };

export function Composer({ quickReplies, waitMs, onSend }: Props) {
  const [text, setText] = useState("");
  const panel = usePanel();
  // Not null while the box has its taller layout (wrapLength).
  const [wrappedAt, setWrappedAt] = useState<number | null>(null);
  const latest = useRef({ text: "", lines: 1 });
  const change = (value: string) => {
    latest.current = { text: value, lines: value === "" ? 1 : latest.current.lines };
    setText(value);
    setWrappedAt((prev) => wrapLength(prev, value, latest.current.lines));
  };
  const measure = (height: number) => {
    const lines = Math.round((height - INPUT_PADDING * 2) / (LINE_HEIGHT * PixelRatio.getFontScale()));
    latest.current.lines = lines;
    setWrappedAt((prev) => wrapLength(prev, latest.current.text, lines));
  };
  const tall = wrappedAt !== null;

  // The box grows and shrinks. 0: one line, room for the quick replies above it. 1: taller, room for
  // them in its bottom row.
  const reduceMotion = useReduceMotion();
  const grown = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const toValue = tall ? 1 : 0;
    if (reduceMotion) return grown.setValue(toValue);
    // Heights can't run on the native driver.
    const move = Animated.timing(grown, { toValue, duration: MOVE_MS, easing: EASE, useNativeDriver: false });
    move.start();
    return () => move.stop();
  }, [tall, reduceMotion, grown]);

  // The quick replies don't move: they fade out where they are, then in at their new place (user,
  // 2026-12-28).
  const [inside, setInside] = useState(false);
  const shown = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const placed = inside === tall;
    if (reduceMotion) {
      shown.setValue(1);
      setInside(tall);
      return;
    }
    const fade = Animated.timing(shown, {
      toValue: placed ? 1 : 0,
      duration: REPLIES_FADE_MS,
      easing: EASE,
      useNativeDriver: true,
    });
    fade.start(({ finished }) => {
      if (finished && !placed) setInside(tall);
    });
    return () => fade.stop();
  }, [tall, inside, reduceMotion, shown]);

  const [repliesHeight, setRepliesHeight] = useState(34);
  const oneLine = Math.max(SEND_SIZE, LINE_HEIGHT * PixelRatio.getFontScale() + INPUT_PADDING * 2) + PILL_PADDING * 2;
  const roomAbove = grown.interpolate({ inputRange: [0, 1], outputRange: [repliesHeight + GAP, 0] });
  const roomInside = grown.interpolate({ inputRange: [0, 1], outputRange: [0, SEND_SIZE + ROW_GAP] });
  const place = inside
    ? {
        bottom: PILL_PADDING + (SEND_SIZE - repliesHeight) / 2,
        left: INSIDE_LEFT,
        right: TAB_BAR_MARGIN + PILL_PADDING + SEND_SIZE + ROW_GAP * 2,
      }
    : { bottom: oneLine + GAP, left: 0, right: 0 };
  const check = checkText(text);
  const waiting = waitMs > 0;
  const canSend = check.canSend && !waiting;
  const secs = Math.ceil(waitMs / 1000);

  const send = () => {
    if (!canSend) return;
    onSend(text);
    change("");
  };

  return (
    <View style={styles.area}>
      <View>
        <Animated.View style={{ height: roomAbove }} />
        <View style={[panel, styles.pill]}>
          <TextInput
            value={text}
            onChangeText={change}
            onContentSizeChange={(e) => measure(e.nativeEvent.contentSize.height)}
            placeholder="Message"
            placeholderTextColor={colors.muted}
            multiline
            accessibilityLabel="Message"
            className="text-ink"
            style={[styles.input, tall ? styles.inputTall : styles.inputBeside]}
          />
          <View style={styles.sendSlot}>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={waiting ? `Wait ${secs} seconds` : "Send"}
              accessibilityState={{ disabled: !canSend }}
              disabled={!canSend}
              onPress={send}
              style={styles.send}
              className={`items-center justify-center rounded-full ${canSend ? "bg-info" : "bg-card-alt"}`}
            >
              {waiting ? (
                <Text className="font-bold text-muted">{secs}</Text>
              ) : (
                <Icon name="send" size={20} color={canSend ? "#ffffff" : colors.faint} />
              )}
            </PressableScale>
          </View>
          <Animated.View style={{ height: roomInside }} />
        </View>
        <Animated.View
          pointerEvents={inside === tall ? "auto" : "none"}
          style={[styles.repliesSlot, place, { opacity: shown }]}
          onLayout={(e) => setRepliesHeight(e.nativeEvent.layout.height)}
        >
          <ScrollView
            horizontal
            keyboardShouldPersistTaps="handled"
            showsHorizontalScrollIndicator={false}
            // Inside the box, replies sliding past its ends are cut off round.
            style={inside && styles.repliesInside}
            contentContainerStyle={styles.replies}
          >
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
        </Animated.View>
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

const PILL_HEIGHT = 54;
const SEND_SIZE = 40;
// The same gap above, below and beside the send button.
const PILL_PADDING = (PILL_HEIGHT - SEND_SIZE) / 2;
const INPUT_PADDING = 8;
// One line of the text in Inter at size 16.
const LINE_HEIGHT = 19.5;
// Between the quick replies and the box.
const GAP = 10;
// The quick replies fading out, and then again fading in.
const REPLIES_FADE_MS = MOVE_MS / 2;
// Between the text and the row under it.
const ROW_GAP = 4;
// Lines the first quick reply up with the text, once it's inside the box.
const INSIDE_LEFT = PILL_PADDING + 14;

const styles = StyleSheet.create({
  area: { gap: GAP, paddingTop: 8 },
  repliesSlot: { position: "absolute" },
  repliesInside: { borderRadius: SEND_SIZE / 2 },
  replies: { gap: 8, paddingHorizontal: TAB_BAR_MARGIN },
  pill: {
    // In line with the navigation bar of the other pages.
    marginHorizontal: TAB_BAR_MARGIN,
    minHeight: PILL_HEIGHT,
    // Stays a pill on one line, and a rounded box when the text grows.
    borderRadius: PILL_HEIGHT / 2,
    padding: PILL_PADDING,
    boxShadow: CARD_SHADOW,
  },
  input: { minHeight: SEND_SIZE, maxHeight: 112, paddingVertical: INPUT_PADDING, paddingLeft: 14, fontSize: 16 },
  // Beside the send button, or above it.
  inputBeside: { marginRight: SEND_SIZE, paddingRight: 10 },
  inputTall: { paddingRight: 14 },
  // At the bottom right in both layouts, in a holder of its own size (PressableScale fills its parent).
  sendSlot: { position: "absolute", right: PILL_PADDING, bottom: PILL_PADDING, width: SEND_SIZE, height: SEND_SIZE },
  send: { width: SEND_SIZE, height: SEND_SIZE },
});
