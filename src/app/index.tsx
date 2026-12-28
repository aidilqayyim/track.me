import { Camera, CircleLayer, MapView, MarkerView, ShapeSource, SymbolLayer } from "@rnmapbox/maps";
import { BlurTargetView } from "expo-blur";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { ActivityIndicator, Alert, Animated, ScrollView, View } from "react-native";
import { NodeCallout, STATUS_COLOR, StatusPill } from "@/components/NodeCallout";
import { Fade } from "@/components/ui/Fade";
import { GlassCard, GlassTarget } from "@/components/ui/Glass";
import { Icon } from "@/components/ui/Icon";
import { useTabBarSpace } from "@/components/ui/layout";
import { MAP_SHADOW, MapControl } from "@/components/ui/MapControl";
import { EASE } from "@/components/ui/motion";
import { BusyText, LoadingText } from "@/components/ui/LoadingText";
import { PressableScale } from "@/components/ui/PressableScale";
import { Text } from "@/components/ui/Text";
import { colors } from "@/components/ui/theme";
import { useMapFade } from "@/components/useMapFade";
import { useTakeMapPicture } from "@/components/useTakeMapPicture";
import { useAlerts, type FlagStage } from "@/context/AlertsContext";
import { useDevice } from "@/context/DeviceContext";
import { useNodes } from "@/context/NodesContext";
import { usePositionRequest, type ActiveRequest } from "@/context/PositionRequestContext";
import { useSos } from "@/context/SosContext";
import { useTopSpace } from "@/context/TopBarsContext";
import { liveSuffix, logLine, type LogEntry } from "@/lib/alerts/logText";
import { silentMinutes, stageOf } from "@/lib/alerts/watch";
import type { HikerSos } from "@/lib/sos/state";
import { STATUS_LABEL, drawRank, nodeStatus, type MeshNode, type NodeStatus } from "@/lib/mesh/nodes";
import { useMapboxReady } from "@/lib/mapbox";
import { MAP_STYLE_URL } from "@/lib/offlineArea";

const UPM_CENTER: [number, number] = [101.715, 3.0];
const BLANK_STYLE = JSON.stringify({
  version: 8,
  sources: {},
  layers: [{ id: "bg", type: "background", paint: { "background-color": "#eef2f1" } }],
});

/** Which bottom card is open. Only one at a time. */
type Panel = "legend" | "log" | null;

// The Mapbox style always; with no internet Mapbox serves it from the saved offline map.
// "blank" only when it can't load at all (no internet and nothing saved).
type BaseMap = "online" | "blank";

const NODE_DOTS = (
  <CircleLayer
    key="node-dots"
    id="node-dots"
    style={{
      // At one place: a hiker in trouble on top, then you, then the others.
      circleSortKey: ["get", "rank"],
      circleRadius: 8,
      circleColor: ["get", "color"],
      circleStrokeColor: "#ffffff",
      circleStrokeWidth: 2,
    }}
  />
);

/** Labels need the style's fonts; the blank fallback has none. */
const NODE_LABELS = (
  <SymbolLayer
    key="node-labels"
    id="node-labels"
    style={{
      textField: ["get", "label"],
      // A pair the style uses itself, so it's in the offline map too.
      textFont: ["DIN Pro Medium", "Arial Unicode MS Regular"],
      textSize: 12,
      // Under the dot, or at another side when a name is there already.
      textVariableAnchor: ["top", "bottom", "left", "right"],
      textRadialOffset: 1.2,
      symbolSortKey: ["-", 0, ["get", "rank"]],
      textColor: colors.ink,
      textHaloColor: "#ffffff",
      textHaloWidth: 1.5,
    }}
  />
);

/** The logo and credits button sit at the top left (user, 2026-12-28). Mapbox requires them to stay
 * visible on the map, so the messages start below them. */
const LOGO_LEFT = 16;
const CREDITS_LEFT = LOGO_LEFT + 92;
const LOGO_TOP = 8;
const MESSAGES_TOP = LOGO_TOP + 32;

