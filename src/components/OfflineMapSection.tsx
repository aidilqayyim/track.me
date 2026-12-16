import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/Button";
import { Card, Hint, Row } from "@/components/ui/layout";
import { OFFLINE_AREA, packPercent } from "@/lib/offlineArea";
import { deletePack, downloadPack, findPack, packProgress, stopListening, type PackProgress } from "@/lib/offlinePack";

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

type State =
  | { kind: "checking" }
  | { kind: "none" }
  | { kind: "partial"; progress: PackProgress }
  | { kind: "downloading"; progress?: PackProgress }
  | { kind: "done"; progress: PackProgress };

export function OfflineMapSection() {
  const [state, setState] = useState<State>({ kind: "checking" });
  const [message, setMessage] = useState<string | null>(null);
  const downloading = useRef(false);

  const refresh = useCallback(async () => {
    if (downloading.current) return;
    try {
      const pack = await findPack();
      if (!pack) return setState({ kind: "none" });
      const progress = await packProgress(pack);
      setState(progress.complete ? { kind: "done", progress } : { kind: "partial", progress });
    } catch (e) {
      setState({ kind: "none" });
      setMessage(e instanceof Error ? e.message : "Couldn't read the offline map");
    }
  }, []);

  // Re-check each time the Connect tab is opened.
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  // Stop progress updates when leaving the screen. The download itself carries on.
  useEffect(
    () => () => {
      void findPack().then(stopListening, () => {});
    },
    [],
  );

  const download = async () => {
    setMessage(null);
    downloading.current = true;
    setState({ kind: "downloading" });
    try {
      await downloadPack({
        onProgress: (progress) => {
          if (progress.complete) {
            downloading.current = false;
            setState({ kind: "done", progress });
            setMessage("Offline map saved. The Map tab now works without internet in this area.");
          } else {
            setState({ kind: "downloading", progress });
          }
        },
        onError: (text) => {
          downloading.current = false;
          setMessage(`Download stopped: ${text}`);
          void refresh();
        },
      });
    } catch (e) {
      downloading.current = false;
      setMessage(e instanceof Error ? e.message : "Download failed");
      void refresh();
    }
  };

  const remove = async () => {
    setMessage(null);
    try {
      await deletePack();
      setState({ kind: "none" });
      setMessage("Offline map deleted");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Couldn't delete the offline map");
    }
  };

  const status =
    state.kind === "checking"
      ? "Checking…"
      : state.kind === "none"
        ? "Not downloaded"
        : state.kind === "partial"
          ? `Stopped at ${packPercent(state.progress.percentage)}%`
          : state.kind === "downloading"
            ? `Downloading… ${packPercent(state.progress?.percentage)}%`
            : `Downloaded (${mb(state.progress.bytes)})`;

  return (
    <Card title="Offline map">
      <Row label={OFFLINE_AREA.label} value={status} />
      {state.kind === "downloading" && (
        <View className="h-2 overflow-hidden rounded-full bg-card-alt">
          <View
            className="h-full rounded-full bg-ok"
            style={{ width: `${packPercent(state.progress?.percentage)}%` }}
          />
        </View>
      )}
      {state.kind === "none" && (
        <Button label={`Download map (${OFFLINE_AREA.label})`} tone="success" onPress={download} />
      )}
      {state.kind === "partial" && <Button label="Resume download" tone="success" onPress={download} />}
      {(state.kind === "done" || state.kind === "partial") && (
        <Button label="Delete offline map" tone="plain" onPress={remove} />
      )}
      {state.kind !== "done" && (
        <Hint>The same map as online, saved on the phone. Download it once while you have internet.</Hint>
      )}
      {message && <Hint>{message}</Hint>}
    </Card>
  );
}
