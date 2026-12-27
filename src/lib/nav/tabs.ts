// The navigation bar's tabs, left to right, and when the bar shows. Pure, so Node's test runner can load it.
export const TABS = [
  { path: "/messages", label: "Messages", icon: "chat" },
  { path: "/nodes", label: "Nodes", icon: "nodes" },
  { path: "/", label: "Map", icon: "map" },
  { path: "/pairing", label: "Connect", icon: "connect" },
  { path: "/settings", label: "Settings", icon: "settings" },
] as const;

export type TabPath = (typeof TABS)[number]["path"];

/** An open chat (/messages/…) counts as Messages, and a page inside Settings as Settings. */
export function activeTab(pathname: string): TabPath {
  if (pathname.startsWith("/messages/")) return "/messages";
  if (pathname.startsWith("/settings/")) return "/settings";
  return TABS.find((t) => t.path === pathname)?.path ?? "/";
}

/** Hidden while typing, so it never floats above the keyboard, and in an open chat, whose text box
 * sits at the bottom instead. */
export function barVisible(pathname: string, keyboard: boolean): boolean {
  return !keyboard && !pathname.startsWith("/messages/");
}

/** What the line above the icons does (user, 2026-12-27). The Map circle has no line, so it fades
 * out where it is when the map opens, and fades in at the new tab when leaving the map. */
export function lineMove(from: TabPath, to: TabPath): "none" | "slide" | "fade-in" | "fade-out" {
  if (from === to) return "none";
  if (to === "/") return "fade-out";
  return from === "/" ? "fade-in" : "slide";
}

/** How the pages change, by route name (user, 2026-12-27). To or from the Map ("index") both pages
 * stay in place and fade, so the map turns into its blurred picture and back. Any other change
 * slides by the tabs' places in the bar. */
export function pageMove(from: string, to: string): "fade" | "slide" {
  return from === "index" || to === "index" ? "fade" : "slide";
}

/** A page's opacity and sideways place when it is left of the open page, open, and right of it.
 * Always both, so nothing is left over from the change before. */
export function pageRanges(move: "fade" | "slide", width: number): { opacity: number[]; x: number[] } {
  return move === "fade" ? { opacity: [0, 1, 0], x: [0, 0, 0] } : { opacity: [1, 1, 1], x: [-width, 0, width] };
}