export default function MapScreen() {
  const { nodes, nowSec, thresholdMinutes, myNodeNum } = useNodes();
  const cameraRef = useRef<Camera>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [base, setBase] = useState<BaseMap>("online");
  const [panel, setPanel] = useState<Panel>(null);
  const { pairing } = useDevice();
  const alerts = useAlerts();
  const alerted = useMemo(() => new Set(alerts.openAlerts.map((a) => a.nodeId)), [alerts.openAlerts]);
  const sos = useSos();
  const sosOpen = useMemo(() => new Set(sos.open.map((e) => e.nodeId)), [sos.open]);
  // An open SOS first, then silent from 1/threshold, lost once its alert is raised. Red either way.
  const stageFor = useCallback(
    (nodeId: string): FlagStage | "ok" => {
      if (alerts.mapPreview?.nodeId === nodeId) return alerts.mapPreview.stage;
      if (sosOpen.has(nodeId)) return "sos";
      if (alerted.has(nodeId)) return "lost";
      return stageOf(alerts.watch[nodeId]) === "ok" ? "ok" : "silent";
    },
    [alerted, sosOpen, alerts.watch, alerts.mapPreview],
  );
  const topSpace = useTopSpace();
  const bottomSpace = useTabBarSpace();

  const mapRef = useRef<MapView>(null);
  // What the glass buttons and cards blur: only the map, never themselves.
  const mapTarget = useRef<ComponentRef<typeof View>>(null);
  const mapIdle = useTakeMapPicture(mapRef, base === "online");
  const mapReady = useMapboxReady();
  /** The map's style has loaded, so a later error is only a missing piece of it. */
  const styleLoaded = useRef(false);
  const { opacity, drawn } = useMapFade();

  // A blank map retries the real one on the next visit (internet back, or a map just downloaded).
  useFocusEffect(
    useCallback(() => {
      setBase((prev) => {
        if (prev === "blank") styleLoaded.current = false;
        return "online";
      });
    }, []),
  );

  // No internet and no offline map: keep showing the dots on a plain background.
  const onMapError = (e?: { type?: string }) => {
    if (base === "online" && e?.type === "style" && !styleLoaded.current) setBase("blank");
  };

  const geojson = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: "FeatureCollection",
      features: nodes
        .filter((n) => n.lat !== undefined && n.lon !== undefined)
        .map((n) => {
          const status = nodeStatus(n, myNodeNum, nowSec, thresholdMinutes);
          // A silent or lost hiker shows red.
          const color = stageFor(n.nodeId) !== "ok" ? colors.danger : STATUS_COLOR[status];
          return {
            type: "Feature",
            id: n.nodeNum,
            geometry: { type: "Point", coordinates: [n.lon!, n.lat!] },
            properties: {
              nodeNum: n.nodeNum,
              color,
              label: n.shortName ?? "",
              rank: drawRank(n, stageFor(n.nodeId) !== "ok", myNodeNum),
            },
          };
        }),
    }),
    [nodes, myNodeNum, nowSec, thresholdMinutes, stageFor],
  );

  const flagged = nodes.filter((n) => n.lat !== undefined && n.lon !== undefined && stageFor(n.nodeId) !== "ok");
  // An SOS from a hiker this phone has no position for: mark the position sent inside the SOS.
  const sosOnly = sos.open.filter(
    (e) => e.lat !== undefined && e.lon !== undefined && !flagged.some((n) => n.nodeId === e.nodeId),
  );

  // Request position: centre on the node when a request starts, and on its new fix when it succeeds.
  const { active, request } = usePositionRequest();
  const requested = active ? nodes.find((n) => n.nodeNum === active.nodeNum) : undefined;
  const requestedLngLat: [number, number] | null = active?.fix
    ? [active.fix.lon, active.fix.lat]
    : requested?.lat !== undefined && requested.lon !== undefined
      ? [requested.lon, requested.lat]
      : null;
  const centredFor = useRef<string | null>(null);
  useEffect(() => {
    if (!active || !requestedLngLat) return;
    const key = `${active.seq}:${active.phase === "success" ? "success" : "start"}`;
    if (centredFor.current === key) return;
    centredFor.current = key;
    cameraRef.current?.setCamera({ centerCoordinate: requestedLngLat, zoomLevel: 16, animationDuration: 600, animationMode: "easeTo" });
  }, [active, requestedLngLat]);

  const selectedNode = nodes.find((n) => n.nodeNum === selected);
  const me = nodes.find((n) => n.nodeNum === myNodeNum);

  const showNotice = (text: string) => {
    setNotice(text);
    setTimeout(() => setNotice(null), 3000);
  };

  const centreOn = (lat: number, lon: number) =>
    cameraRef.current?.setCamera({ centerCoordinate: [lon, lat], zoomLevel: 16, animationDuration: 600, animationMode: "easeTo" });

  const centreOnMe = () => {
    if (me?.lat === undefined || me.lon === undefined) {
      showNotice("Your device has no GPS fix yet");
      return;
    }
    centreOn(me.lat, me.lon);
  };

  // Legend: centre on the node and show its info card.
  const pickFromLegend = (n: MeshNode) => {
    if (n.lat === undefined || n.lon === undefined) {
      showNotice(`${n.longName || n.nodeId} has no GPS position yet`);
      return;
    }
    setPanel(null);
    setSelected(n.nodeNum);
    centreOn(n.lat, n.lon);
  };

  // "Show on map" in the alert dialog, from any tab.
  const focusSeen = useRef(0);
  useEffect(() => {
    const f = alerts.focus;
    if (!f || f.seq === focusSeen.current) return;
    focusSeen.current = f.seq;
    const n = nodes.find((x) => x.nodeId === f.nodeId);
    if (n) pickFromLegend(n);
    else showNotice(`${f.nodeId} has no GPS position yet`);
  }, [alerts.focus]);

  // The hiker has checked in or handed the device in.
  const confirmStopWatching = (n: MeshNode) => {
    const name = n.longName || n.nodeId;
    Alert.alert(`Stop watching ${name}?`, "It won't raise alerts until it sends a position again.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Stop watching",
        style: "destructive",
        onPress: () => {
          alerts.stopWatching(n.nodeId);
          setSelected(null);
          showNotice(`Stopped watching ${name}`);
        },
      },
    ]);
  };

  // Everything in the Log counts as seen while it's open.
  const logOpen = panel === "log" && selectedNode === undefined;
  const { markLogRead } = alerts;
  useEffect(() => {
    if (logOpen) markLogRead();
  }, [logOpen, markLogRead]);

  /** The SOS or "I'm safe" being handed to the device now. */
  const [sosBusy, setSosBusy] = useState<"sos" | "safe" | null>(null);
  // Hiker: the emergency button asks first, then sends to the base every 30 s until "I'm safe".
  const confirmSos = () =>
    Alert.alert("Send emergency to base?", "Your position goes to the base every 30 seconds until you tap I'm safe.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Send SOS",
        style: "destructive",
        onPress: () => {
          setSosBusy("sos");
          void sos
            .sendSos()
            .then((ok) => {
              if (!ok) showNotice("Can't reach your device. Retrying every 30 s");
            })
            .finally(() => setSosBusy(null));
        },
      },
    ]);
  const confirmSafe = () =>
    Alert.alert("Are you safe?", "This tells the base you're safe and stops the SOS.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "I'm safe",
        onPress: () => {
          setSosBusy("safe");
          void sos
            .imSafe()
            .then((ok) => {
              if (!ok) Alert.alert("Couldn't send", "Connect to your device, then tap I'm safe again.");
            })
            .finally(() => setSosBusy(null));
        },
      },
    ]);

  const togglePanel = (p: Exclude<Panel, null>) => {
    setSelected(null);
    setPanel((cur) => (cur === p ? null : p));
  };

  const isBase = pairing?.role === "base";
  const isHiker = pairing?.role === "hiker";
  const busy = active?.phase === "pending";
  const statusOf = (n: MeshNode): NodeStatus => nodeStatus(n, myNodeNum, nowSec, thresholdMinutes);
  const cardOpen = selectedNode !== undefined || panel !== null;
  const topMessage =
    notice ??
    (base === "blank"
      ? "No offline map saved. Download it on the Settings page."
      : nodes.length === 0
        ? "No nodes yet. Pair your device on the Connect page."
        : null);

  return (
    <GlassTarget.Provider value={mapTarget}>
      <Animated.View needsOffscreenAlphaCompositing style={{ flex: 1, opacity }}>
        <BlurTargetView ref={mapTarget} style={{ flex: 1, backgroundColor: colors.page }}>
          {mapReady && (
            <MapView
              ref={mapRef}
              style={{ flex: 1 }}
              {...(base === "blank" ? { styleJSON: BLANK_STYLE } : { styleURL: MAP_STYLE_URL })}
              projection="mercator"
              onDidFinishLoadingStyle={() => {
                styleLoaded.current = true;
              }}
              onDidFinishRenderingFrame={drawn}
              onDidFinishRenderingFrameFully={drawn}
              onMapIdle={mapIdle}
              onMapLoadingError={onMapError}
              // A TextureView, so the glass tab bar can blur the map behind it.
              surfaceView={false}
              scaleBarEnabled={false}
              compassEnabled
              compassFadeWhenNorth
              compassPosition={{ top: topSpace + 12, right: 16 }}
              logoPosition={{ top: topSpace + LOGO_TOP, left: LOGO_LEFT }}
              attributionPosition={{ top: topSpace + LOGO_TOP, left: CREDITS_LEFT }}
            >
              <Camera ref={cameraRef} defaultSettings={{ centerCoordinate: UPM_CENTER, zoomLevel: 13 }} />
              <ShapeSource
                id="nodes"
                shape={geojson}
                hitbox={{ width: 32, height: 32 }}
                onPress={(e) => {
                  const num = e.features[0]?.properties?.nodeNum;
                  if (typeof num === "number") {
                    setPanel(null);
                    setSelected(num);
                  }
                }}
              >
                {base === "blank" ? NODE_DOTS : [NODE_DOTS, NODE_LABELS]}
              </ShapeSource>
              {/* Taps go through these marks to the dot under them. */}
              {flagged.map((n) => (
                <MarkerView key={n.nodeNum} coordinate={[n.lon!, n.lat!]} allowOverlap pointerEvents="none">
                  <StageMark stage={stageFor(n.nodeId) as FlagStage} />
                </MarkerView>
              ))}
              {sosOnly.map((e) => (
                <MarkerView key={`sos-${e.nodeId}`} coordinate={[e.lon!, e.lat!]} allowOverlap pointerEvents="none">
                  <StageMark stage="sos" />
                </MarkerView>
              ))}
              {active && requestedLngLat && (
                <MarkerView key="position-request" coordinate={requestedLngLat} anchor={{ x: 0.5, y: 1 }} allowOverlap pointerEvents="none">
                  {/* Above the dot. */}
                  <View style={{ paddingBottom: 14 }}>
                    <RequestStatus phase={active.phase} notSent={active.notSent} />
                  </View>
                </MarkerView>
              )}
            </MapView>
          )}
        </BlurTargetView>

        {/* Messages at the top. The map has no page title (user, 2026-12-27). */}
        <View pointerEvents="box-none" style={{ top: topSpace + MESSAGES_TOP }} className="absolute left-4 right-4 items-center gap-2">
          {isHiker && sos.mine && <SosPanel sos={sos.mine} failed={sos.sendFailed} busy={sosBusy === "safe"} onSafe={confirmSafe} />}
          {sosBusy === "sos" && !sos.mine && (
            <View style={MAP_SHADOW} className="rounded-2xl bg-danger px-4 py-3">
              <LoadingText text="Sending SOS…" className="text-base font-extrabold text-white" />
            </View>
          )}
          {/* Node with no known position: show the request status here instead. */}
          {active && !requestedLngLat && <RequestStatus phase={active.phase} notSent={active.notSent} />}
          {topMessage && (
            <GlassCard className="max-w-[384px] px-4 py-3">
              <Text className="text-center text-sm text-ink">{topMessage}</Text>
            </GlassCard>
          )}
        </View>

        {/* Round buttons, above the tab bar. They fade out while a card is open. */}
        <Fade visible={!cardOpen} style={{ position: "absolute", left: 16, bottom: bottomSpace, gap: 12 }}>
          <MapControl icon="list" label="Legend" onPress={() => togglePanel("legend")} />
          <View>
            <MapControl icon="bell" label="Log" color={colors.danger} onPress={() => togglePanel("log")} />
            {alerts.unread > 0 && (
              <View
                pointerEvents="none"
                accessibilityLabel={`${alerts.unread} unread`}
                className="absolute -right-0.5 -top-0.5 h-4 w-4 rounded-full border-2 border-card bg-danger"
              />
            )}
          </View>
        </Fade>
        <Fade visible={!cardOpen} style={{ position: "absolute", right: 16, bottom: bottomSpace, gap: 12 }}>
          <MapControl icon="crosshair" label="Centre on me" color="#7c3aed" onPress={centreOnMe} />
          {isHiker && !sos.mine && (
            <MapControl icon="warning" label="Emergency" color={colors.danger} onPress={confirmSos} />
          )}
        </Fade>

        {cardOpen && (
          <View style={{ bottom: bottomSpace }} className="absolute left-4 right-4">
            {selectedNode ? (
              <NodeCallout
                node={selectedNode}
                status={statusOf(selectedNode)}
                nowSec={nowSec}
                onClose={() => setSelected(null)}
                request={
                  isBase && selectedNode.nodeNum !== myNodeNum
                    ? {
                        busy: busy && active?.nodeNum === selectedNode.nodeNum,
                        disabled: busy,
                        onPress: () => request(selectedNode.nodeNum),
                      }
                    : undefined
                }
                stopWatching={
                  alerts.enabled &&
                  selectedNode.nodeNum !== myNodeNum &&
                  (selectedNode.nodeId in alerts.watch || alerted.has(selectedNode.nodeId))
                    ? () => confirmStopWatching(selectedNode)
                    : undefined
                }
              />
            ) : panel === "legend" ? (
              <PanelCard title="Legend" onClose={() => setPanel(null)}>
                <View className="flex-row flex-wrap gap-x-4 gap-y-1 pb-1">
                  {(Object.keys(STATUS_COLOR) as NodeStatus[]).map((st) => (
                    <View key={st} className="flex-row items-center gap-1.5">
                      <View style={{ backgroundColor: STATUS_COLOR[st] }} className="h-2.5 w-2.5 rounded-full" />
                      <Text className="text-xs text-muted">{STATUS_LABEL[st]}</Text>
                    </View>
                  ))}
                  {alerts.enabled && (
                    <View className="flex-row items-center gap-1.5">
                      <View style={{ backgroundColor: colors.danger }} className="h-2.5 w-2.5 rounded-full" />
                      <Text className="text-xs text-muted">Signal lost / SOS</Text>
                    </View>
                  )}
                </View>
                {nodes.length === 0 ? (
                  <Text className="text-sm text-muted">No nodes heard yet</Text>
                ) : (
                  <ScrollView style={{ maxHeight: 280 }}>
                    {nodes.map((n) => {
                      const st = statusOf(n);
                      const noFix = n.lat === undefined || n.lon === undefined;
                      return (
                        <PressableScale
                          key={n.nodeNum}
                          accessibilityRole="button"
                          onPress={() => pickFromLegend(n)}
                          pressedScale={0.97}
                          className="flex-row items-center gap-3 rounded-2xl px-2 py-2.5"
                        >
                          <View
                            style={{ backgroundColor: stageFor(n.nodeId) !== "ok" ? colors.danger : STATUS_COLOR[st] }}
                            className="h-3 w-3 rounded-full"
                          />
                          <View className="flex-1">
                            <Text className="font-semibold text-ink">
                              {n.longName || n.nodeId}
                            </Text>
                            <Text className="text-xs text-muted">{noFix ? "No GPS position yet" : n.nodeId}</Text>
                          </View>
                          <StatusPill status={st} />
                        </PressableScale>
                      );
                    })}
                  </ScrollView>
                )}
              </PanelCard>
            ) : (
              <PanelCard title="Log" onClose={() => setPanel(null)}>
                <LogList
                  entries={alerts.log}
                  nodes={nodes}
                  // Past the threshold no more lines are added, so the alert line counts on.
                  live={(e) => {
                    if (e.kind === "sos") return sosOpen.has(e.nodeId) ? " · still sending" : "";
                    const w = alerts.watch[e.nodeId];
                    if (e.kind !== "raised" || !w || w.alertRaisedMs === undefined) return "";
                    const m = silentMinutes(w, nowSec * 1000);
                    return m > e.threshold ? liveSuffix(m, e.threshold) : "";
                  }}
                  onPick={(nodeId) => {
                    const n = nodes.find((x) => x.nodeId === nodeId);
                    if (n) pickFromLegend(n);
                    else showNotice(`${nodeId} has no GPS position yet`);
                  }}
                />
              </PanelCard>
            )}
          </View>
        )}
      </Animated.View>
    </GlassTarget.Provider>
  );
}

