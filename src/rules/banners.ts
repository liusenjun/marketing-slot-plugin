import { referenceHero } from "../core/hero-reference";
import type { AssetNode } from "../core/asset-schema";
import type { SlotRule, ThemeContext, VirtualNode } from "../core/types";
import { packagedLayout } from "../core/packaged-assets";
import { fitGroup, background, decorations } from "./composition";

export const BANNER_LAYOUTS = [
  { id: "home-super-710x180", name: "主端首页-超级banner_710×180", width: 710, height: 180, color: "#FF6435" },
  { id: "delivery-bottom-710x160", name: "快送-送货-底部banner-1_710×160", width: 710, height: 160, color: "#FF6435" },
  { id: "qingju-cross-710x170", name: "青桔cross banner_710×170", width: 710, height: 170, color: "#FF6435" },
  { id: "trip-xp-710x150", name: "行中XP-超级banner_710×150", width: 710, height: 150, color: "#FF6435" },
  // Fixed copy owns its black body / orange discount spans; never bind artTitle.
  { id: "address-710x110", name: "地址栏banner_710×110", width: 710, height: 110, color: null },
  { id: "hitch-banner-690x180", name: "顺风车_690×180", width: 690, height: 180, color: "#FF6435" },
  { id: "qingju-cross-710x140", name: "青桔-cross_710×140", width: 710, height: 140, color: "#FF6435" },
  { id: "trip-super-1065x225", name: "超级banner——行中_1065×225", width: 1065, height: 225, color: null },
] as const;

function titleRegion(layout: AssetNode): AssetNode {
  const matches: AssetNode[] = [];
  function walk(n: AssetNode) {
    if (n.name === "@title") matches.push(n);
    else n.children?.forEach(walk);
  }
  walk(layout);
  if (matches.length !== 1) throw Error("内置横条必须有唯一标题区");
  return matches[0];
}

function artTitle(ctx: ThemeContext, width: number, height: number, color: string, contrast = false): VirtualNode {
  const zone = { x: 0, y: 0, w: width, h: height };
  return { ...fitGroup(ctx, "@title", zone, zone, { contentBounds: true, zoneViewport: true }), titleColor: color, titleContrast: contrast };
}

export const bannerRules: SlotRule[] = BANNER_LAYOUTS.map(layout => ({
  ...layout, group: "banners", backgroundRole: "theme-palette",
  build(ctx: ThemeContext): VirtualNode {
    const bindings = layout.color ? (() => {
      const title = titleRegion(packagedLayout(layout.id));
      return [{ targetName: "@title", content: artTitle(ctx, title.width, title.height, layout.color, true) }];
    })() : undefined;
    return { type: "LAYOUT_ASSET", name: layout.name, width: layout.width, height: layout.height,
      layoutAssetKey: layout.id, backgroundRole: "theme-palette", mirrorHero: true, assetBindings: bindings };
  },
}));

export const topBannerRule: SlotRule = {
  id: "top-banner-1125x840", name: "顶部banner_1125×840", width: 1125, height: 840,
  build(ctx: ThemeContext): VirtualNode {
    const area = { x: 0, y: 0, w: 1125, h: 840 };
    // Reference artwork's visible footprint; exclude the oversized empty Hero
    // wrapper. The complete new source composition stays unmirrored.
    const hero = referenceHero(ctx, "top-banner-1125x840", area);
    const titleZone = { x: 0, y: 0, w: 596.46, h: 189.85 };
    const title = fitGroup(ctx, "@title", titleZone, titleZone,
      { contentBounds: true, zoneViewport: true });
    // The reference is a horizontal shear, not a CSS 180-degree flip or a
    // freehand rearrangement of individual source lettering.
    title.transform = [[.9975574, 0, 34], [-.06985185, 1, 338.66]];
    const decor = decorations(ctx, area, hero.contentTransform!.scale);
    // Respect source Hero/Decor overlap while placing the title above them.
    const ordered = ctx.groupOrder.flatMap(key => key === "@hero" ? [hero]
      : decor.filter(node => node.groupKey === key));
    if (!ordered.includes(hero)) ordered.push(hero);
    for (const d of decor) if (!ordered.includes(d)) ordered.push(d);
    return { type: "FRAME", name: "顶部banner_1125×840", width: area.w, height: area.h,
      cornerRadius: 1.5, clipsContent: true, children: [background(ctx, area), ...ordered, title] };
  },
};
