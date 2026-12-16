import { CameraView, useCameraPermissions } from "expo-camera";
import { useEffect, useRef } from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";

export const CAMERA_PERMISSION_TEXT = "Camera permission is needed to scan the QR";

type Props = { onScanned(data: string): void; onCancel(): void };

export function QrScanner({ onScanned, onCancel }: Props) {
  const [permission, requestPermission] = useCameraPermissions();
  const fired = useRef(false);

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) void requestPermission();
  }, [permission, requestPermission]);

  if (!permission) return null;

  if (!permission.granted) {
    return (
      <View className="gap-3 rounded-2xl bg-card-alt p-4">
        <Text className="text-center text-ink">{CAMERA_PERMISSION_TEXT}</Text>
        <Button label="Close" tone="plain" onPress={onCancel} />
      </View>
    );
  }

  return (
    <View className="gap-3">
      <View className="h-72 overflow-hidden rounded-2xl">
        <CameraView
          style={{ flex: 1 }}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
          onBarcodeScanned={({ data }) => {
            if (fired.current) return;
            fired.current = true;
            onScanned(data);
          }}
        />
      </View>
      <Button label="Cancel" tone="plain" onPress={onCancel} />
    </View>
  );
}
