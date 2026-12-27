import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { Button } from "@/components/ui/Button";
import { Card, Note, Row, type NoteTone } from "@/components/ui/layout";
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
  const [message, setMessage] = useState<{ tone: NoteTone; text: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const downloading = useRef(false);

  const refresh = useCallback(async () => {
    if (downloading.current) return;
    try {
      const pack = await findPack();
      if (!pack) return setState({ kind: "none" });
      const progress = await packProgress(pack);
      // Still downloading since this page was last open: follow it again.
      if (progress.active && !progress.complete) return void download(progress);
      setState(progress.complete ? { kind: "done", progress } : { kind: "partial", progress });
    } catch (e) {
      setState({ kind: "none" });
      setMessage({ tone: "alert", text: e instanceof Error ? e.message : "Couldn't read the offline map" });
    }
  }, []);

  // Re-check each time the page is opened.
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

  const download = async (from?: PackProgress) => {
    setMessage(null);
    downloading.current = true;
    setState({ kind: "downloading", progress: from });
    try {
      await downloadPack({
        onProgress: (progress) => {
          if (progress.complete) {
            downloading.current = false;
            setState({ kind: "done", progress });
            setMessage({ tone: "ok", text: "Offline map saved. The Map page now works without internet in this area." });
          } else {
            setState({ kind: "downloading", progress });
          }
        },
        onError: (text) => {
          downloading.current = false;
          setMessage({ tone: "alert", text: `Download stopped: ${text}` });
          void refresh();
        },
      });
    } catch (e) {
      downloading.current = false;
      setMessage({ tone: "alert", text: e instanceof Error ? e.message : "Download failed" });
      void refresh();
    }
  };

  const remove = async () => {
    setMessage(null);
    setDeleting(true);
    try {
      await deletePack();
      setState({ kind: "none" });
      setMessage({ tone: "ok", text: "Offline map deleted" });
    } catch (e) {
      setMessage({ tone: "alert", text: e instanceof Error ? e.message : "Couldn't delete the offline map" });
    } finally {
      setDeleting(false);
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
    <Card>
      <View className="gap-3">
        <Row label={OFFLINE_AREA.label} value={status} />
        {state.kind === "downloading" && (
          <View className="h-2 overflow-hidden rounded-full bg-card-alt">
            <View
              className="h-full rounded-full bg-ok"
              style={{ width: `${packPercent(state.progress?.percentage)}%` }}
            />
          </View>
        )}
      </View>
      {state.kind === "none" && (
        <Button label={`Download map (${OFFLINE_AREA.label})`} tone="success" onPress={() => void download()} />
      )}
      {state.kind === "partial" && <Button label="Resume download" tone="success" disabled={deleting} onPress={() => void download()} />}
      {(state.kind === "done" || state.kind === "partial") && (
        <Button label="Delete offline map" busyLabel="Deleting…" tone="plain" busy={deleting} onPress={remove} />
      )}
      {state.kind !== "done" && (
        <Note tone="info">The same map as online, saved on the phone.</Note>
      )}
      {state.kind !== "done" && <Note tone="warn">Download it once while you have internet.</Note>}
      {message && <Note tone={message.tone}>{message.text}</Note>}
    </Card>
  );
}
