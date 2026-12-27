// Text and TextInput in Inter. The font is built into the app (app.json, expo-font), with one
// file per weight, so `font-bold` and friends pick the real Inter face on Android.
import {
  Text as RNText,
  TextInput as RNTextInput,
  type TextInputProps,
  type TextProps,
  useWindowDimensions,
} from "react-native";
import { colors } from "./theme";

export function Text({ className, ...props }: TextProps) {
  return <RNText className={`font-sans ${className ?? ""}`} {...props} />;
}

export function TextInput({ className, ...props }: TextInputProps) {
  // Android keeps the old size in a text field when the phone's text size changes, so build it again.
  // Drawing something new also makes the rest of the open page take the new size.
  const { fontScale } = useWindowDimensions();
  return (
    <RNTextInput key={fontScale} placeholderTextColor={colors.faint} className={`font-sans ${className ?? ""}`} {...props} />
  );
}
