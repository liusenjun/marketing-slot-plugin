import fixedRegions from "../../rules/tall-fixed-modules.json";
import type { AssetNode } from "../core/asset-schema";
import observed from "../../rules/tall-layout-spec.json";
import titleMappings from "../../rules/tall-title-transforms.json";
import { compositionBox, referenceComposition } from "../core/reference-composition";
import type { Box, SlotRule, ThemeContext, VirtualNode } from "../core/types";
import { sourceVehicles, VEHICLE_KEY, VEHICLE_ONLY_SLOTS } from "../core/hero-vehicles";
import { transformedBox } from "../core/decoration-layout";
import { fixedImageRef } from "../core/asset-loader";
import vehicleFallback from "../../assets/fixed/vehicle-fallback.json";
import { registeredRules } from "./index";
import { background, bottomTransition, decorations, fitGroup, white } from "./composition";
import { COUPON_POPUP_IDS, fallbackPopupTheme, popupGradientStops } from "../core/popup-theme";

interface TallSpec {
  width: number; height: number; mode: string; hero?: Box; mirror?: boolean; scale?: number; cornerRadius?: number;
  title?: Box; logo?: Box; subtitle?: Box; cta?: Box;
  "visual-area"?: Box; "slot-coupon-stack"?: Box; "slot-bottom-ui"?: Box;
}
export const tallLayoutSpec: Record<string, TallSpec> = observed;
// Vehicle-only target geometry comes from the reviewed template. The vehicle
// image changed from the old four-wheel variant to the source's two+four-wheel
// composition: keep the reference width scale and bottom anchor, never stretch.
const vehicleLayouts: Record<string, { x: number; bottom: number; width: number; mirror: boolean }> = {
  "address-710x110": { x: 0, bottom: 175.52, width: 144.23, mirror: true },
  // Two nested horizontal flips cancel in the XP reference.
  "hitch-xp-710x150": { x: 32, bottom: 202.6, width: 232.6, mirror: false },
  "pulldown-small-347x200": { x: -7.95, bottom: 92.77, width: 149.14, mirror: false },
};
function vehicles(ctx: ThemeContext, id: string): VirtualNode {
  const s = tallLayoutSpec[id], b = s.hero!, target = vehicleLayouts[id];
  const resolution = sourceVehicles(ctx);
  let content: VirtualNode;
  if (resolution.kind === "fallback") {
    const height = target.width * vehicleFallback.height / vehicleFallback.width;
    content = { type: "RECTANGLE", name: "默认车辆组合", x: target.x, y: target.bottom - height,
      width: target.width, height,
      fills: [{ kind: "image", image: { ...fixedImageRef("vehicle-fallback", vehicleFallback.width, vehicleFallback.height), required: true }, scaleMode: "FIT" }] };
  } else {
    const { node, transform: t } = resolution, bounds = transformedBox(node, t);
    const k = target.width / 903.73; // source vehicle image width in the learned input
    content = { type: "CLONE_GROUP", name: "车辆组合", groupKey: VEHICLE_KEY,
      contentTransform: { scale: k, x: 0, y: 0, wrap: false },
      transform: [[t[0][0], t[0][1], target.x + (t[0][2] - bounds.x) * k],
        [t[1][0], t[1][1], target.bottom - bounds.h * k + (t[1][2] - bounds.y) * k]] };
  }
  return { type: "FRAME", name: "@hero", groupKey: "@hero", x: b.x, y: b.y,
    width: b.w, height: b.h, clipsContent: true, fills: [],
    layoutWarnings: resolution.kind === "fallback" ? [resolution.reason] : [],
    ...(target.mirror ? { transform: [[-1, 0, b.x + b.w], [0, 1, b.y]] as [[number, number, number], [number, number, number]] } : {}),
    children: [content] };
}

