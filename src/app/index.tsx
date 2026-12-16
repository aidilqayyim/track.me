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
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { NodeCallout, STATUS_COLOR } from "@/components/NodeCallout";
import { useNodes } from "@/context/NodesContext";
import { usePositionRequest, type ActiveRequest } from "@/context/PositionRequestContext";
import { nodeStatus } from "@/lib/mesh/nodes";
import { loadOfflineStyle } from "@/lib/offlineMap";

const ONLINE_STYLE = "https://tiles.openfreemap.org/styles/liberty";
const UPM_CENTER: [number, number] = [101.715, 3.0];
const BLANK_STYLE: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [{ id: "bg", type: "background", paint: { "background-color": "#eef2f1" } }],
};

type BaseMap =
  | { kind: "online"; style: string }
  | { kind: "offline"; style: StyleSpecification }
  | { kind: "blank"; style: StyleSpecification };

export default function MapScreen() {
  const { nodes, nowSec, thresholdMinutes, myNodeNum } = useNodes();
  const cameraRef = useRef<CameraRef>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [base, setBase] = useState<BaseMap>({ kind: "online", style: ONLINE_STYLE });

  // Re-check on every visit so a map downloaded on the Pairing tab is used straight away.
  // Keep the same offline style object once loaded, so the map doesn't reload on every visit.
  // A blank map (online failed) retries online on the next visit.
  useFocusEffect(
    useCallback(() => {
      void loadOfflineStyle("upm").then((s) =>
        setBase((prev) => {
          if (s) return prev.kind === "offline" ? prev : { kind: "offline", style: s as StyleSpecification };
          return prev.kind === "online" ? prev : { kind: "online", style: ONLINE_STYLE };
        }),
      );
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
  const { active } = usePositionRequest();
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

  const centreOnMe = () => {
    if (me?.lat === undefined || me.lon === undefined) {
      setNotice("Your device has no GPS fix yet");
      setTimeout(() => setNotice(null), 3000);
      return;
    }
    cameraRef.current?.easeTo({ center: [me.lon, me.lat], zoom: 16, duration: 600 });
  };

  return (
    <View className="flex-1">
      <Map style={{ flex: 1 }} mapStyle={base.style} onDidFailLoadingMap={onMapFailed}>
        <Camera ref={cameraRef} initialViewState={{ center: UPM_CENTER, zoom: 13 }} />
        <GeoJSONSource
          id="nodes"
          data={geojson}
          hitbox={{ top: 16, right: 16, bottom: 16, left: 16 }}
          onPress={(e) => {
            const num = e.nativeEvent.features[0]?.properties?.nodeNum;
            if (typeof num === "number") setSelected(num);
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
              paint={{ "text-color": "#0f172a", "text-halo-color": "#ffffff", "text-halo-width": 1.5 }}
            />
          )}
        </GeoJSONSource>
        {active && requestedLngLat && (
          <Marker id="position-request" lngLat={requestedLngLat} anchor="bottom" offset={[0, -14]}>
            <RequestStatus phase={active.phase} />
          </Marker>
        )}
      </Map>

      {/* Node with no known position: show the request status at the top instead. */}
      {active && !requestedLngLat && (
        <View className="absolute left-4 right-4 top-28 items-center">
          <RequestStatus phase={active.phase} />
        </View>
      )}

      <View className="absolute right-4 top-14 gap-2">
        <Pressable onPress={centreOnMe} className="rounded-full bg-white px-4 py-2 shadow">
          <Text className="font-semibold text-blue-700">Centre on me</Text>
        </Pressable>
      </View>

      {base.kind === "blank" && (
        <Text className="absolute left-4 right-4 top-28 rounded-lg bg-white/90 p-3 text-center text-slate-700">
          No internet and no offline map. Download the UPM map on the Pairing tab.
        </Text>
      )}

      {notice && (
        <Text className="absolute left-4 right-4 top-28 rounded-lg bg-slate-800 p-3 text-center text-white">
          {notice}
        </Text>
      )}

      {nodes.length === 0 && (
        <Text className="absolute bottom-6 left-4 right-4 rounded-lg bg-white/90 p-3 text-center text-slate-700">
          No nodes yet. Pair your device on the Pairing tab.
        </Text>
      )}

      {selectedNode && (
        <View className="absolute bottom-4 left-4 right-4">
          <NodeCallout
            node={selectedNode}
            status={nodeStatus(selectedNode, myNodeNum, nowSec, thresholdMinutes)}
            nowSec={nowSec}
            onClose={() => setSelected(null)}
          />
        </View>
      )}
    </View>
  );
}

const PHASE_LOOK: Record<ActiveRequest["phase"], { icon: string; text: string; color: string }> = {
  pending: { icon: "", text: "Requesting…", color: "#0f172a" },
  success: { icon: "✓", text: "Location updated!", color: "#16a34a" },
  error: { icon: "✕", text: "Error", color: "#dc2626" },
};

function RequestStatus({ phase }: { phase: ActiveRequest["phase"] }) {
  const look = PHASE_LOOK[phase];
  return (
    <View className="flex-row items-center gap-2 rounded-full bg-white px-3 py-1.5 shadow">
      {phase === "pending" ? (
        <ActivityIndicator size="small" color="#2563eb" />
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
