// Text and TextInput in Inter. The font is built into the app (app.json, expo-font), with one
// file per weight, so `font-bold` and friends pick the real Inter face on Android.
import {
  Text as RNText,
  TextInput as RNTextInput,
  type TextInputProps,
  type TextProps,
} from "react-native";
import { colors } from "./theme";

export function Text({ className, ...props }: TextProps) {
  return <RNText className={`font-sans ${className ?? ""}`} {...props} />;
}

export function TextInput({ className, ...props }: TextInputProps) {
  return (
    <RNTextInput placeholderTextColor={colors.faint} className={`font-sans ${className ?? ""}`} {...props} />
  );
}
