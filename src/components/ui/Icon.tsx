// Line icons (24x24, round caps), drawn with react-native-svg.
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { colors } from "./theme";

export type IconName =
  | "chat"
  | "nodes"
  | "map"
  | "connect"
  | "settings"
  | "list"
  | "bell"
  | "crosshair"
  | "warning"
  | "close"
  | "pin"
  | "check"
  | "checks"
  | "plus"
  | "send"
  | "back"
  | "clock"
  | "users";

function Shapes({ name }: { name: IconName }) {
  switch (name) {
    case "check":
      return <Path d="M4 12.5 9.5 18 20 6.5" />;
    case "checks":
      return <Path d="M2 12.5 7 17.5 16.5 7M11 16.5l1 1L21.5 7" />;
    case "plus":
      return <Path d="M12 5v14M5 12h14" />;
    case "send":
      return <Path d="M21.5 2.5 11 13M21.5 2.5 15 21.5l-4-8.5-8.5-4Z" />;
    case "back":
      return <Path d="m15 18-6-6 6-6" />;
    case "clock":
      return (
        <>
          <Circle cx={12} cy={12} r={9} />
          <Path d="M12 7v5l3 2" />
        </>
      );
    case "users":
      return (
        <>
          <Circle cx={9} cy={8} r={3.5} />
          <Path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 14.2A6.5 6.5 0 0 1 21.5 20" />
        </>
      );
    case "chat":
      return <Path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />;
    case "nodes":
      return (
        <>
          <Rect x={5} y={6} width={14} height={14} rx={3} />
          <Path d="M9 2v4M15 2v4M9 11h6M9 15h4" />
        </>
      );
    case "map":
      return <Path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3ZM9 3v15M15 6v15" />;
    case "connect":
      return (
        <>
          <Path d="M4.9 16.1C1 12.2 1 5.8 4.9 1.9M7.8 4.7a6.1 6.1 0 0 0-.8 7.5M16.2 4.8c2 2 2.3 5.1.8 7.5M19.1 1.9a10 10 0 0 1 0 14.1M9.5 18h5M8 22l4-11 4 11" />
          <Circle cx={12} cy={9} r={2} />
        </>
      );
    case "settings":
      return (
        <>
          <Path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2Z" />
          <Circle cx={12} cy={12} r={3} />
        </>
      );
    case "list":
      return (
        <>
          <Circle cx={5} cy={6} r={1.6} />
          <Circle cx={5} cy={12} r={1.6} />
          <Circle cx={5} cy={18} r={1.6} />
          <Path d="M10 6h10M10 12h10M10 18h10" />
        </>
      );
    case "bell":
      return <Path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" />;
    case "crosshair":
      return (
        <>
          <Circle cx={12} cy={12} r={7} />
          <Circle cx={12} cy={12} r={2.5} />
          <Path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
        </>
      );
    case "warning":
      return <Path d="m21.7 18-8-14a2 2 0 0 0-3.4 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3ZM12 9v4M12 17h.01" />;
    case "close":
      return <Path d="M18 6 6 18M6 6l12 12" />;
    case "pin":
      return (
        <>
          <Path d="M20 10c0 5-8 12-8 12s-8-7-8-12a8 8 0 0 1 16 0Z" />
          <Circle cx={12} cy={10} r={3} />
        </>
      );
  }
}

export function Icon({ name, size = 23, color = colors.info }: { name: IconName; size?: number; color?: string }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Shapes name={name} />
    </Svg>
  );
}

/** Track.Me's mark: two peaks, in a round white badge. */
export function Logo({ size = 56 }: { size?: number }) {
  return (
    <Svg width={size * 0.6} height={size * 0.6} viewBox="0 0 40 40" fill="none" stroke={colors.ok} strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M4 31 15 12l7 11 5-7 9 15" />
    </Svg>
  );
}