const RED = colors.danger;
const HALO = { textShadowColor: "#ffffff", textShadowRadius: 4, textShadowOffset: { width: 0, height: 0 } };

/** Drawn over a red dot: a pulsing ring and "Reconnecting…" while silent; two rings and
 * "Signal Lost" once the alert is raised, or "SOS" for an open SOS. The box is centred on the dot. */
function StageMark({ stage }: { stage: FlagStage }) {
  const pulse = useRef(new Animated.Value(0)).current;
  const [dots, setDots] = useState(1);
  useEffect(() => {
    if (stage !== "silent") return;
    const loop = Animated.loop(
      Animated.timing(pulse, { toValue: 1, duration: 1500, easing: EASE, useNativeDriver: true }),
    );
    loop.start();
    const id = setInterval(() => setDots((d) => (d % 3) + 1), 500);
    return () => {
      loop.stop();
      clearInterval(id);
    };
  }, [stage, pulse]);

  const ring = (size: number, width: number, opacity = 1) => ({
    position: "absolute" as const,
    width: size,
    height: size,
    borderRadius: size / 2,
    borderWidth: width,
    borderColor: RED,
    opacity,
  });

  return (
    <View pointerEvents="none" style={{ width: 150, height: 120 }} className="items-center justify-center">
      {stage === "silent" ? (
        <Animated.View
          style={[
            ring(22, 3),
            {
              opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.9, 0] }),
              transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 2.6] }) }],
            },
          ]}
        />
      ) : (
        <>
          <View style={ring(34, 2.5)} />
          <View style={ring(50, 2, 0.75)} />
        </>
      )}
      <View style={{ position: "absolute", top: 12, left: 0, right: 0 }} className="items-center">
        {stage === "silent" ? (
          <Text style={[HALO, { color: RED }]} className="text-sm font-bold">
            Reconnecting{".".repeat(dots)}
            <Text style={{ color: "transparent", textShadowColor: "transparent" }}>{".".repeat(3 - dots)}</Text>
          </Text>
        ) : (
          <Text style={[HALO, { color: RED }]} className="text-sm font-extrabold">
            {stage === "sos" ? "SOS" : "Signal Lost"}
          </Text>
        )}
      </View>
    </View>
  );
}

