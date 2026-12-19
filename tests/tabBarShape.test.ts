import { test } from "node:test";
import assert from "node:assert/strict";
import { CIRCLE, barPath, notch } from "../src/components/tabBarShape.ts";

const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≈ ${b}`);

test("notch is centred, dips one gap below the circle, and meets the top edge at the fillets", () => {
  const n = notch(328);
  close(n.cx, 164);
  // Lowest point of the dip: circle centre + circle radius + gap.
  close(n.bottom, CIRCLE.cy + CIRCLE.r + CIRCLE.gap);
  // The fillets touch the top edge symmetrically, wider than the dip itself.
  close(n.cx - n.leftX, n.rightX - n.cx);
  assert.ok(n.cx - n.leftX > CIRCLE.r + CIRCLE.gap);
  // Each fillet meets the dip circle exactly on it (tangent point lies on the dip circle).
  const r = CIRCLE.r + CIRCLE.gap;
  close(Math.hypot(n.joinLeft.x - n.cx, n.joinLeft.y - CIRCLE.cy), r);
  close(Math.hypot(n.joinRight.x - n.cx, n.joinRight.y - CIRCLE.cy), r);
});

test("barPath is one closed shape: rounded corners, then the dip in the top edge", () => {
  const d = barPath(328, 70);
  assert.match(d, /^M /);
  assert.match(d, /Z$/);
  // Corner arcs (4), fillet arcs (2) and the dip arc (1).
  assert.equal((d.match(/ A /g) ?? []).length, 7);
});
