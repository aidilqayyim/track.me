import {
  Camera,
  GeoJSONSource,
  Layer,
  Map,
  Marker,
  type CameraRef,
  type StyleSpecification,
} from "@maplibre/maplibre-react-native";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { NodeCallout, STATUS_COLOR, STATUS_LABEL, StatusPill } from "@/components/NodeCallout";
import { Icon, Logo } from "@/components/ui/Icon";
import { useTabBarSpace } from "@/components/ui/layout";
import { MAP_SHADOW, MapControl } from "@/components/ui/MapControl";
import { PressableScale } from "@/components/ui/PressableScale";
import { Text } from "@/components/ui/Text";
import { colors } from "@/components/ui/theme";
import { useDevice } from "@/context/DeviceContext";
import { useNodes } from "@/context/NodesContext";
import { usePositionRequest, type ActiveRequest } from "@/context/PositionRequestContext";
import { nodeStatus, type MeshNode, type NodeStatus } from "@/lib/mesh/nodes";
import { MAP_STYLE_URL } from "@/lib/offlineArea";

const UPM_CENTER: [number, number] = [101.715, 3.0];
const BLANK_STYLE: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [{ id: "bg", type: "background", paint: { "background-color": "#eef2f1" } }],
};

/** Which bottom card is open. Only one at a time. */
type Panel = "legend" | "log" | null;

// The Liberty style always; with no internet MapLibre serves it from the saved offline map.
// "blank" only when it can't load at all (no internet and nothing saved).
type BaseMap = { kind: "online"; style: string } | { kind: "blank"; style: StyleSpecification };

