// Shows and hides its children with a fade only, no slide or scale (user, 2026-12-27). Once hidden
// they are unmounted, so a glass button that isn't on screen blurs nothing.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, type StyleProp, type ViewStyle } from "react-native";
import { EASE, MOVE_MS } from "./motion";
import { useReduceMotion } from "./useReduceMotion";

type Props = { visible: boolean; style?: StyleProp<ViewStyle>; children: ReactNode };

export function Fade({ visible, style, children }: Props) {
  const reduceMotion = useReduceMotion();
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) setMounted(true);
  const opacity = useRef(new Animated.Value(visible ? 1 : 0)).current;

  useEffect(() => {
    if (reduceMotion) {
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

  if (!mounted) return null;
  return (
    <Animated.View
      // No taps from the moment it starts to fade out.
      pointerEvents={visible ? "box-none" : "none"}
      importantForAccessibility={visible ? "auto" : "no-hide-descendants"}
      style={[style, { opacity }]}
    >
      {children}
    </Animated.View>
  );
}