const LOG_DOT: Record<LogEntry["kind"], string> = {
  silent: colors.warn,
  raised: colors.danger,
  heard: colors.ok,
  stopped: colors.muted,
  sos: colors.danger,
  coming: colors.info,
  safe: colors.ok,
  "sos-sent": colors.danger,
  "sos-reached": colors.info,
  "sos-coming": colors.ok,
  "sos-safe": colors.ok,
  "sos-noresponse": colors.danger,
  "ok-answered": colors.ok,
  "ok-noresponse": colors.danger,
};

const SOS_STATUS: Record<HikerSos["phase"], string> = {
  sending: "Sending to base…",
  received: "Reached base station",
  coming: "Base responded · help is coming",
};

/** Hiker: the SOS being sent, its status and "I'm safe". */
function SosPanel({ sos, failed, busy, onSafe }: { sos: HikerSos; failed: boolean; busy: boolean; onSafe(): void }) {
  const status = failed && sos.phase === "sending" ? "Can't reach your device · retrying" : SOS_STATUS[sos.phase];
  return (
    <View style={MAP_SHADOW} className="w-full max-w-[420px] overflow-hidden rounded-2xl bg-danger">
      <View className="flex-row items-center gap-3 px-4 py-3">
        <Icon name="warning" size={24} color="#ffffff" />
        <View className="flex-1">
          <Text className="text-base font-extrabold text-white">
            {sos.noResponse ? "SOS sent · no response" : "SOS sent"}
          </Text>
          {status.endsWith("…") ? (
            <LoadingText text={status} className="text-sm text-white" />
          ) : (
            <Text className="text-sm text-white">{status}</Text>
          )}
          <Text className="text-xs text-white/80">
            Sent {sos.sends} {sos.sends === 1 ? "time" : "times"} · again every 30 s
          </Text>
        </View>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="I'm safe"
          accessibilityState={{ disabled: busy, busy }}
          disabled={busy}
          onPress={onSafe}
          className="min-h-[44px] items-center justify-center rounded-xl bg-white px-4"
        >
          <BusyText busy={busy} label="I'm safe" busyLabel="Sending…" className="text-sm font-bold text-danger" />
        </PressableScale>
      </View>
    </View>
  );
}

