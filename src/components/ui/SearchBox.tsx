// The round search box at the top of a list.
import { View } from "react-native";
import { usePanel } from "@/context/MapPictureContext";
import { Icon } from "./Icon";
import { PressableScale } from "./PressableScale";
import { TextInput } from "./Text";
import { colors } from "./theme";

type Props = { value: string; onChange(text: string): void; placeholder: string };

export function SearchBox({ value, onChange, placeholder }: Props) {
  const panel = usePanel();
  return (
    <View style={panel} className="min-h-[48px] flex-row items-center gap-3 rounded-full px-4">
      <Icon name="search" size={20} color={colors.muted} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        accessibilityLabel={placeholder}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        className="flex-1 py-2 text-base text-ink"
      />
      {value !== "" && (
        <PressableScale accessibilityRole="button" accessibilityLabel="Clear" onPress={() => onChange("")} className="h-9 w-9 items-center justify-center">
          <Icon name="close" size={18} color={colors.muted} />
        </PressableScale>
      )}
    </View>
  );
}
