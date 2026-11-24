import { PermissionsAndroid, Platform } from "react-native";

// Android 12+ needs BLUETOOTH_SCAN and BLUETOOTH_CONNECT at runtime.
export async function requestBlePermissions(): Promise<boolean> {
  if (Platform.OS !== "android") return true;
  const { BLUETOOTH_SCAN, BLUETOOTH_CONNECT } = PermissionsAndroid.PERMISSIONS;
  const result = await PermissionsAndroid.requestMultiple([BLUETOOTH_SCAN, BLUETOOTH_CONNECT]);
  return (
    result[BLUETOOTH_SCAN] === PermissionsAndroid.RESULTS.GRANTED &&
    result[BLUETOOTH_CONNECT] === PermissionsAndroid.RESULTS.GRANTED
  );
}
