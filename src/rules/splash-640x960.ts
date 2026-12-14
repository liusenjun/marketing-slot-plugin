import type { Box, ChildTransform, SlotRule, ThemeContext, VirtualNode } from "../core/types";
import { background, decorations, fitGroup, round, white } from "./composition";
import { referenceHero } from "../core/hero-reference";

// 规则3-实验 126:5497: effective picture 640×763, bottom white area 197.
const W = 640, H = 960, BOTTOM = 763;
const area: Box = { x: 0, y: 0, w: W, h: BOTTOM };
const WIDTH_SCALE = W / 1242;
function bottomUI(ctx: ThemeContext): VirtualNode {
  const key = ctx.groupNodes["@slot-bottom-ui"] ? "@slot-bottom-ui" : "@promo";
  const source = ctx.groupNodes[key];
  const kids = source?.children || [];
  const transition = kids.find(n => (n.fills || []).some(f => f.type === "GRADIENT_LINEAR"));
  const height = (transition?.height || source?.height || 695) * (304 / 695);
  const transforms: ChildTransform[] = kids.map(child => {
    const match = { id: child.id };
    if (child === transition) {
      const stops = child.fills.find(f => f.type === "GRADIENT_LINEAR")?.gradientStops;
      return { match, x: 0, y: 0, w: W, h: height,
        ...(stops?.length === 3 ? { gradientStops: stops.map((stop, i) => ({ ...stop, position: [0, .6, 1][i] })) } : {}) };
    }
    const isHand = child.name.includes("手");
    const isCard = /navigation|底导|编组 3/.test(child.name);
    // Card follows canvas width; hand uses its separately learned uniform ratio.
    const scale = isHand ? 65.45 / 154.86 : WIDTH_SCALE;
    return { match, scale,
      x: isHand ? 356.3 : isCard ? (W - child.width * scale) / 2 : child.x * scale,
      y: height - child.height * scale - (isHand ? 23.5 : isCard ? 21 :
        ((source?.height || 695) - child.y - child.height) * scale),
    };
  });
  return { type: "CLONE_GROUP", name: key, groupKey: key, fixedContainer: true,
    x: 0, y: round(BOTTOM - height), width: W, height: round(height), childTransforms: transforms };
}

function build(ctx: ThemeContext): VirtualNode {
  const hero = referenceHero(ctx, "splash-640x960", area, true);
  const logo = ctx.groupNodes["@logo"];
  const logoScale = WIDTH_SCALE;
  // MCP template 143:03241: 442.13×32.98 at (98.94, 62.75).
  // Preserve the learned uniform size ratio; every brand width is centered.
  const logoWidth = (logo?.width ?? 858) * logoScale;
  const logoHeight = (logo?.height ?? 64) * logoScale;
  const logoTransform = ctx.groupTransforms["@logo"];
  const safeKey = ctx.groupNodes["@slot-bottom-safe-area"] ? "@slot-bottom-safe-area" : "@资源位固有-底部留白";
  return { type: "FRAME", name: "开屏_640×960", width: W, height: H, clipsContent: true,
    fills: [{ kind: "solid", color: white }], children: [
      background(ctx, area),
      ...decorations(ctx, area, hero.contentTransform!.scale),
      hero,
      fitGroup(ctx, "@title", { x: 0, y: 141, w: W, h: 181 }, area, { zoneViewport: true }),
      { type: "CLONE_GROUP", name: "@logo", groupKey: "@logo",
        x: (W - logoWidth) / 2,
        y: (logoTransform?.[1][2] ?? logo?.y ?? 190) * (62.75 / 190),
        width: logoWidth, height: logoHeight, clipsContent: true,
        contentTransform: { scale: logoScale, x: 0, y: 0, wrap: false } },
      bottomUI(ctx),
      ctx.groupNodes[safeKey]
        ? { type: "CLONE_GROUP", name: safeKey, groupKey: safeKey, x: 0, y: BOTTOM,
            width: W, height: H - BOTTOM, clipsContent: true,
            contentTransform: { name: "留白组合", scale: WIDTH_SCALE, x: 0, y: 0 } }
        : { type: "RECTANGLE", name: "@slot-bottom-safe-area", x: 0, y: BOTTOM,
            width: W, height: H - BOTTOM, fills: [{ kind: "solid", color: white }] },
    ] };
}

export const rule: SlotRule = { id: "splash-640x960", name: "开屏_640×960", width: W, height: H, build };