const clock = (at: string) => new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** Newest first. The newest line of a silence still going on counts up live. */
function LogList({
  entries,
  nodes,
  live,
  onPick,
}: {
  entries: LogEntry[];
  nodes: MeshNode[];
  live(e: LogEntry): string;
  onPick(nodeId: string): void;
}) {
  if (entries.length === 0) return <Text className="text-sm text-muted">No alerts yet</Text>;
  const newest = new Set<number>();
  const seen = new Set<string>();
  for (const e of entries) {
    if (seen.has(e.nodeId)) continue;
    seen.add(e.nodeId);
    if (e.kind === "silent" || e.kind === "raised") newest.add(e.id);
  }
  return (
    <ScrollView style={{ maxHeight: 300 }}>
      {entries.map((e) => {
        const n = nodes.find((x) => x.nodeId === e.nodeId);
        const name = n?.longName || n?.shortName || e.nodeId;
        return (
          <PressableScale
            key={e.id}
            accessibilityRole="button"
            onPress={() => onPick(e.nodeId)}
            pressedScale={0.97}
            className="flex-row items-center gap-3 rounded-2xl px-2 py-2.5"
          >
            <View style={{ backgroundColor: LOG_DOT[e.kind] }} className="h-2.5 w-2.5 rounded-full" />
            <Text className="min-w-[48px] text-xs text-muted">{clock(e.at)}</Text>
            <Text className={`flex-1 text-sm ${e.kind === "raised" ? "font-semibold text-danger" : "text-ink"}`}>
              {logLine(e, name)}
              {newest.has(e.id) ? live(e) : ""}
            </Text>
          </PressableScale>
        );
      })}
    </ScrollView>
  );
}