// Reference source visible origin (105,737), height 1319.67. Each target has a
// fixed uniform scale and affine translation; new artwork is never box-fitted.
export function tallHero(ctx: ThemeContext, id: string): VirtualNode {
  const s = tallLayoutSpec[id], b = s.hero;
  if (!b) throw Error(`资源位 ${id} 没有主体`);
  if (VEHICLE_ONLY_SLOTS.includes(id)) return vehicles(ctx, id);
  // Former four-wheel-only layouts now use the intact input composition too.
  const scale = s.scale ?? b.h / 1319.67;
  return referenceComposition(ctx, "@hero", { scale, sourceAnchor: { x: 105, y: 737 },
    targetAnchor: { x: b.x + (s.mirror ? b.w : 0), y: b.y }, mirror: s.mirror });
}
export function tallTitle(ctx: ThemeContext, id: string): VirtualNode {
  const learned = titleMappings.slots[id as keyof typeof titleMappings.slots];
  if (!learned) throw Error(`资源位 ${id} 使用固定文案，没有主题标题变换`);
  return referenceComposition(ctx, "@title", { scale: learned.scale,
    sourceAnchor: titleMappings.source.anchor, targetAnchor: learned.targetAnchor });
}
function bottomUI(ctx: ThemeContext, s: TallSpec): VirtualNode {
  const b = s["slot-bottom-ui"]!, small = s.width === 640;
  const key = ctx.groupNodes["@slot-bottom-ui"] ? "@slot-bottom-ui" : "@promo";
  const kids = ctx.groupNodes[key]?.children || [];
  return { type: "CLONE_GROUP", name: key, groupKey: key, fixedContainer: true,
    x: b.x, y: b.y, width: b.w, height: b.h, childTransforms: kids.map(n => {
      const match = { id: n.id };
      const gradient = n.fills?.find(p => p.type === "GRADIENT_LINEAR");
      if (gradient) return { match, x: 0, y: 0, w: b.w, h: b.h,
        ...(gradient.gradientStops?.length === 2 ? { gradientStops: gradient.gradientStops.map((stop, i) => ({ ...stop, position: i ? .98 : 0 })) } : {}) };
      const hand = n.name.includes("手"), card = /navigation|底导|编组 3/.test(n.name);
      const scale = small ? (hand ? 65.45 / 154.86 : 448 / 1060) : 1;
      return { match, scale, x: hand ? (small ? 353.79 : 700.98) : card ? (small ? 96 : 91.04) : n.x * scale,
        y: hand ? (small ? 135.89 : 239) : card ? (small ? 78.82 : 104) : n.y * scale };
    }) };
}
function standalone(ctx: ThemeContext, id: string, name: string): VirtualNode {
  const s = tallLayoutSpec[id], splash = id.startsWith("splash"), share = id.startsWith("wechat"), h5 = id.startsWith("h5");
  const area = { x: 0, y: 0, w: s.width, h: splash ? s.width === 640 ? 763 : 1825 : s.height };
  const hero = tallHero(ctx, id);
  const bg: VirtualNode = share || h5 ? { type: "FRAME", name: "@bg", width: area.w, height: area.h, fills: [], children: [
    { type: "RECTANGLE", name: "主题渐变", width: area.w, height: area.h,
      fills: [{ kind: "linear", angle: 180, stops: popupGradientStops(ctx.popupTheme || fallbackPopupTheme()) }] },
  ] } : background(ctx, area);
  const children: VirtualNode[] = [bg, ...decorations(ctx, area, s.scale!), hero, tallTitle(ctx, id)];
  if (s.logo) children.push(fitGroup(ctx, "@logo", s.logo, s.logo, { zoneViewport: true }));
  if (h5) children.push(bottomTransition(ctx, area, 78));
  if (share) children.push({ type: "FIXED_MODULE", name: "@cta", fixedModuleKey: "wechat-claim-order",
    x: s.cta!.x, y: s.cta!.y, width: s.cta!.w, height: s.cta!.h });
  if (splash) {
    children.push(bottomUI(ctx, s));
    const key = ctx.groupNodes["@slot-bottom-safe-area"] ? "@slot-bottom-safe-area" : "@资源位固有-底部留白";
    children.push(ctx.groupNodes[key] ? { type: "CLONE_GROUP", name: key, groupKey: key,
      x: 0, y: area.h, width: s.width, height: s.height - area.h, clipsContent: true,
      contentTransform: { scale: s.width / 1242, x: 0, y: 0 } }
      : { type: "RECTANGLE", name: key, x: 0, y: area.h, width: s.width, height: s.height - area.h, fills: [{ kind: "solid", color: white }] });
  }
  return { type: "FRAME", name, width: s.width, height: s.height, clipsContent: true, fills: [], children };
}
function native(ctx: ThemeContext, base: SlotRule): VirtualNode {
  const s = tallLayoutSpec[base.id];
  const v: VirtualNode = { type: "LAYOUT_ASSET", name: base.name, width: s.width, height: s.height,
    cornerRadius: s.cornerRadius,
    layoutAssetKey: base.id, backgroundRole: base.backgroundRole, assetBindings: [], assetPlacements: [],
    assetReplacements: (fixedRegions as unknown as Record<string, { targetName: string; asset: AssetNode }[]>)[base.id] };
  if (s.mode === "no-hero") return v;
  const hero = tallHero(ctx, base.id);
  v.layoutWarnings = hero.layoutWarnings;
  if (base.popupTheme) {
    const b = s["visual-area"]!;
    v.popupTheme = true;
    v.omitAssetChildren = ["@subtitle", "全城汽车送｜慢必赔"];
    // The intact visual region retains the native lower/upper masks.
    v.assetPlacements!.push({ targetName: "@visual-area", box: b, resizeSurface: true },
      ...["@资源位固有-下层蒙版", "@资源位固有-上层蒙版"].map(targetName => ({ targetName, box: b, resizeSurface: true })),
      { targetName: "@slot-coupon-stack", box: s["slot-coupon-stack"]! });
    hero.x! -= b.x; hero.y! -= b.y;
    const art = tallTitle(ctx, base.id);
    art.x! -= b.x; art.y! -= b.y;
    const decor = decorations(ctx, { x: 0, y: 0, w: b.w, h: b.h }, s.scale || .24);
    const heroRank = ctx.groupOrder.indexOf("@hero");
    const below = decor.filter(n => ctx.groupOrder.indexOf(n.groupKey!) < heroRank);
    const above = decor.filter(n => !below.includes(n));
    v.assetBindings!.push({ targetName: "@visual-area", replaceChildren: ["@decor", "@title", "@hero"],
      content: { type: "FRAME", name: "主题视觉", width: b.w, height: b.h, clipsContent: false, fills: [],
        children: [...below, art, hero, ...above] } },
      { targetName: "@logo", content: fitGroup(ctx, "@logo", { ...s.logo!, x: 0, y: 0 }, { ...s.logo!, x: 0, y: 0 }, { zoneViewport: true }),
        rootTransform: [[1, 0, s.logo!.x], [0, 1, s.logo!.y]] });
  } else {
    v.assetBindings!.push({ targetName: "@hero", content: hero,
      rootTransform: hero.transform || [[1, 0, hero.x!], [0, 1, hero.y!]] });
    const artBanner = base.group === "banners" && !["address-710x110", "trip-super-1065x225"].includes(base.id);
    if (artBanner && s.title) {
      const art = tallTitle(ctx, base.id);
      v.assetBindings!.push({ targetName: "@title",
        content: { ...art, titleColor: "#FF6435", titleContrast: true },
        rootTransform: [[1, 0, art.x!], [0, 1, art.y!]] });
    }
    // Fixed service copy stays editable and follows the existing module contract.
    if (base.id.startsWith("home-pulldown") || base.id === "delivery-pulldown-346x416") {
      for (const role of ["title", "subtitle"] as const) v.assetPlacements!.push({ targetName: `@${role}`, box: s[role]! });
    }
    if (base.id === "hitch-home-350x415") v.assetPlacements!.push({ targetName: "@copy", box: { x: 30, y: 27, w: 373, h: 64 } });
    if (base.id === "address-710x110" || base.id === "trip-super-1065x225") v.assetPlacements!.push({ targetName: "@title", box: s.title!, keepOrientation: base.id === "trip-super-1065x225" });
  }
  if (s.cta) v.assetPlacements!.push({ targetName: "@cta", box: s.cta });
  return v;
}
function reviewLayout(ctx: ThemeContext, id: string): { warnings: string[]; notes: string[] } {
  const s = tallLayoutSpec[id], warnings: string[] = [], notes: string[] = [];
  const titleRule = titleMappings.slots[id as keyof typeof titleMappings.slots];
  const titleBox = titleRule ? compositionBox(tallTitle(ctx, id)) : undefined;
  const heroBox = s.hero && !VEHICLE_ONLY_SLOTS.includes(id) ? compositionBox(tallHero(ctx, id)) : undefined;
  const referenceTitle = titleRule ? { ...titleRule.targetAnchor,
    w: titleMappings.source.contentSize.w * titleRule.scale,
    h: titleMappings.source.contentSize.h * titleRule.scale } : undefined;
  // Compare with the same uniform transform used by generation, not the
  // slightly non-uniform measured template container.
  const heroScale = s.hero ? s.scale ?? s.hero.h / 1319.67 : 0;
  const referenceHero = s.hero ? { x: s.hero.x + (s.mirror ? s.hero.w - 1113.27 * heroScale : 0),
    y: s.hero.y, w: 1113.27 * heroScale, h: 1319.67 * heroScale } : undefined;
  const overflow = (b: Box) => [Math.max(0,-b.x), Math.max(0,-b.y),
    Math.max(0,b.x+b.w-s.width), Math.max(0,b.y+b.h-s.height)];
  for (const [label, actual, reference] of [["标题",titleBox,referenceTitle], ["主体",heroBox,referenceHero]] as const) {
    if (actual && reference && overflow(actual).some((value,i) => value > overflow(reference)[i]+2))
      warnings.push(`${label}图层边界超出画板超过模板参考；请检查边缘裁切（可能含透明留白）`);
  }
  const overlap = (a: Box,b: Box) => {
    const w=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x), h=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y);
    return w>2 && h>2 ? w*h : 0;
  };
  if (titleBox && referenceTitle) {
    for (const [label, actual, reference] of [["主体",heroBox,referenceHero], ["按钮",s.cta,s.cta]] as const) {
      if (actual && reference && overlap(titleBox,actual)>overlap(referenceTitle,reference)+64)
        notes.push(`标题与${label}的矩形外框重叠超过参考，可能包含透明留白或正常叠放，未判定实际遮挡`);
    }
  }
  return { warnings, notes };
}

export const tallRules: SlotRule[] = registeredRules.map(base => {
  // Coupon frames fit the actual input composition in either subject mode.
  if (COUPON_POPUP_IDS.includes(base.id)) return base;
  const s = tallLayoutSpec[base.id];
  if (!s) throw Error(`纵长型未覆盖资源位 ${base.id}`);
  const name = base.id.startsWith("h5") ? "H5头图-左右结构_750×477" : base.name;
  return { ...base, name, width: s.width, height: s.height,
    build(ctx: ThemeContext) {
      const output = ["splash", "h5", "wechat", "top-banner"].some(prefix => base.id.startsWith(prefix))
        ? standalone(ctx, base.id, name) : native(ctx, base);
      const review = reviewLayout(ctx, base.id);
      output.layoutWarnings = [...(output.layoutWarnings || []), ...review.warnings];
      output.layoutNotes = review.notes;
      return output;
    } };
});
