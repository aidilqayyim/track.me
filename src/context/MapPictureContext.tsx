// The picture of the map as it was left, shown blurred behind the other pages (user, 2026-12-27).
// null until there is a first one, or when the phone has cleared the app's cache: the pages are then
// plain white with grey cards.
import { createContext, useContext, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import type { ViewStyle } from "react-native";
import { CARD_GLASS } from "@/components/ui/Glass";
import { colors } from "@/components/ui/theme";

type MapPicture = {
  uri: string | null;
  setUri: Dispatch<SetStateAction<string | null>>;
  /** A picture has faded in, so the cards can be see-through. */
  shown: boolean;
  setShown(shown: boolean): void;
};

const MapPictureContext = createContext<MapPicture | null>(null);

export function MapPictureProvider({ children }: { children: ReactNode }) {
  const [uri, setUri] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const value = useMemo(() => ({ uri, setUri, shown: shown && uri !== null, setShown }), [uri, shown]);
  return <MapPictureContext.Provider value={value}>{children}</MapPictureContext.Provider>;
}

export function useMapPicture(): MapPicture {
  const value = useContext(MapPictureContext);
  if (!value) throw new Error("useMapPicture needs MapPictureProvider");
  return value;
}

/** A card's look on a page: glass over the map picture, grey on plain white. */
export function usePanel(): ViewStyle {
  return useMapPicture().shown ? CARD_GLASS : PLAIN;
}

const PLAIN: ViewStyle = { backgroundColor: colors.panel };
