import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useSync } from "@/context/SyncContext";

const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

function SyncSection() {
  const { enabled, online, counts, lastUploadAt, lastError, uploading, uploadNow } = useSync();

  if (!enabled) {
    return <Text className="text-slate-600">Sync is off: Supabase settings missing</Text>;
  }

  const status = uploading ? "Uploading…" : online ? "Online" : "Offline";
  const disabled = !online || uploading;
  const buttonText = !online ? "No internet" : uploading ? "Uploading…" : "Upload now";
  return (
    <>
      <Text className="text-slate-700">
        {status}
        {lastUploadAt ? ` · last upload ${timeOf(lastUploadAt)}` : ""}
      </Text>
      <Text className="text-slate-700">
        Positions: {counts.pending} pending · {counts.done} uploaded · {counts.parked} parked
      </Text>
      {lastError && <Text className="text-red-600">Last error: {lastError}</Text>}
      <Pressable
        disabled={disabled}
        onPress={uploadNow}
        className={`items-center rounded-lg py-3 ${disabled ? "bg-slate-300" : "bg-emerald-600"}`}
      >
        <Text className="font-semibold text-white">{buttonText}</Text>
      </Pressable>
    </>
  );
}

export default function SettingsScreen() {
  return (
    <SafeAreaView className="flex-1 bg-slate-100" edges={["top"]}>
      <ScrollView contentContainerClassName="gap-4 p-4">
        <Text className="text-2xl font-bold text-slate-900">Settings</Text>
        <View className="gap-3 rounded-2xl bg-white p-4">
          <Text className="text-lg font-bold text-slate-900">Sync</Text>
          <SyncSection />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
