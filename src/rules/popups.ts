import { referenceHero } from "../core/hero-reference";
import type { Box, SlotRule, ThemeContext, VirtualNode } from "../core/types";
import { decorations, fitGroup } from "./composition";

interface TitlePlacement { scale: number; x: number; y: number }

function popupTitle(ctx: ThemeContext, height: number, placement: TitlePlacement): VirtualNode {
  // The 794-wide title FRAME is a clipping window, not a content-centering
  // instruction. Learn the intact 1242x373 title's transform from matching
  // internal template groups. New titles fit uniformly within that learned
  // footprint, preserving the template's right-biased composition.
  const title = fitGroup(ctx, "@title", {
    x: placement.x, y: placement.y, w: 1242 * placement.scale, h: 373 * placement.scale,
  }, { x: 0, y: 0, w: 794, h: height });
  title.y = 62;
  return title;
}

function rule(id: string, name: string, height: number,
  titleHeight: number, titlePlacement: TitlePlacement, heroZone: Box): SlotRule {
  return { id, name, width: 884, height: 1178, popupTheme: true,
    build(ctx: ThemeContext): VirtualNode {
      for (const key of ["@title", "@hero", "@logo"]) {
        if (!ctx.groupNodes[key]) throw Error(`弹窗缺少输入分组 ${key}`);
      }
      const area: Box = { x: 0, y: 0, w: 794, h: height };
      // Popup Hero starts near the title; the fixed coupon stack intentionally
      // covers its lower part. Top alignment follows the template composition.
      const hero = referenceHero(ctx, id, heroZone);
      const title = popupTitle(ctx, titleHeight, titlePlacement);
      const themeLayers = [...decorations(ctx, area, hero.contentTransform!.scale, {
        sourceCoverage: 1167 / 2305, targetCoverage: 693 / height,
        targetWidthScale: 784 / 794, middlePosition: .69, middleOpacityScale: 1, blurScale: 1.78 / 3,
      }), hero, title];
      const ranks = new Map(ctx.groupOrder.map((key, index) => [key, index]));
      themeLayers.sort((a, b) => (ranks.get(a.groupKey!) ?? 1e6) - (ranks.get(b.groupKey!) ?? 1e6));
      // Both popup templates draw @title below @hero. Preserve each Decor's
      // source relationship to Hero, while moving Title only when the source
      // puts it above Hero (the common splash-screen arrangement).
      const titleIndex = themeLayers.indexOf(title), heroIndex = themeLayers.indexOf(hero);
      if (titleIndex > heroIndex) {
        themeLayers.splice(titleIndex, 1);
        themeLayers.splice(heroIndex, 0, title);
      }
      const visual: VirtualNode = { type: "FRAME", name: "主题视觉", width: area.w, height: area.h,
        fills: [], clipsContent: false, children: themeLayers };
      const logo = fitGroup(ctx, "@logo", { x: 0, y: 0, w: 686.4, h: 51.2 },
        { x: 0, y: 0, w: 686.4, h: 51.2 }, { zoneViewport: true });
      return { type: "LAYOUT_ASSET", name, width: 884, height: 1178, layoutAssetKey: id, popupTheme: true,
        // Both service promises are campaign-specific, not reusable modules.
        omitAssetChildren: ["@subtitle", "全城汽车送｜慢必赔"],
        assetBindings: [
          { targetName: "@logo", content: logo },
          { targetName: "@visual-area", content: visual, replaceChildren: ["@decor", "@title", "@hero"] },
        ] };
    } };
}

// MCP: 规则3-实验, 2026-10-28. Native masks, coupon stacks and CTA
// remain editable clones; source Decor/title/Hero/logo replace the
// reference theme. The lower mask supplies the independent theme gradient;
// source @bg is sampled only and never placed in these two outputs.
export const popupRules = [
  rule("popup-three-coupons-884x1178", "弹窗-3张券_884×1178", 1001, 179,
    { scale: .481455133, x: 173.53014, y: -.290244 },
    { x: 39, y: 149, w: 369, h: 292 }),
  rule("ride-post-trip-popup-884x1178", "网约车-行后弹窗_884×1178", 1028, 184,
    { scale: .494064158, x: 133.976275, y: -.19134 },
    { x: 70, y: 182, w: 282, h: 244 }),
];
