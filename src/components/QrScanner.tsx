import { CameraView, useCameraPermissions } from "expo-camera";
import { useEffect, useRef } from "react";
import { Pressable, Text, View } from "react-native";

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
      <View className="items-center gap-3 rounded-xl bg-slate-100 p-4">
        <Text className="text-center text-slate-700">{CAMERA_PERMISSION_TEXT}</Text>
        <Pressable onPress={onCancel} className="rounded-lg bg-slate-300 px-4 py-2">
          <Text className="font-medium text-slate-900">Close</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View className="gap-3">
      <View className="h-72 overflow-hidden rounded-xl">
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
      <Pressable onPress={onCancel} className="items-center rounded-lg bg-slate-300 py-2">
        <Text className="font-medium text-slate-900">Cancel</Text>
      </Pressable>
    </View>
  );
}
