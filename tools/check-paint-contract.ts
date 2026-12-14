import type {} from "@mastergo/plugin-typings";
import { linearGradientPaint, resizeLinearGradientPaint } from "../src/core/gradient-paint";

// Compile the real adapter against the official SDK, not a handwritten mock.
const paint: GradientPaint = linearGradientPaint([
  { position: 0, color: { r: 1, g: .5, b: .5, a: 0 } },
  { position: 1, color: { r: 1, g: .5, b: .5, a: 1 } },
]);
void paint;
const resized: GradientPaint = resizeLinearGradientPaint(paint.gradientStops,
  [{ x: .6, y: 0 }, { x: .4, y: 1 }], { width: 1242, height: 1167 }, { width: 750, height: 587 });
void resized;

// Preserve the exact SDK boundary that r12 violated.
// @ts-expect-error MasterGo supports two gradient handles, never three.
const invalid: GradientPaint["gradientHandlePositions"] = [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
void invalid;
