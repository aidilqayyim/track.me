import { Linking } from "react-native";
import { Button } from "@/components/ui/Button";
import { Card, INFO_TEXT, Note, Screen } from "@/components/ui/layout";
import { Text } from "@/components/ui/Text";

function BackgroundCard() {
  return (
    <Card>
      <Text className={`${INFO_TEXT} text-ink`}>
        While a device is paired, Track.Me keeps running when you leave the app or lock the screen. A
        "Track.Me is running" notification shows while it does.
      </Text>
      <Note tone="warn">Swiping Track.Me away from recent apps stops it.</Note>
      <Note tone="info">
        On Vivo and Oppo phones, set Battery to "Allow background activity" or "Unrestricted" in the app's
        settings.
      </Note>
      <Button label="Open app settings" tone="plain" onPress={() => void Linking.openSettings()} />
    </Card>
  );
}

export default function BackgroundScreen() {
  return (
    <Screen title="Background" back>
      <BackgroundCard />
    </Screen>
  );
}
