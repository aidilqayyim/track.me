// A Pressable that shrinks a little while held and grows back on release, easing in and out.
// Layout classes for the touch area go in `containerClassName`; the look goes in `className`.
import { useRef, type ReactNode } from "react";
import { Animated, Pressable, View, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import { EASE } from "./motion";

type Props = Omit<PressableProps, "children" | "style"> & {
  children: ReactNode;
  className?: string;
  containerClassName?: string;
  style?: StyleProp<ViewStyle>;
  /** How small it gets while held. */
  pressedScale?: number;
};

export function PressableScale({
  children,
  className,
  containerClassName,
  style,
  pressedScale = 0.95,
  onPressIn,
  onPressOut,
  disabled,
  ...props
}: Props) {
  const scale = useRef(new Animated.Value(1)).current;
  const to = (value: number) =>
    Animated.timing(scale, { toValue: value, duration: value === 1 ? 180 : 100, easing: EASE, useNativeDriver: true }).start();

  return (
    <Pressable
      {...props}
      disabled={disabled}
      className={containerClassName}
      onPressIn={(e) => {
        to(pressedScale);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        to(1);
        onPressOut?.(e);
      }}
    >
      <Animated.View style={{ flexGrow: 1, transform: [{ scale }] }}>
        <View className={className} style={style}>
          {children}
        </View>
      </Animated.View>
    </Pressable>
  );
}
