import type { MGNode, Transform } from "../types/mg";
import type { Box, DecorationReflowSpec } from "./types";

export const IDENTITY: Transform = [[1, 0, 0], [0, 1, 0]];

export function multiply(a: Transform, b: Transform): Transform {
  return [
    [a[0][0] * b[0][0] + a[0][1] * b[1][0], a[0][0] * b[0][1] + a[0][1] * b[1][1], a[0][0] * b[0][2] + a[0][1] * b[1][2] + a[0][2]],
    [a[1][0] * b[0][0] + a[1][1] * b[1][0], a[1][0] * b[0][1] + a[1][1] * b[1][1], a[1][0] * b[0][2] + a[1][1] * b[1][2] + a[1][2]],
  ];
}

export function nodeTransform(node: MGNode): Transform {
  if (node.relativeTransform) return node.relativeTransform.map((row) => [...row]) as Transform;
  // MasterGo supplies relativeTransform; the fallback also supports simple
  // offline fixtures. No rotations are inferred from names or imagery.
  const angle = (node.rotation || 0) * Math.PI / 180;
  return [[Math.cos(angle), -Math.sin(angle), node.x], [Math.sin(angle), Math.cos(angle), node.y]];
}

export function transformedBox(node: Pick<MGNode, "width" | "height">, t: Transform): Box {
  const points = [[0, 0], [node.width, 0], [0, node.height], [node.width, node.height]]
    .map(([x, y]) => [t[0][0] * x + t[0][1] * y + t[0][2], t[1][0] * x + t[1][1] * y + t[1][2]]);
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

// Direct declared children define a composition's geometric extent. Nested
// content remains intact; effects and transparent pixels do not redefine it.
export function compositionBounds(source: MGNode, transform: Transform = IDENTITY): Box {
  const boxes = (source.children || []).filter(child => child.isVisible !== false)
    .map(child => transformedBox(child, multiply(transform, nodeTransform(child))))
    .filter(box => [box.x, box.y, box.w, box.h].every(Number.isFinite) && box.w > 0 && box.h > 0);
  if (!boxes.length) return transformedBox(source, transform);
  const x = Math.min(...boxes.map(b => b.x)), y = Math.min(...boxes.map(b => b.y));
  return { x, y, w: Math.max(...boxes.map(b => b.x + b.w)) - x,
    h: Math.max(...boxes.map(b => b.y + b.h)) - y };
}

// Only plain, unrounded rectangles/empty frames may adapt non-uniformly.
// A vector heart with a gradient, a bitmap, or any grouped content cannot.
export function isSimpleColorLayer(node: MGNode): boolean {
  const fills = (node.fills || []).filter((p) => p.visible !== false && (p as any).isVisible !== false);
  return (node.type === "RECTANGLE" || node.type === "FRAME") &&
    !(node.children || []).length && !node.isMask &&
    !(node.strokes || []).length && !(node.cornerRadius || 0) &&
    fills.length > 0 && fills.every((p) => p.type === "SOLID" || p.type.startsWith("GRADIENT_"));
}

export type AxisAnchor = "start" | "end" | "span" | "free" | "outside";

function spans(start: number, size: number, areaStart: number, areaSize: number, threshold: number): boolean {
  return size >= areaSize * 0.9 && start <= areaStart + threshold * areaSize &&
    start + size >= areaStart + (1 - threshold) * areaSize;
}

// Resolve each axis independently. Signed edge distances preserve intentional
// overflow; free placement uses remaining space after the element is scaled.
export function placeAxis(start: number, size: number, sourceStart: number, sourceSize: number,
  targetStart: number, targetSize: number, scale: number, threshold: number): { position: number; anchor: AxisAnchor } {
  const lead = start - sourceStart;
  const trail = sourceStart + sourceSize - start - size;
  const newSize = size * scale;
  if (start + size < sourceStart || start > sourceStart + sourceSize) {
    return { position: targetStart + lead * targetSize / sourceSize, anchor: "outside" };
  }
  const nearStart = lead <= threshold * sourceSize;
  const nearEnd = trail <= threshold * sourceSize;
  if (nearStart && nearEnd) {
    return { position: targetStart + (lead + size / 2) / sourceSize * targetSize - newSize / 2, anchor: "span" };
  }
  if (nearStart) return { position: targetStart + lead * scale, anchor: "start" };
  if (nearEnd) return { position: targetStart + targetSize - newSize - trail * scale, anchor: "end" };
  if (Math.abs(sourceSize - size) < 1e-6) {
    return { position: targetStart + (lead + size / 2) / sourceSize * targetSize - newSize / 2, anchor: "span" };
  }
  return { position: targetStart + lead / (sourceSize - size) * (targetSize - newSize), anchor: "free" };
}

export interface DecorationPlan {
  category: "color-field" | "color-band" | "full-width-content" | "spanning-composite" | "local";
  sourceBox: Box;
  targetBox: Box;
  anchorX: AxisAnchor;
  anchorY: AxisAnchor;
  scale: number;
  // Only eligible color rectangles receive width/height overrides.
  resize?: { width: number; height: number };
  transform: Transform;
  gradientProfile?: DecorationReflowSpec["topGradientProfile"];
}

export function planDecoration(node: MGNode, spec: DecorationReflowSpec): DecorationPlan {
  const a = spec.sourceArea;
  const b = spec.targetArea;
  if (![a.w, a.h, b.w, b.h, spec.contentScale].every((v) => Number.isFinite(v) && v > 0)) {
    throw new Error("装饰参考区域或倍率非法");
  }
  const t = multiply(spec.groupTransform, nodeTransform(node));
  const box = transformedBox(node, t);
  if (![box.x, box.y, box.w, box.h].every(Number.isFinite)) throw new Error(`装饰「${node.name}」几何非法`);
  const wide = spans(box.x, box.w, a.x, a.w, spec.edgeThreshold);
  const tall = spans(box.y, box.h, a.y, a.h, spec.edgeThreshold);
  const axisAligned = Math.abs(t[0][1]) < 1e-6 && Math.abs(t[1][0]) < 1e-6;

  if (isSimpleColorLayer(node) && axisAligned && wide) {
    const visibleFills = node.fills.filter(p => p.visible !== false && (p as any).isVisible !== false);
    const stops = visibleFills[0]?.gradientStops;
    // Resource-specific atmospheric gradient: wide, top-attached, sizeable,
    // plain rectangle, single three-stop linear fill fading to transparency.
    // Grouped/vector/local gradients and other stop counts keep generic rules.
    const gradientProfile = spec.topGradientProfile && t[0][0] > 0 && t[1][1] > 0 && visibleFills.length === 1 &&
      visibleFills[0].type === "GRADIENT_LINEAR" && stops?.length === 3 &&
      stops[0].color.a > 0 && stops[2].color.a <= 1e-6 &&
      box.h >= a.h * .2 && Math.abs(box.y - a.y) <= a.h * spec.edgeThreshold
      ? spec.topGradientProfile : undefined;
    const sx = b.w / a.w * (gradientProfile?.targetWidthScale ?? 1);
    const sy = gradientProfile
      ? b.h * gradientProfile.targetCoverage * Math.min(1, box.h / a.h / gradientProfile.sourceCoverage) / box.h
      : b.h / a.h;
    const resize = { width: node.width * sx, height: node.height * sy };
    return {
      category: tall ? "color-field" : "color-band", sourceBox: box,
      targetBox: { x: b.x + (box.x - a.x) * sx, y: b.y + (box.y - a.y) * sy, w: box.w * sx, h: box.h * sy },
      anchorX: "span", anchorY: tall ? "span" : "free", scale: 1, resize,
      ...(gradientProfile ? { gradientProfile } : {}),
      transform: [[t[0][0], t[0][1], b.x + (t[0][2] - a.x) * sx], [t[1][0], t[1][1], b.y + (t[1][2] - a.y) * sy]],
    };
  }

  // Width matching is independent of height and content type. An intact group
  // may also be full-width. Require BOTH edges to be near the reference edges,
  // so a very large composition overflowing both sides still uses uniform fit.
  const fullWidth = wide && Math.abs(box.x - a.x) <= a.w * spec.edgeThreshold &&
    Math.abs(a.x + a.w - box.x - box.w) <= a.w * spec.edgeThreshold;
  const spanning = wide || tall || box.w > a.w || box.h > a.h;
  const scale = fullWidth ? b.w / a.w : spanning ? Math.min(b.w / a.w, b.h / a.h) : spec.contentScale;
  const x = placeAxis(box.x, box.w, a.x, a.w, b.x, b.w, scale, spec.edgeThreshold);
  const y = placeAxis(box.y, box.h, a.y, a.h, b.y, b.h, scale, spec.edgeThreshold);
  const targetBox = { x: x.position, y: y.position, w: box.w * scale, h: box.h * scale };
  return {
    category: fullWidth ? "full-width-content" : spanning ? "spanning-composite" : "local",
    sourceBox: box, targetBox, anchorX: x.anchor, anchorY: y.anchor, scale,
    // Move the original transformed origin relative to the rotated bounding
    // box; writing the bounding-box origin directly would move rotated nodes.
    transform: [[t[0][0], t[0][1], targetBox.x + (t[0][2] - box.x) * scale],
      [t[1][0], t[1][1], targetBox.y + (t[1][2] - box.y) * scale]],
  };
}
