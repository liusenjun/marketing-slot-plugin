import { referenceHero } from "../core/hero-reference";
import type { Box, SlotRule, ThemeContext, VirtualNode } from "../core/types";
import { fallbackPopupTheme, popupGradientStops } from "../core/popup-theme";
import { bottomTransition, decorations, fitGroup } from "./composition";

interface Layout {
  id: string; name: string; width: number; height: number;
  title: Box;
  transitionHeight: number; cta?: Box;
  topGradientCoverage: number;
  layerOrder: ("title" | "hero" | "transition" | "cta")[];
}

function cta(box: Box): VirtualNode {
  return { type: "FIXED_MODULE", name: "@cta", fixedModuleKey: "wechat-claim-order",
    x: box.x, y: box.y, width: box.w, height: box.h };
}

function createRule(layout: Layout): SlotRule {
  return { id: layout.id, name: layout.name, width: layout.width, height: layout.height, usesPopupTheme: true,
    build(ctx: ThemeContext): VirtualNode {
      const area: Box = { x: 0, y: 0, w: layout.width, h: layout.height };
      const hero = referenceHero(ctx, layout.id, area);
      const layers: Record<Layout["layerOrder"][number], VirtualNode | undefined> = {
        title: fitGroup(ctx, "@title", layout.title, area, { zoneViewport: true }),
        hero, transition: bottomTransition(ctx, area, layout.transitionHeight),
        cta: layout.cta ? cta(layout.cta) : undefined,
      };
      const bg: VirtualNode = { type: "FRAME", name: "@bg", x: 0, y: 0,
        width: area.w, height: area.h, clipsContent: true, fills: [], children: [
          { type: "RECTANGLE", name: "主题渐变", x: 0, y: 0,
            width: area.w, height: area.h,
            fills: [{ kind: "linear", angle: 180,
              stops: popupGradientStops(ctx.popupTheme || fallbackPopupTheme()) }] },
        ] };
      return { type: "FRAME", name: layout.name, width: layout.width, height: layout.height,
        clipsContent: true, children: [
          bg, ...decorations(ctx, area, hero.contentTransform!.scale, {
            sourceCoverage: 1167 / 2305, targetCoverage: layout.topGradientCoverage,
            targetWidthScale: (layout.width + 1) / layout.width,
            middlePosition: .48, middleOpacityScale: .8, blurScale: layout.width / 750,
          }),
          ...layout.layerOrder.map(key => layers[key]).filter((node): node is VirtualNode => !!node),
        ] };
    } };
}

// Live template nodes 126:5195 and 126:5135. Zones are learned from their
// composition; Hero uses its learned uniform transform without copying reference art.
export const wechatRule = createRule({
  id: "wechat-share-left-right-420x336", name: "微信分享-左右结构_420×336", width: 420, height: 336,
  title: { x: 0, y: 39, w: 420, h: 113 },
  transitionHeight: 102, topGradientCoverage: 337 / 336, cta: { x: 206, y: 222, w: 197, h: 58 },
  layerOrder: ["title", "hero", "transition", "cta"],
});

export const h5Rule = createRule({
  id: "h5-header-left-right-750x587", name: "H5头图-左右结构_750×587", width: 750, height: 587,
  title: { x: 0, y: 53, w: 750, h: 202 },
  transitionHeight: 169, topGradientCoverage: 588 / 587,
  layerOrder: ["hero", "title", "transition"],
});
