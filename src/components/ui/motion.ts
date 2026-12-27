// How things move (user, 2026-12-27): every animation eases in and out.
import { Easing } from "react-native";

export const EASE = Easing.inOut(Easing.ease);

/** Pages sliding, and things fading in, out or changing colour with them. */
export const MOVE_MS = 250;
