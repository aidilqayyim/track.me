import { View } from "react-native";
import QRCode from "react-native-qrcode-svg";

export function ChannelQr({ url }: { url: string }) {
  return (
    <View className="items-center rounded-2xl border border-line bg-card p-4">
      <QRCode value={url} size={240} />
    </View>
  );
}
