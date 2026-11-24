import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { deleteArea, downloadArea, fetchManifest, loadOfflineStyle } from "@/lib/offlineMap";

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

export function OfflineMapSection() {
  const [downloaded, setDownloaded] = useState<boolean | null>(null);
  const [size, setSize] = useState<number | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Re-read the manifest each time the Pairing tab is opened, so a new upload shows its size.
  useFocusEffect(
    useCallback(() => {
      void loadOfflineStyle("upm").then((s) => setDownloaded(s !== null));
      fetchManifest("upm")
        .then((m) => setSize(m.files.reduce((sum, f) => sum + f.bytes, 0)))
        .catch(() => setSize(null));
    }, []),
  );

  const download = async () => {
    setMessage(null);
    setProgress({ done: 0, total: size ?? 0 });
    try {
      await downloadArea("upm", (done, total) => {
        setSize(total);
        setProgress({ done, total });
      });
      setDownloaded(true);
      setMessage("UPM map saved. The Map tab now works offline.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Download failed");
    } finally {
      setProgress(null);
    }
  };

  const remove = async () => {
    await deleteArea("upm");
    setDownloaded(false);
    setMessage("Offline map deleted");
  };

  return (
    <View className="gap-3 rounded-2xl bg-white p-4">
      <Text className="text-lg font-bold text-slate-900">Offline map</Text>
      <Text className="text-slate-700">
        UPM Serdang {size !== null ? `(${mb(size)})` : ""} —{" "}
        {downloaded === null ? "checking…" : downloaded ? "downloaded" : "not downloaded"}
      </Text>
      {progress ? (
        <Text className="text-slate-700">
          Downloading… {mb(progress.done)}
          {progress.total ? ` of ${mb(progress.total)}` : ""}
        </Text>
      ) : (
        <Pressable onPress={download} className="items-center rounded-lg bg-emerald-600 py-3">
          <Text className="font-semibold text-white">{downloaded ? "Download again" : "Download UPM map"}</Text>
        </Pressable>
      )}
      {downloaded && !progress && (
        <Pressable onPress={remove} className="items-center rounded-lg bg-slate-200 py-3">
          <Text className="font-semibold text-slate-900">Delete offline map</Text>
        </Pressable>
      )}
      {message && <Text className="text-slate-700">{message}</Text>}
    </View>
  );
}