function PanelCard({ title, onClose, children }: { title: string; onClose(): void; children: ReactNode }) {
  return (
    <GlassCard className="gap-2 p-[18px]">
      <View className="flex-row items-center justify-between">
        <Text className="text-base font-bold text-ink">{title}</Text>
        <PressableScale accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={12} pressedScale={0.8}>
          <Icon name="close" size={20} color={colors.muted} />
        </PressableScale>
      </View>
      {children}
    </GlassCard>
  );
}

const PHASE_LOOK: Record<ActiveRequest["phase"], { icon: string; text: string; color: string }> = {
  pending: { icon: "", text: "Requesting…", color: colors.ink },
  success: { icon: "✓", text: "Location updated!", color: "#16a34a" },
  error: { icon: "✕", text: "No answer from the device", color: "#dc2626" },
};

/** The request never left: this phone couldn't reach its own device. */
const NOT_SENT = "Not sent. Check your device's connection";

function RequestStatus({ phase, notSent }: { phase: ActiveRequest["phase"]; notSent?: boolean }) {
  const look = PHASE_LOOK[phase];
  return (
    <View style={MAP_SHADOW} className="flex-row items-center gap-2 rounded-full border border-line bg-card px-3.5 py-2">
      {phase === "pending" ? (
        <ActivityIndicator size="small" color={colors.info} />
      ) : (
        <Text style={{ color: look.color }} className="text-lg font-bold">
          {look.icon}
        </Text>
      )}
      {phase === "pending" ? (
        <LoadingText text={look.text} className="font-semibold text-ink" />
      ) : (
        <Text style={{ color: look.color }} className="shrink font-semibold">
          {notSent ? NOT_SENT : look.text}
        </Text>
      )}
    </View>
  );
}
