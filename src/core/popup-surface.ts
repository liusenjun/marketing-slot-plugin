import type { MGNode, Paint } from "../types/mg";
import { COUPON_POPUP_IDS, POPUP_IDS, manualPopupTheme, popupGradient } from "./popup-theme";
import type { PopupThemeDecision } from "./popup-theme";
export const POPUP_THEME_META = "marketing-popup-theme";
const LANDSCAPE_IDS = ["wechat-share-left-right-420x336", "h5-header-left-right-750x587"];
function slotId(root: MGNode): string {
  return root.getPluginData?.("packaged-layout-key") || root.getPluginData?.("resource-slot-id") || "";
}
export interface PopupSurfaceContext {
  token: string;
  scope: "batch" | "selection";
  count: number;
  mainHex: string | null;
  deepHex: string | null;
  secondaryHex: string | null;
  mode: PopupThemeDecision["mode"] | "mixed";
  note: string;
  candidates: string[];
}
export function popupMask(root: MGNode): MGNode {
  const visual = (root.children || []).filter(n => n.name === "@visual-area");
  const masks = visual.length === 1 ? (visual[0].children || []).filter(n => n.name === "@资源位固有-下层蒙版") : [];
  if (masks.length !== 1) throw Error("弹窗缺少唯一的全幅下层蒙版，请重新生成");
  return masks[0];
}
// Both landscapes share the popup gradient, but own a plain background
// rectangle instead of the popup's native lower mask. Resolve only that
// designated layer: decorations, text and other gradients are not targets.
export function themeGradientSurface(root: MGNode): MGNode {
  if (COUPON_POPUP_IDS.includes(slotId(root))) {
    const backgrounds = (root.children || []).filter(n => n.name === "bg" && n.type === "PEN");
    if (backgrounds.length !== 1) throw Error("券弹窗缺少唯一的原生背景路径，请重新生成");
    return backgrounds[0];
  }
  if (!LANDSCAPE_IDS.includes(slotId(root))) return popupMask(root);
  const backgrounds = (root.children || []).filter(n => n.name === "@bg" && n.type === "FRAME");
  const layers = backgrounds.length === 1
    ? (backgrounds[0].children || []).filter(n => n.name === "主题渐变" && n.type === "RECTANGLE") : [];
  if (layers.length !== 1) throw Error("资源位缺少唯一的主题渐变背景，请重新生成");
  return layers[0];
}
export function setPopupTheme(root: MGNode, theme: PopupThemeDecision): void {
  const mask = themeGradientSurface(root), expected = popupGradient(theme);
  mask.fills = [expected];
  if (mask.fills.length !== 1 || mask.fills[0].type !== "GRADIENT_LINEAR" ||
      mask.fills[0].gradientStops?.length !== 3 || expected.gradientStops.some((s, i) => {
        const actual = mask.fills[0].gradientStops![i];
        return Math.abs(actual.position - s.position) > .00001 ||
          (["r", "g", "b", "a"] as const).some(k => Math.abs(actual.color[k] - s.color[k]) > .0001);
      })) throw Error("主题渐变未被宿主完整接受");
}
// Output metadata describes current colors; future generations never read it.
export function markPopupTheme(root: MGNode, theme: PopupThemeDecision): void {
  root.setPluginData?.(POPUP_THEME_META, JSON.stringify({ version: 1, ...theme }));
}
export function isPopupSurface(root: MGNode): boolean {
  if (root.removed || root.type !== "FRAME") return false;
  const key = slotId(root);
  // r83 and earlier landscapes have slot/batch IDs but no popup metadata.
  // Recognize those existing generated backgrounds when reopening the plugin.
  if (LANDSCAPE_IDS.includes(key)) {
    if (!root.getPluginData?.("marketing-generation-batch")) return false;
  } else if (!POPUP_IDS.includes(key) || !root.getPluginData?.(POPUP_THEME_META)) return false;
  for (let p: MGNode | null | undefined = root; p && p.type !== "PAGE"; p = p.parent) {
    if (p.width === 1242 && p.height === 2688) return false;
  }
  try { themeGradientSurface(root); return true; } catch { return false; }
}
function savedTheme(node: MGNode): PopupThemeDecision | null {
  try {
    const value = JSON.parse(node.getPluginData?.(POPUP_THEME_META) || "null") as PopupThemeDecision;
    if (!value || !["auto", "manual", "fallback"].includes(value.mode)) return null;
    const expected = popupGradient(value), fill = themeGradientSurface(node).fills;
    if (fill.length !== 1 || fill[0].type !== "GRADIENT_LINEAR" || fill[0].gradientStops?.length !== 3) return null;
    if (expected.gradientStops.some((s, i) => Math.abs(fill[0].gradientStops![i].position - s.position) > .00001 ||
        (["r", "g", "b", "a"] as const).some(k => Math.abs(fill[0].gradientStops![i].color[k] - s.color[k]) > .0001))) return null;
    return value;
  } catch { return null; }
}
export function popupSurfaceContext(token: string, scope: PopupSurfaceContext["scope"], targets: MGNode[]): PopupSurfaceContext {
  const themes = targets.map(savedTheme), first = themes[0];
  const same = first && themes.every(t => t?.mainHex === first.mainHex && t?.deepHex === first.deepHex && t?.secondaryHex === first.secondaryHex);
  // Display the actual 10% color, including r29 outputs whose mainHex still
  // described the sampled source rather than the first gradient stop.
  return { token, scope, count: targets.length, mainHex: same ? first.deepHex : null,
    deepHex: same ? first.deepHex : null, secondaryHex: same ? first.secondaryHex : null,
    mode: same ? first.mode : "mixed", note: same ? first.note : "当前渐变不同或已在画布调整，可重新选择主题色统一应用",
    candidates: same ? first.candidates || [] : [] };
}
export function recolorPopupSurfaces(targets: MGNode[], mainHex: string): number {
  const theme = manualPopupTheme(mainHex), live = targets.filter(isPopupSurface);
  if (!live.length) throw Error("可修改的主题渐变已不存在，请重新选中生成结果");
  const saved = live.map(node => ({ node, mask: themeGradientSurface(node),
    fills: JSON.parse(JSON.stringify(themeGradientSurface(node).fills)) as Paint[], meta: node.getPluginData?.(POPUP_THEME_META) || "" }));
  try {
    for (const node of live) { setPopupTheme(node, theme); markPopupTheme(node, theme); }
  } catch (err) {
    let failed = false;
    for (const item of saved.reverse()) {
      try { item.mask.fills = item.fills; item.node.setPluginData?.(POPUP_THEME_META, item.meta); }
      catch { failed = true; }
    }
    if (failed) throw Error("主题色更新失败，部分资源位回滚未能确认，请检查生成结果");
    throw err;
  }
  return live.length;
}
