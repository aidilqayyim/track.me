// Shape of the tab bar: a rounded rectangle with a curved dip in its top edge, where the Map
// circle sits. Pure, so Node's test runner can load it. Screen coordinates: y grows downwards and
// the bar's top edge is y = 0.

/** The Map circle: radius, centre height (negative = above the bar's top edge), clearance around
 * it in the dip, and the radius of the rounded shoulders where the dip meets the top edge. */
export const CIRCLE = { r: 29, cy: -2, gap: 6, fillet: 10 };
export const BAR_RADIUS = 26;

type Point = { x: number; y: number };
export type Notch = { cx: number; leftX: number; rightX: number; joinLeft: Point; joinRight: Point; bottom: number };

export function notch(width: number): Notch {
  const cx = width / 2;
  const { cy, fillet: s } = CIRCLE;
  const r = CIRCLE.r + CIRCLE.gap;
  // Each shoulder is a small circle touching the top edge and the dip circle from outside.
  const d = Math.sqrt((r + s) ** 2 - (s - cy) ** 2);
  const join = (side: -1 | 1): Point => ({
    x: cx + (side * d * r) / (r + s),
    y: cy + ((s - cy) * r) / (r + s),
  });
  return { cx, leftX: cx - d, rightX: cx + d, joinLeft: join(-1), joinRight: join(1), bottom: cy + r };
}

const f = (n: number) => n.toFixed(2);

/** SVG path of the whole bar. */
export function barPath(width: number, height: number): string {
  const R = BAR_RADIUS;
  const s = CIRCLE.fillet;
  const r = CIRCLE.r + CIRCLE.gap;
  const n = notch(width);
  return [
    `M ${f(R)} 0`,
    `L ${f(n.leftX)} 0`,
    `A ${s} ${s} 0 0 1 ${f(n.joinLeft.x)} ${f(n.joinLeft.y)}`,
    `A ${r} ${r} 0 0 0 ${f(n.joinRight.x)} ${f(n.joinRight.y)}`,
    `A ${s} ${s} 0 0 1 ${f(n.rightX)} 0`,
    `L ${f(width - R)} 0`,
    `A ${R} ${R} 0 0 1 ${f(width)} ${f(R)}`,
    `L ${f(width)} ${f(height - R)}`,
    `A ${R} ${R} 0 0 1 ${f(width - R)} ${f(height)}`,
    `L ${f(R)} ${f(height)}`,
    `A ${R} ${R} 0 0 1 0 ${f(height - R)}`,
    `L 0 ${f(R)}`,
    `A ${R} ${R} 0 0 1 ${f(R)} 0`,
    "Z",
  ].join(" ");
}
