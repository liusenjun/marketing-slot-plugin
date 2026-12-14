import type { MGNode, Transform, MG } from "../types/mg";
import { IDENTITY, multiply, nodeTransform, transformedBox } from "./decoration-layout";
declare const mg: MG;
const copy = (t: Transform): Transform => t.map(row => [...row]) as Transform;
function inverse(t: Transform): Transform {
  const [[a, b, x], [c, d, y]] = t, det = a * d - b * c;
  if (Math.abs(det) < 1e-9) throw Error("源稿父容器变换不可逆");
  return [[d / det, -b / det, (b * y - d * x) / det], [-c / det, a / det, (c * x - a * y) / det]];
}
export function worldTransform(node: MGNode): Transform {
  if (node.absoluteTransform) return copy(node.absoluteTransform);
  return node.parent && node.parent.type !== "PAGE" ? multiply(worldTransform(node.parent), nodeTransform(node)) : nodeTransform(node);
}

export function protectSource(source: MGNode) {
  const parent = source.parent || mg.document.currentPage;
  const index = (parent.children || []).indexOf(source);
  const world = worldTransform(source);
  const box = transformedBox(source, world);
  const width = source.width, height = source.height, mask = source.isMask, visible = source.isVisible;
  const childIds = (source.children || []).map(n => n.id).join("|");
  return { box,
    restore() {
      if (source.removed) throw Error("生成过程中源稿被宿主移除，已停止后续生成");
      if (source.parent && source.parent !== parent) {
        if (parent.insertChild && index >= 0) parent.insertChild(index, source); else parent.appendChild(source);
      }
      if (source.isMask !== mask && mask !== undefined) {
        const selection = [...(mg.document.currentPage.selection || [])];
        try { mg.document.currentPage.selection = [source]; source.isMask = mask; }
        finally { mg.document.currentPage.selection = selection.filter(n => !n.removed); }
      }
      if (source.isVisible !== visible && visible !== undefined) source.isVisible = visible;
      const parentWorld = parent.type === "PAGE" ? IDENTITY : worldTransform(parent);
      const local = multiply(inverse(parentWorld), world);
      const current = nodeTransform(source);
      if (current.some((row, r) => row.some((value, c) => Math.abs(value - local[r][c]) > .001))) source.relativeTransform = local;
      if (Math.abs(source.width - width) > .01 || Math.abs(source.height - height) > .01 ||
          (source.children || []).map(n => n.id).join("|") !== childIds) {
        throw Error("检测到源稿尺寸或子层级变化，已停止生成，请保留现场");
      }
    },
  };
}

export interface SourceRecoveryTarget { sourceId: string; ancestorIds: string[]; width: number; height: number }
// One-off repair accepts only an exact chain verified by MCP. No document-wide
// node lookup, heuristic ungrouping or deletion of nonempty groups is allowed.
export function recoverSelectedSource(target: SourceRecoveryTarget): boolean {
  const page = mg.document.currentPage;
  const source = (page.selection || []).find(n => n.id === target.sourceId);
  if (!source || source.width !== target.width || source.height !== target.height) return false;
  const ancestors: MGNode[] = [];
  let next = source.parent;
  for (const id of target.ancestorIds) {
    if (!next || next.id !== id || next.type !== "GROUP" || !/^蒙版组\s*\d+$/.test(next.name)) return false;
    ancestors.push(next); next = next.parent;
  }
  if (!next || next.type !== "PAGE") return false;
  const world = worldTransform(source);
  page.selection = [];
  try {
    if (source.isMask) { page.selection = [source]; source.isMask = false; page.selection = []; }
    page.appendChild(source);
    source.relativeTransform = world;
    source.isVisible = true;
    for (const group of ancestors) if (!group.removed && !group.children?.length) group.remove?.();
  } finally { page.selection = [source]; }
  return true;
}
