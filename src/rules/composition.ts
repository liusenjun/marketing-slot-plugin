import type { Box, ThemeContext, VirtualNode, VFill } from "../core/types";
import { compositionBounds, isSimpleColorLayer } from "../core/decoration-layout";

export const white = { r: 1, g: 1, b: 1, a: 1 };
export const round = (value: number) => Math.round(value * 100) / 100;

// Fit the complete group inside its resource-slot zone using a single scalar.
// Hero uses its content bounds; title/logo keep their declared outer margins.
export function fitGroup(ctx: ThemeContext, key: string, zone: Box, area: Box,
  options: { contentBounds?: boolean; bottom?: boolean; verticalCenter?: boolean; zoneViewport?: boolean } = {}): VirtualNode {
  const source = ctx.groupNodes[key];
  const bounds = source
    ? options.contentBounds ? compositionBounds(source) : { x: 0, y: 0, w: source.width, h: source.height }
    : { x: 0, y: 0, w: zone.w, h: zone.h };
  const scale = bounds.w > 0 && bounds.h > 0 ? Math.min(zone.w / bounds.w, zone.h / bounds.h) : 1;
  const viewport = options.zoneViewport ? zone : area;
  return {
    type: "CLONE_GROUP", name: key, groupKey: key,
    x: viewport.x, y: viewport.y, width: viewport.w, height: viewport.h, clipsContent: true,
    contentTransform: {
      name: key === "@hero" ? "主体组合" : key === "@title" ? "标题组合" : "品牌组合",
      scale,
      x: zone.x - viewport.x + (zone.w - bounds.w * scale) / 2 - bounds.x * scale,
      y: zone.y - viewport.y + (zone.h - bounds.h * scale) * (options.verticalCenter ? .5 : options.bottom ? 1 : 0) - bounds.y * scale,
    },
  };
}

export function background(ctx: ThemeContext, area: Box): VirtualNode {
  const source = ctx.groupNodes["@bg"];
  const base: VirtualNode = { type: "CLONE_GROUP", name: "@bg", groupKey: "@bg",
    x: area.x, y: area.y, width: area.w, height: area.h, clipsContent: true };
  if (!source) return base;
  const kids = source.children || [];
  if (isSimpleColorLayer(source)) return { ...base, fixedContainer: true };
  if (kids.length === 1 && isSimpleColorLayer(kids[0]) &&
      Math.abs(kids[0].x) < 1 && Math.abs(kids[0].y) < 1 &&
      Math.abs(kids[0].width - source.width) < 1 && Math.abs(kids[0].height - source.height) < 1 &&
      Math.abs(kids[0].rotation || 0) < 1e-6) {
    return { ...base, fixedContainer: true, childTransforms: [
      { match: { id: kids[0].id }, x: 0, y: 0, w: area.w, h: area.h },
    ] };
  }
  const w = source.width > 0 ? source.width : ctx.sourceArea.w;
  const h = source.height > 0 ? source.height : ctx.sourceArea.h;
  const scale = Math.max(area.w / w, area.h / h);
  return { ...base, contentTransform: { name: "背景组合", scale,
    x: (area.w - w * scale) / 2,
    y: ctx.backgroundAlignment === "center" ? (area.h - h * scale) / 2 : 0 } };
}

export function decorations(ctx: ThemeContext, area: Box, contentScale: number,
  topGradientProfile?: import("../core/types").DecorationReflowSpec["topGradientProfile"]): VirtualNode[] {
  return ctx.decorKeys.map(key => ({
    type: "CLONE_GROUP", name: ctx.groupNodes[key].name, groupKey: key,
    fixedContainer: true, x: area.x, y: area.y, width: area.w, height: area.h, clipsContent: true,
    decorationReflow: { sourceArea: ctx.sourceArea,
      targetArea: { x: 0, y: 0, w: area.w, h: area.h },
      groupTransform: ctx.groupTransforms[key], contentScale, edgeThreshold: .06, topGradientProfile },
  }));
}

// Service/navigation and hand graphics are deliberately excluded here. Only
// the source transition paint is reused for compact sharing/header slots.
export function bottomTransition(ctx: ThemeContext, area: Box, height: number): VirtualNode {
  const ui = ctx.groupNodes["@slot-bottom-ui"] || ctx.groupNodes["@promo"];
  const gradient = (ui?.children || []).flatMap(child => child.fills || [])
    .find(paint => paint.type === "GRADIENT_LINEAR" && paint.gradientStops?.length);
  const stops = gradient?.gradientStops;
  const color = stops?.[stops.length - 1].color;
  // No invented theme color when the input has no transition.
  const fills: VFill[] = stops && color ? [{ kind: "linear", angle: 180,
    stops: stops.map((stop, index) => ({
      position: stops.length === 3 ? [0, .5078, 1][index] : stop.position,
      color: { ...stop.color },
    })) }] : [];
  return { type: "RECTANGLE", name: "@slot-bottom-transition",
    x: area.x, y: area.y + area.h - height, width: area.w, height, fills };
}