export default function MapScreen() {
  const { nodes, nowSec, thresholdMinutes, myNodeNum } = useNodes();
  const cameraRef = useRef<CameraRef>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [base, setBase] = useState<BaseMap>({ kind: "online", style: MAP_STYLE_URL });
  const [panel, setPanel] = useState<Panel>(null);
  const { pairing } = useDevice();
  const insets = useSafeAreaInsets();
  const bottomSpace = useTabBarSpace();

  // A blank map retries the real one on the next visit (internet back, or a map just downloaded).
  useFocusEffect(
    useCallback(() => {
      setBase((prev) => (prev.kind === "blank" ? { kind: "online", style: MAP_STYLE_URL } : prev));
    }, []),
  );

  // No internet and no offline map: keep showing the dots on a plain background.
  const onMapFailed = () => {
    if (base.kind === "online") setBase({ kind: "blank", style: BLANK_STYLE });
  };

  const geojson = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: "FeatureCollection",
      features: nodes
        .filter((n) => n.lat !== undefined && n.lon !== undefined)
        .map((n) => {
          const status = nodeStatus(n, myNodeNum, nowSec, thresholdMinutes);
          return {
            type: "Feature",
            id: n.nodeNum,
            geometry: { type: "Point", coordinates: [n.lon!, n.lat!] },
            properties: { nodeNum: n.nodeNum, color: STATUS_COLOR[status], label: n.shortName ?? "" },
          };
        }),
    }),
    [nodes, myNodeNum, nowSec, thresholdMinutes],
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
    cameraRef.current?.easeTo({ center: requestedLngLat, zoom: 16, duration: 600 });
  }, [active, requestedLngLat]);

  const selectedNode = nodes.find((n) => n.nodeNum === selected);
  const me = nodes.find((n) => n.nodeNum === myNodeNum);

  const showNotice = (text: string) => {
    setNotice(text);
    setTimeout(() => setNotice(null), 3000);
  };

  const centreOn = (lat: number, lon: number) =>
    cameraRef.current?.easeTo({ center: [lon, lat], zoom: 16, duration: 600 });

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
    (base.kind === "blank"
      ? "No internet and no offline map. Download the map on the Connect tab."
      : nodes.length === 0
        ? "No nodes yet. Pair your device on the Connect tab."
        : null);

  return (
    <View className="flex-1 bg-page">
      <Map
        style={{ flex: 1 }}
        mapStyle={base.style}
        onDidFailLoadingMap={onMapFailed}
        // A TextureView, so the frosted tab bar can blur the map behind it.
        androidView="texture"
      >
        <Camera ref={cameraRef} initialViewState={{ center: UPM_CENTER, zoom: 13 }} />
        <GeoJSONSource
          id="nodes"
          data={geojson}
          hitbox={{ top: 16, right: 16, bottom: 16, left: 16 }}
          onPress={(e) => {
            const num = e.nativeEvent.features[0]?.properties?.nodeNum;
            if (typeof num === "number") {
              setPanel(null);
              setSelected(num);
            }
          }}
        >
          <Layer
            id="node-dots"
            type="circle"
            paint={{
              "circle-radius": 8,
              "circle-color": ["get", "color"],
              "circle-stroke-color": "#ffffff",
              "circle-stroke-width": 2,
            }}
          />
          {/* Labels need the style's fonts; the blank fallback has none. */}
          {base.kind !== "blank" && (
            <Layer
              id="node-labels"
              type="symbol"
              layout={{
                "text-field": ["get", "label"],
                "text-font": ["Noto Sans Regular"],
                "text-size": 12,
                "text-offset": [0, 1.4],
                "text-anchor": "top",
              }}
              paint={{ "text-color": colors.ink, "text-halo-color": "#ffffff", "text-halo-width": 1.5 }}
            />
          )}
        </GeoJSONSource>
        {active && requestedLngLat && (
          <Marker id="position-request" lngLat={requestedLngLat} anchor="bottom" offset={[0, -14]}>
            <RequestStatus phase={active.phase} />
          </Marker>
        )}
      </Map>

      {/* Logo, top left. */}
      <View
        style={[MAP_SHADOW, { top: insets.top + 12 }]}
        className="absolute left-5 h-14 w-14 items-center justify-center rounded-full border border-line bg-card"
      >
        <Logo />
      </View>

      {/* Messages at the top, under the logo. */}
      <View pointerEvents="box-none" style={{ top: insets.top + 80 }} className="absolute left-4 right-4 items-center gap-2">
        {/* Node with no known position: show the request status here instead. */}
        {active && !requestedLngLat && <RequestStatus phase={active.phase} />}
        {topMessage && (
          <Text
            style={MAP_SHADOW}
            className="max-w-[384px] rounded-2xl border border-line bg-card/95 px-4 py-3 text-center text-sm text-ink"
          >
            {topMessage}
          </Text>
        )}
      </View>

      {/* Round buttons, above the tab bar. Hidden while a card is open. */}
      {!cardOpen && (
        <>
          <View style={{ bottom: bottomSpace }} className="absolute left-4 gap-3">
            <MapControl icon="list" label="Legend" onPress={() => togglePanel("legend")} />
            <MapControl icon="bell" label="Log" color={colors.danger} onPress={() => togglePanel("log")} />
          </View>
          <View style={{ bottom: bottomSpace }} className="absolute right-4 gap-3">
            <MapControl icon="crosshair" label="Centre on me" color="#7c3aed" onPress={centreOnMe} />
            {isHiker && (
              <MapControl
                icon="warning"
                label="Emergency"
                color={colors.danger}
                onPress={() => showNotice("The emergency alert isn't available yet")}
              />
            )}
          </View>
        </>
      )}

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
                  ? { busy, onPress: () => request(selectedNode.nodeNum) }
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
                        <View style={{ backgroundColor: STATUS_COLOR[st] }} className="h-3 w-3 rounded-full" />
                        <View className="flex-1">
                          <Text className="font-semibold text-ink" numberOfLines={1}>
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
              <Text className="text-sm text-muted">No alerts yet</Text>
            </PanelCard>
          )}
        </View>
      )}
    </View>
  );
}

function PanelCard({ title, onClose, children }: { title: string; onClose(): void; children: ReactNode }) {
  return (
    <View style={MAP_SHADOW} className="gap-2 rounded-2xl border border-line bg-card p-[18px]">
      <View className="flex-row items-center justify-between">
        <Text className="text-base font-bold text-ink">{title}</Text>
        <PressableScale accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={12} pressedScale={0.8}>
          <Icon name="close" size={20} color={colors.muted} />
        </PressableScale>
      </View>
      {children}
    </View>
  );
}

const PHASE_LOOK: Record<ActiveRequest["phase"], { icon: string; text: string; color: string }> = {
  pending: { icon: "", text: "Requesting…", color: colors.ink },
  success: { icon: "✓", text: "Location updated!", color: "#16a34a" },
  error: { icon: "✕", text: "Error", color: "#dc2626" },
};

function RequestStatus({ phase }: { phase: ActiveRequest["phase"] }) {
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
      <Text style={{ color: look.color }} className="font-semibold">
        {look.text}
      </Text>
    </View>
  );
}
