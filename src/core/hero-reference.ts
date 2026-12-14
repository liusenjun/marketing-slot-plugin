import type { Box, ThemeContext, VirtualNode } from "./types";
import { IDENTITY } from "./decoration-layout";

// MCP document 193185714992773, business reference 146:1465.
// Source artwork 143:02962: (52,1185), 1143×795. Height is the chosen
// normalization axis: some reference artwork was stretched non-uniformly.
// Delivery card 126:5989 is verified against the earlier MCP rule3 capture.
// x/y below are in the destination Hero viewport BEFORE its existing mirror.
// These measurements calibrate constants once; new themes never fit a box.
interface HeroReference {
  x: number; y: number; height: number; node: string;
  basis?: "alternate-art" | "cropped-viewport";
}
export const HERO_REFERENCES: Readonly<Record<string, HeroReference>> = {
  "splash-1242x2208": { x: 72, y: 890, height: 762, node: "143:03079" },
  "splash-640x960": { x: 73.01, y: 362.74, height: 351.09, node: "143:03196" },
  "wechat-share-left-right-420x336": { x: 17, y: 167, height: 133, node: "143:09021" },
  "h5-header-left-right-750x587": { x: 44, y: 229, height: 312, node: "143:08917" },
  "top-banner-1125x840": { x: 582, y: 319, height: 386, node: "143:09131" },
  "popup-three-coupons-884x1178": { x: 2.83, y: .12, height: 241.55, node: "143:08795" },
  "ride-post-trip-popup-884x1178": { x: 0, y: -9, height: 253, node: "143:03620", basis: "alternate-art" },
  "home-pulldown-347x416": { x: 6.44, y: -.08, height: 194.77, node: "143:09059" },
  "delivery-pulldown-346x416": { x: 6.44, y: -.08, height: 194.77, node: "126:5989" },
  "home-pulldown-521x626-4": { x: 9.69, y: -.12, height: 293.29, node: "143:03787" },
  // This template contains a cropped full-screen screenshot, not a tight
  // subject image. Use the visible 144×90 region as an explicit calibration
  // proxy, never the screenshot's 290px full height.
  "pulldown-small-347x200": { x: 0, y: 0, height: 90, node: "143:03810", basis: "cropped-viewport" },
  "hitch-xp-710x150": { x: -11, y: 7, height: 119, node: "143:09560", basis: "alternate-art" },
  "hitch-home-350x415": { x: 6.44, y: -.08, height: 194.77, node: "143:09576" },
  "home-super-710x180": { x: 9, y: 2, height: 138, node: "143:08415" },
  "delivery-bottom-710x160": { x: 9, y: 2, height: 130, node: "143:09268" },
  "qingju-cross-710x170": { x: 7.87, y: 29.5, height: 123.22, node: "143:09333" },
  "trip-xp-710x150": { x: 5.12, y: 13.5, height: 127.41, node: "143:09390" },
  "address-710x110": { x: 5.19, y: 0, height: 80.98, node: "143:09202" },
  "hitch-banner-690x180": { x: 8.35, y: 1.57, height: 130.23, node: "143:09448" },
  "qingju-cross-710x140": { x: 8.35, y: 1.57, height: 130.23, node: "143:09510" },
  "trip-super-1065x225": { x: 0, y: 0, height: 225, node: "143:08504", basis: "alternate-art" },
};

export function referenceHero(ctx: ThemeContext, id: string, viewport: Box, clipsContent = false): VirtualNode {
  const reference = HERO_REFERENCES[id];
  if (!reference) throw Error(`资源位 ${id} 缺少主体比例与位移标定`);
  const scale = reference.height / 795;
  const x = reference.x - 52 * scale, y = reference.y - 1185 * scale;
  ctx.diagnostics.push(`主体 ${id}：参考倍率 ×${scale.toFixed(8)}，偏移 (${x.toFixed(2)}, ${y.toFixed(2)})` +
    (reference.basis ? `；${reference.basis === "cropped-viewport" ? "裁切显示区域" : "不同参考素材"}高度归一化标定` : ""));
  return { type: "CLONE_GROUP", name: "@hero", groupKey: "@hero",
    x: viewport.x, y: viewport.y, width: viewport.w, height: viewport.h, clipsContent,
    contentTransform: { name: "主体组合", scale, x, y,
      sourceTransform: ctx.groupTransforms["@hero"] || IDENTITY } };
}
