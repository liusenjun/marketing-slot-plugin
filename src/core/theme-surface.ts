import type { MGNode, Paint } from "../types/mg";
import { CARD_BACKGROUND_ROLES, colorFromHex, paletteColor, rgbForPalette } from "./theme-palette";
import type { ThemeColorDecision, ThemeColorId } from "./theme-palette";
export const SURFACE_META = "marketing-theme-surface";
export const GENERATION_BATCH_META = "marketing-generation-batch";
export interface SurfaceContext {
  token: string; scope: "batch" | "selection"; count: number;
  currentId: ThemeColorId | null; currentHex: string | null;
  mode: ThemeColorDecision["mode"] | "existing" | "mixed";
  note: string;
}
export function setThemeSurface(node: MGNode, id: string): void {
  node.fills = [{ type: "SOLID", color: rgbForPalette(id) }];
  const expected = rgbForPalette(id), actual = node.fills[0]?.color;
  if (node.fills.length !== 1 || node.fills[0]?.type !== "SOLID" || !actual ||
      (["r", "g", "b", "a"] as const).some(k => Math.abs(actual[k] - expected[k]) > .0001)) throw Error("背景色未被宿主接受");
}
export function markThemeSurface(node: MGNode, slotId: string, decision: ThemeColorDecision): void {
  node.setPluginData?.(SURFACE_META, JSON.stringify({ version: 1, slotId, ...decision }));
}
export function isThemeSurface(node: MGNode): boolean {
  if (node.removed || node.type !== "FRAME") return false;
  if (node.width === 1242 && node.height === 2688) return false;
  const key = node.getPluginData?.("packaged-layout-key") || node.getPluginData?.("resource-slot-id");
  if (!key || CARD_BACKGROUND_ROLES[key] !== "theme-palette") return false;
  // A copied output inside an input splash must never become an edit target.
  for (let p = node.parent; p && p.type !== "PAGE"; p = p.parent) if (p.width === 1242 && p.height === 2688) return false;
  return true;
}
export function selectedThemeSurfaces(selection: readonly MGNode[], eligible = isThemeSurface): MGNode[] {
  const result = new Map<string, MGNode>();
  function walk(node: MGNode) {
    if (eligible(node)) { result.set(node.id, node); return; }
    if (node.width === 1242 && node.height === 2688) return;
    (node.children || []).forEach(walk);
  }
  selection.forEach(walk); return [...result.values()];
}
// A selected output identifies its generation batch. Changing a theme color
// always targets all palette surfaces in that batch, including after reopening.
export function selectedThemeBatch(page: MGNode, selection: readonly MGNode[], eligible = isThemeSurface): { nodes: MGNode[]; scope: SurfaceContext["scope"] } {
  const batches = new Set<string>();
  const isInput = (node: MGNode) => node.width === 1242 && node.height === 2688;
  function batch(node: MGNode) {
    if (node.removed || isInput(node)) return;
    const id = node.getPluginData?.(GENERATION_BATCH_META);
    if (id) batches.add(id);
    (node.children || []).forEach(batch);
  }
  for (const node of selection) {
    let insideInput = false;
    for (let p: MGNode | null | undefined = node; p && p.type !== "PAGE"; p = p.parent) if (isInput(p)) { insideInput = true; break; }
    if (insideInput) continue;
    batch(node);
    for (let p = node.parent; p && p.type !== "PAGE"; p = p.parent) {
      const id = p.getPluginData?.(GENERATION_BATCH_META); if (id) { batches.add(id); break; }
    }
  }
  if (!batches.size) return { nodes: selectedThemeSurfaces(selection, eligible), scope: "selection" };
  const nodes: MGNode[] = [];
  function collect(node: MGNode) {
    if (node.removed || isInput(node)) return;
    if (eligible(node) && batches.has(node.getPluginData?.(GENERATION_BATCH_META) || "")) { nodes.push(node); return; }
    (node.children || []).forEach(collect);
  }
  collect(page);
  return { nodes, scope: "batch" };
}
function actualHex(node: MGNode): string | null {
  const fills = (node.fills || []).filter(p => p.visible !== false && (p as any).isVisible !== false);
  if (fills.length !== 1 || fills[0].type !== "SOLID" || !fills[0].color || fills[0].color.a < .999) return null;
  return "#" + [fills[0].color.r, fills[0].color.g, fills[0].color.b]
    .map(c => Math.round(Math.max(0, Math.min(1, c)) * 255).toString(16).padStart(2, "0")).join("").toUpperCase();
}
export function surfaceContext(token: string, scope: SurfaceContext["scope"], targets: MGNode[], decision?: ThemeColorDecision): SurfaceContext {
  const colors = new Set(targets.map(actualHex));
  const currentHex = colors.size === 1 ? [...colors][0] : null;
  const current = currentHex ? colorFromHex(currentHex) : undefined;
  if (!decision && current) {
    const saved = targets.map(node => {
      try { return JSON.parse(node.getPluginData?.(SURFACE_META) || "null"); } catch { return null; }
    });
    if (saved.length && saved.every(item => item?.id === current.id && item.mode === saved[0]?.mode && ["auto", "manual", "fallback"].includes(item.mode))) {
      decision = { id: current.id, mode: saved[0].mode, confidence: 0, note: String(saved[0].note || "可从七种规范色中改选").slice(0, 160) };
    }
  }
  return { token, scope, count: targets.length, currentHex, currentId: current?.id || null,
    mode: current ? decision?.mode || "existing" : "mixed",
    note: current ? decision?.note || "可从七种规范色中改选" : currentHex ? "当前底色不在规范色板，请选择规范色后应用" : "当前底色不一致，请选择一种规范色统一应用" };
}
export function recolorThemeSurfaces(targets: MGNode[], id: string): number {
  paletteColor(id);
  const live = targets.filter(isThemeSurface);
  if (!live.length) throw Error("可修改的资源位已不存在，请重新选中生成帧");
  const before = live.map(node => ({ node, fills: JSON.parse(JSON.stringify(node.fills)) as Paint[], meta: node.getPluginData?.(SURFACE_META) || "" }));
  try {
    for (const node of live) {
      setThemeSurface(node, id);
      let previous: Record<string, unknown> = {};
      try { previous = JSON.parse(node.getPluginData?.(SURFACE_META) || "{}"); } catch { /* old outputs may have no metadata */ }
      node.setPluginData?.(SURFACE_META, JSON.stringify({ ...previous, version: 1, id, mode: "manual", confidence: 1, note: "用户手动选择" }));
    }
  } catch (error) {
    let rollbackFailed = false;
    for (const item of before.reverse()) {
      try { item.node.fills = item.fills; item.node.setPluginData?.(SURFACE_META, item.meta); }
      catch { rollbackFailed = true; }
    }
    if (rollbackFailed) throw Error("背景色更新失败，部分节点回滚未能确认，请检查选中的资源位");
    throw error;
  }
  return live.length;
}
