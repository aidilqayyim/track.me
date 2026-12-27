// About Track.Me: what it is, its hardware, the project, and whose work it's built on.
import Constants from "expo-constants";
import { Alert, Linking, View } from "react-native";
import { Card, INFO_TEXT, Note, Row, Screen, SectionTitle } from "@/components/ui/layout";
import { PressableScale } from "@/components/ui/PressableScale";
import { Text } from "@/components/ui/Text";

const LINKS = [
  { label: "Meshtastic", what: "The devices' radio software", url: "https://meshtastic.org" },
  { label: "OpenStreetMap", what: "The map's data", url: "https://www.openstreetmap.org/copyright" },
  { label: "OpenFreeMap", what: "The online map", url: "https://openfreemap.org" },
  { label: "MapLibre", what: "Draws the map", url: "https://maplibre.org" },
];

const open = (url: string) =>
  void Linking.openURL(url).catch(() => Alert.alert("Couldn't open the link", url));

export default function AboutScreen() {
  return (
    <Screen title="About" back fromTop>
      <View>
        <SectionTitle>What is Track.Me?</SectionTitle>
        <Card>
          <Text className={`${INFO_TEXT} text-ink`}>
            Track.Me helps a base station follow hikers in dense forest, where phones have no signal.
          </Text>
          <Text className={`${INFO_TEXT} text-ink`}>
            Positions, messages and SOS alerts travel by radio from device to device, without internet.
          </Text>
        </Card>
      </View>

      <View>
        <SectionTitle>Hardware</SectionTitle>
        <Card>
          <Text className="text-lg font-bold text-ink">Heltec V4</Text>
          <Text className={`${INFO_TEXT} text-ink`}>
            Each hiker and the base carry one. It finds its position by GPS, talks to the phone over Bluetooth and
            to the other devices over long-range LoRa radio.
          </Text>
          <Note tone="info">It runs the standard Meshtastic software.</Note>
        </Card>
      </View>

      <View>
        <SectionTitle>Project information</SectionTitle>
        <Card>
          <Text className={`${INFO_TEXT} text-ink`}>Final-Year Project, Universiti Putra Malaysia (UPM)</Text>
          <Row label="Made by" value="Muhammad Aidil Qayyim Din" />
          <Row label="Version" value={Constants.expoConfig?.version} />
        </Card>
      </View>

      <View>
        <SectionTitle>Built with</SectionTitle>
        <Card>
          {LINKS.map((l, i) => (
            <View key={l.url} className={i > 0 ? "border-t border-line pt-3" : ""}>
              <PressableScale accessibilityRole="link" accessibilityLabel={`Open the ${l.label} website`} onPress={() => open(l.url)} pressedScale={0.97}>
                <Text className="text-base font-semibold text-info-text">{l.label}</Text>
                <Text className="text-sm text-muted">{l.what}</Text>
              </PressableScale>
            </View>
          ))}
        </Card>
      </View>
    </Screen>
  );
}
