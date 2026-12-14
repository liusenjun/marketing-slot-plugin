import type { MGNode, Transform } from "../types/mg";
import type { BackgroundAlignment, ThemeContext } from "./types";
import { IDENTITY, multiply, nodeTransform, transformedBox } from "./decoration-layout";

// Normalize a group name for matching (handles @tittle/@title typo).
export function normalizeGroupName(name: string): string {
  const n = name.trim().toLowerCase();
  if (n === "@tittle") return "@title";
  return n;
}

// 规则3-实验 命名规范（2026-10）将旧名重命名为语义化 @slot-* 前缀。
// 识别时新名优先，旧名作为兼容别名（老模板仍可跑）。
const LEGACY_ALIAS: Record<string, string> = {
  "@slot-bottom-ui": "@promo",
  "@slot-bottom-safe-area": "@资源位固有-底部留白",
};

export function canonicalRole(name: string): string {
  const key = normalizeGroupName(name);
  return Object.entries(LEGACY_ALIAS).find(([, legacy]) => legacy === key)?.[0] || key;
}

export interface SourceEntry {
  node: MGNode;
  role: string;
  path: string;
  visible: boolean;
  transform: Transform;
  parentTransform: Transform;
}

// Find direct-or-nested child groups by their @ name.
export function scanSource(node: MGNode) {
  const map: Record<string, MGNode> = {};
  const transforms: Record<string, Transform> = {};
  const order: string[] = [];
  const decorKeys: string[] = [];
  const entries: SourceEntry[] = [];
  const walk = (n: MGNode, parent: Transform, path: string, visible: boolean) => {
    const base = normalizeGroupName(n.name);
    const transform = multiply(parent, nodeTransform(n));
    const currentPath = `${path} / ${n.name}`;
    const currentVisible = visible && n.isVisible !== false && n.opacity !== 0;
    if (base.startsWith("@")) {
      entries.push({ node: n, role: canonicalRole(base), path: currentPath,
        visible: currentVisible, transform, parentTransform: parent });
      const decor = /^@decor\d*$/.test(base);
      const key = decor && base in map ? `${base}#${n.id}` : base;
      if (!(key in map)) {
        map[key] = n;
        transforms[key] = transform;
        order.push(key);
        if (decor) decorKeys.push(key);
      }
      // The contents of a semantic group are one declared subtree, not
      // additional top-level theme groups, even if names are repeated inside.
      return;
    }
    (n.children || []).forEach((child) => walk(child, transform, currentPath, currentVisible));
  };
  (node.children || []).forEach((child) => walk(child, IDENTITY, node.name,
    node.isVisible !== false && node.opacity !== 0));
  return { map, transforms, order, decorKeys, entries };
}

// Parse the selected splash frame into a ThemeContext.
// We keep live references to the group nodes so rules can clone real
// elements (preserving vectors, effects, blend modes, editable text).
export async function parseSource(source: MGNode, options: { backgroundAlignment?: BackgroundAlignment } = {}): Promise<ThemeContext> {
  const indexed = scanSource(source);
  const groupNodes = indexed.map;
  const warnings: string[] = [];

  const required = ["@bg", "@hero", "@title", "@logo", "@slot-bottom-ui", "@slot-bottom-safe-area"];
  const groupNames: Record<string, string> = {};
  for (const [key, node] of Object.entries(groupNodes)) groupNames[key] = node.id;
  for (const req of required) {
    if (req === "@decor" && indexed.decorKeys.length > 0) continue;
    const actual = groupNodes[req] ? req : LEGACY_ALIAS[req] && groupNodes[LEGACY_ALIAS[req]] ? LEGACY_ALIAS[req] : req;
    if (!groupNodes[actual]) warnings.push(`缺少分组 ${req}，对应资源位将使用占位`);
  }

  const safeKey = groupNodes["@slot-bottom-safe-area"] ? "@slot-bottom-safe-area" : "@资源位固有-底部留白";
  const safe = groupNodes[safeKey];
  const safeTop = safe ? transformedBox(safe, indexed.transforms[safeKey]).y : NaN;
  const width = source.width > 0 ? source.width : 1242;
  const height = source.height > 0 ? source.height : 2688;
  const contentHeight = Number.isFinite(safeTop) && safeTop > 0 && safeTop <= height
    ? safeTop : height - 383;

  return {
    sourceNodeId: source.id,
    groupNodes,
    groupOrder: indexed.order,
    groupTransforms: indexed.transforms,
    decorKeys: indexed.decorKeys,
    sourceArea: { x: 0, y: 0, w: width, h: contentHeight > 0 ? contentHeight : height },
    backgroundAlignment: options.backgroundAlignment || "top",
    diagnostics: [],
    groups: groupNames,
    warnings,
  };
}
