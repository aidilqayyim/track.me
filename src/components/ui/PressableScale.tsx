// A Pressable that shrinks a little while held and springs back on release.
// Layout classes for the touch area go in `containerClassName`; the look goes in `className`.
import { useRef, type ReactNode } from "react";
import { Animated, Pressable, View, type PressableProps, type StyleProp, type ViewStyle } from "react-native";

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
    Animated.spring(scale, { toValue: value, useNativeDriver: true, speed: 40, bounciness: value === 1 ? 8 : 0 }).start();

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
