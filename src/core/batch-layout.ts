import { popupRgb } from "./popup-theme";
import { hostOperation, GenerationStopped, type GenerationScope } from "./generation-runtime";
import type { Font, MGNode } from "../types/mg";
import { categoryGroups, type CategoryMode, SLOT_CATEGORIES } from "./slot-categories";
import { GENERATION_BATCH_META } from "./theme-surface";

// Snapshot of this batch's generated 10% theme color, independent of later
// manual popup edits. Kept on every output so deleting popups does not lose it.
export const BUSINESS_THEME_META = "resource-business-deep-theme";
function businessThemeColor(nodes: MGNode[]) {
  for (const node of nodes) {
    const hex = node.getPluginData?.(BUSINESS_THEME_META);
    if (hex) { try { return popupRgb(hex); } catch { /* try another output */ } }
  }
  // Older batches may only carry the original popup color metadata.
  for (const node of nodes) {
    try {
      const theme = JSON.parse(node.getPluginData?.("marketing-popup-theme") || "null");
      if (theme?.deepHex) return popupRgb(theme.deepHex);
    } catch { /* legacy batch without a usable theme */ }
  }
  return { r: 1, g: 100 / 255, b: 54 / 255, a: 1 };
}
export const SLOT_ID_META = "resource-slot-id";
export const LAYOUT_HEADER_META = "resource-layout-heading";
export const LAYOUT_MODE_META = "resource-layout-mode";
export interface BatchLayoutContext {
  token: string; batchId: string; count: number; mode: CategoryMode | null; note: string;
}
const isSource = (node: MGNode) => node.width === 1242 && node.height === 2688;
const BUSINESS_BAR_HEIGHT = 360;
const BUSINESS_BAR_GAP = 80;
export function outputSlotId(node: MGNode): string {
  const id = node.getPluginData?.(SLOT_ID_META) || node.getPluginData?.("packaged-layout-key") || "";
  return Object.prototype.hasOwnProperty.call(SLOT_CATEGORIES, id) ? id : "";
}
function walk(root: MGNode, visit: (node: MGNode) => boolean | void): void {
  if (root.removed || isSource(root)) return;
  if (visit(root) === false) return;
  (root.children || []).forEach(child => walk(child, visit));
}
export function selectedLayoutBatches(selection: readonly MGNode[]): string[] {
  const ids = new Set<string>();
  for (const node of selection) {
    let withinSource = false;
    for (let p: MGNode | null | undefined = node; p && p.type !== "PAGE"; p = p.parent) {
      if (isSource(p)) { withinSource = true; break; }
    }
    if (withinSource) continue;
    const collect = (n: MGNode) => {
      const id = n.getPluginData?.(GENERATION_BATCH_META);
      if (id && (outputSlotId(n) || n.getPluginData?.(LAYOUT_HEADER_META))) ids.add(id);
    };
    walk(node, collect);
    for (let p = node.parent; p && p.type !== "PAGE"; p = p.parent) collect(p);
  }
  return [...ids];
}
export function batchNodes(page: MGNode, batchId: string): MGNode[] {
  const nodes: MGNode[] = [];
  walk(page, node => {
    if (node.getPluginData?.(GENERATION_BATCH_META) === batchId && outputSlotId(node)) {
      nodes.push(node); return false;
    }
  });
  return nodes;
}
function batchHeaders(page: MGNode, batchId: string): MGNode[] {
  return (page.children || []).filter(node => !node.removed && node.getPluginData?.(LAYOUT_HEADER_META) &&
    node.getPluginData?.(GENERATION_BATCH_META) === batchId);
}
// Use current geometry, including designer resizing/rotation, without resizing
// or reparenting the output or changing its transform's linear components.
function footprint(node: MGNode) {
  const t = node.relativeTransform || [[1, 0, node.x], [0, 1, node.y]];
  const points = [[0, 0], [node.width, 0], [0, node.height], [node.width, node.height]]
    .map(([x, y]) => ({ x: t[0][0] * x + t[0][1] * y, y: t[1][0] * x + t[1][1] * y }));
  const left = Math.min(...points.map(p => p.x)), top = Math.min(...points.map(p => p.y));
  return { left, top, w: Math.max(...points.map(p => p.x)) - left,
    h: Math.max(...points.map(p => p.y)) - top };
}
export function planBatchLayout(nodes: MGNode[], mode: CategoryMode, origin: { x: number; y: number }) {
  const order = Object.keys(SLOT_CATEGORIES);
  const items = nodes.map(node => ({ id: outputSlotId(node), node, box: footprint(node) }))
    .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id) || a.node.id.localeCompare(b.node.id));
  if (items.some(item => !item.id || !Number.isFinite(item.box.w + item.box.h) || item.box.w <= 0 || item.box.h <= 0)) {
    throw Error("资源位尺寸或身份无效，暂时无法排列。");
  }
  // Style sections stack vertically; business sections run horizontally.
  // Style banners use two items per row; other categories stay in one row.
  const memberGap = mode === "business" ? 80 : 120;
  let x = origin.x, y = origin.y;
  const placements: { node: MGNode; x: number; y: number }[] = [];
  const headings: { name: string; x: number; y: number; width?: number; height?: number }[] = [];
  for (const group of categoryGroups(items, mode)) {
    if (mode === "business") {
      const groupWidth = group.members.reduce((sum, item) => sum + item.box.w, 0) +
        memberGap * (group.members.length - 1);
      headings.push({ name: group.name, x, y, width: groupWidth, height: BUSINESS_BAR_HEIGHT });
    }
    let groupHeight = 0, rowHeight = 0, rowOffset = 0;
    for (const [index, item] of group.members.entries()) {
      if (mode === "style" && group.id === "banner" && index > 0 && index % 2 === 0) {
        x = origin.x; rowOffset += rowHeight + memberGap; rowHeight = 0;
      }
      placements.push({ node: item.node, x: x - item.box.left,
        y: y + (mode === "business" ? BUSINESS_BAR_HEIGHT + BUSINESS_BAR_GAP : 0) + rowOffset - item.box.top });
      rowHeight = Math.max(rowHeight, item.box.h);
      groupHeight = rowOffset + rowHeight;
      x += item.box.w + memberGap;
    }
    if (mode === "style") {
      x = origin.x; y += groupHeight + 240;
    } else {
      x += 400 - memberGap; // Wider separation between businesses.
    }
  }
  return { placements, headings };
}
async function headingFont(scope?: GenerationScope): Promise<Font> {
  const fonts = [{ family: "PingFang SC", style: "Medium" }, { family: "PingFang SC", style: "Regular" }, { family: "Inter", style: "Regular" }];
  for (const font of fonts) {
    try { if (await hostOperation(scope, `加载分类字体：${font.family}`, () => mg.loadFontAsync(font), `font:${JSON.stringify(font)}`) !== false) return font; } catch (error) { if (error instanceof GenerationStopped) throw error; }
  }
  throw Error("分类标题字体加载失败，请重试。");
}
export async function arrangeBatch(page: MGNode, batchId: string, mode: CategoryMode,
  origin?: { x: number; y: number }, scope?: GenerationScope): Promise<number> {
  const nodes = batchNodes(page, batchId);
  if (!nodes.length) throw Error("这批资源位已不存在，请重新选中生成结果。");
  if (nodes.some(node => node.parent?.id !== page.id)) {
    throw Error("部分资源位已放入其他容器，请先移回页面顶层再排列，以保留容器内布局。");
  }
  if (nodes.some(node => (node as MGNode & { isLocked?: boolean }).isLocked)) {
    throw Error("这批资源位中有锁定图层，请先解锁再排列。");
  }
  const font = mode === "business" ? await headingFont(scope) : null;
  if (mg.document.currentPage.id !== page.id || nodes.some(node => node.removed || node.parent?.id !== page.id)) {
    throw Error("页面或资源位已变化，请重新选择后排列。");
  }
  const currentMode = nodes.every(node => node.getPluginData?.(LAYOUT_MODE_META) === "business") ? "business" : "style";
  const previousHeaders = batchHeaders(page, batchId);
  const anchor = origin || {
    x: Math.min(...nodes.map(node => node.x + footprint(node).left)),
    y: previousHeaders.length ? Math.min(...previousHeaders.map(node => node.y)) :
      Math.min(...nodes.map(node => node.y + footprint(node).top)) -
        (currentMode === "business" ? BUSINESS_BAR_HEIGHT + BUSINESS_BAR_GAP : 0),
  };
  const plan = planBatchLayout(nodes, mode, anchor);
  const before = nodes.map(node => ({ node, x: node.x, y: node.y, mode: node.getPluginData?.(LAYOUT_MODE_META) || "" }));
  const created: MGNode[] = [];
  const barColor = businessThemeColor(nodes);
  try {
    if (mode === "business" && font) {
      for (const heading of plan.headings) {
        const bar = mg.createFrame([]); created.push(bar);
        bar.name = `业务 · ${heading.name}`;
        bar.width = heading.width!; bar.height = heading.height!;
        bar.fills = [{ type: "SOLID", color: barColor }];
        bar.clipsContent = false;
        const title = mg.createText(); created.push(title);
        title.name = heading.name; title.textAutoResize = "WIDTH_AND_HEIGHT";
        title.characters = heading.name;
        title.setRangeFontSize(0, heading.name.length, 200);
        title.setRangeFontName(0, heading.name.length, font);
        title.setRangeFills(0, heading.name.length, [{ type: "SOLID", color: { r: 1, g: 1, b: 1, a: 1 } }]);
        const usableWidth = Math.max(1, bar.width - 80);
        if (title.width > usableWidth) title.setRangeFontSize(0, heading.name.length, Math.max(24, 200 * usableWidth / title.width));
        bar.appendChild(title);
        title.x = (bar.width - title.width) / 2;
        title.y = (bar.height - title.height) / 2;
        bar.setPluginData?.(GENERATION_BATCH_META, batchId);
        bar.setPluginData?.(LAYOUT_HEADER_META, "business");
        page.appendChild(bar); bar.x = heading.x; bar.y = heading.y;
      }
    }
    for (const placement of plan.placements) {
      placement.node.x = placement.x; placement.node.y = placement.y;
      placement.node.setPluginData?.(LAYOUT_MODE_META, mode);
    }
  } catch (error) {
    let rollbackFailed = false;
    for (const item of before) {
      try { item.node.x = item.x; item.node.y = item.y; item.node.setPluginData?.(LAYOUT_MODE_META, item.mode); }
      catch { rollbackFailed = true; }
    }
    for (const node of created) { try { node.remove?.(); } catch { rollbackFailed = true; } }
    if (rollbackFailed) throw Error("排列失败且未能完整恢复位置，请撤销本次操作。");
    throw error;
  }
  previousHeaders.forEach(node => node.remove?.());
  return nodes.length;
}
