import type { MGNode } from "../types/mg";
import type { Box } from "./types";
import { multiply, nodeTransform, transformedBox } from "./decoration-layout";
import { scanSource } from "./source-parser";

export interface SubjectRecommendation {
  recommendation: "wide" | "tall" | "full" | null;
  aspectRatio?: number;
  widthFraction?: number;
  heightFraction?: number;
  topFraction?: number;
}
const validBox = (b: Box) => [b.x, b.y, b.w, b.h].every(Number.isFinite) && b.w > 0 && b.h > 0;
function intersection(a: Box, b: Box): Box {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
  return { x, y, w: Math.min(a.x + a.w, b.x + b.w) - x, h: Math.min(a.y + a.h, b.y + b.h) - y };
}

// Read declared composition geometry only. The outer @hero is a viewport,
// not the subject: even when clipped, its empty padding cannot classify it.
// Keep each inner composition/crop intact; never expand into raw bitmap pixels.
export function recommendSubjectType(source: MGNode): SubjectRecommendation {
  const entries = scanSource(source).entries;
  const heroes = entries.filter(entry => entry.role === "@hero" && entry.visible);
  if (heroes.length !== 1 || !Number.isFinite(source.width) || source.width <= 0
    || !Number.isFinite(source.height) || source.height <= 0) return { recommendation: null };
  const { node, transform } = heroes[0];
  const children = (node.children || []).filter(child => child.isVisible !== false && child.opacity !== 0 && !child.isMask);
  const painted = (node.fills || []).some(fill => fill.visible !== false && fill.opacity !== 0);
  const viewport = transformedBox(node, transform);
  let boxes = children.map(child => transformedBox(child, multiply(transform, nodeTransform(child))));
  // Leaf artwork may itself be named @hero. An empty container has no subject.
  if (!node.children?.length && painted) boxes = [viewport];
  if (node.clipsContent) boxes = boxes.map(box => intersection(box, viewport));
  const valid = boxes.filter(validBox);
  if (!valid.length) return { recommendation: null };
  const x = Math.min(...valid.map(box => box.x)), y = Math.min(...valid.map(box => box.y));
  const width = Math.max(...valid.map(box => box.x + box.w)) - x;
  const height = Math.max(...valid.map(box => box.y + box.h)) - y;
  // Prefer the bottom safe area's top; never subtract the overlapping service UI.
  // Missing/ambiguous safe areas use the whole source frame, without guessing 383px.
  const safeAreas = entries.filter(entry => entry.visible && entry.role === "@slot-bottom-safe-area")
    .map(entry => transformedBox(entry.node, entry.transform))
    .filter(box => Number.isFinite(box.y) && box.y > 0 && box.y <= source.height);
  const designHeight = safeAreas.length === 1 ? safeAreas[0].y : source.height;
  const aspectRatio = width / height, widthFraction = width / source.width, heightFraction = height / designHeight;
  if (![aspectRatio, widthFraction, heightFraction].every(value => Number.isFinite(value) && value > 0)) return { recommendation: null };
  // Confirmed provisional bands from four reviewed samples. Position is recorded
  // for inspection, not used as an additional gate. Full is mapped to tall by UI.
  const epsilon = 1e-9;
  const recommendation = widthFraction >= .95 - epsilon && heightFraction >= .66 - epsilon ? "full"
    : aspectRatio >= 1.20 - epsilon ? "wide" : aspectRatio <= .90 + epsilon ? "tall" : "full";
  return { recommendation, aspectRatio, widthFraction, heightFraction, topFraction: y / designHeight };
}
