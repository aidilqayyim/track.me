// Colours for style props (icons, map paint). Keep in step with tailwind.config.js.
export const colors = {
  page: "#ffffff",
  // White things floating over the map or a dimmed page: buttons, boxes, QR codes.
  card: "#ffffff",
  // Cards on a page without the map picture behind them (usePanel); over it they are glass (Glass.tsx).
  panel: "#f0f3f7",
  // What's inset in a card.
  cardAlt: "#e1e7ee",
  line: "#d3dbe4",
  ink: "#18222e",
  muted: "#4f5d6c",
  faint: "#586675",
  info: "#3b82f6",
  // Blue text, and blue behind small white text: a little deeper, so it stays readable outdoors.
  infoText: "#2563eb",
  infoSoft: "#dbe8fe",
  ok: "#14713a",
  okSoft: "#dcf3e3",
  danger: "#b91c1c",
  dangerSoft: "#fbe2df",
  warn: "#8a5a06",
  warnSoft: "#faefd2",
  // Orange warnings written straight on a glass card (Note).
  warnText: "#a84a00",
} as const;
