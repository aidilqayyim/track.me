// A pop-up over every page that fades in and out with an ease in and out (Android's own pop-up fade
// only eases in). Used by the Signal lost, SOS and "Are you OK?" boxes.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, AppState, Modal } from "react-native";
import { EASE, MOVE_MS } from "./motion";
import { useReduceMotion } from "./useReduceMotion";

type Props = { visible: boolean; onRequestClose(): void; children: ReactNode };

export function FadeModal({ visible, onRequestClose, children }: Props) {
  const reduceMotion = useReduceMotion();
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) setMounted(true);
  const opacity = useRef(new Animated.Value(0)).current;
  // What it showed last, kept while it fades out: by then the alert behind it is gone.
  const last = useRef(children);
  if (visible) last.current = children;

  useEffect(() => {
    // Never wait for an animation while the app is in the background or the phone is locked: an
    // alert has to be fully there when the screen comes on.
    if (reduceMotion || AppState.currentState !== "active") {
      opacity.setValue(visible ? 1 : 0);
      setMounted(visible);
      return;
    }
    const anim = Animated.timing(opacity, { toValue: visible ? 1 : 0, duration: MOVE_MS, easing: EASE, useNativeDriver: true });
    anim.start(({ finished }) => {
      if (finished && !visible) setMounted(false);
    });
    return () => anim.stop();
  }, [visible, reduceMotion, opacity]);

  return (
    <Modal visible={mounted} transparent animationType="none" statusBarTranslucent onRequestClose={onRequestClose}>
      {/* No taps from the moment it starts to fade out. */}
      <Animated.View pointerEvents={visible ? "auto" : "none"} style={{ flex: 1, opacity }}>
        {last.current}
      </Animated.View>
    </Modal>
  );
}
