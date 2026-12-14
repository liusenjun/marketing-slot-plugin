import { hostOperation } from "./generation-runtime";
import type { ThemeContext } from "./types";
import type { MGNode, MG } from "../types/mg";
import { IDENTITY, isSimpleColorLayer, multiply, nodeTransform, transformedBox } from "./decoration-layout";
declare const mg: MG;

export function atmosphericLayers(ctx: ThemeContext, includeColorVectors = false): { node: MGNode; transform: MGNode["relativeTransform"]; opacity: number }[] {
  const result: ReturnType<typeof atmosphericLayers> = [];
  for (const key of ctx.decorKeys) {
    const group = ctx.groupNodes[key];
    if (group.isVisible === false || group.opacity === 0) continue;
    const parent = ctx.groupTransforms[key] || IDENTITY;
    const nodes = group.children?.length ? group.children : [group];
    for (const node of nodes) {
      const paints = (node.fills || []).filter(p => p.visible !== false && (p as any).isVisible !== false);
      const colorVector = includeColorVectors && !node.isMask && !node.children?.length && paints.length > 0 &&
        paints.every(p => p.type === "SOLID" || p.type.startsWith("GRADIENT_"));
      if ((!isSimpleColorLayer(node) && !colorVector) || node.isVisible === false || node.opacity === 0) continue;
      const transform = node === group ? parent : multiply(parent, nodeTransform(node));
      const box = transformedBox(node, transform), area = ctx.sourceArea;
      if (Math.abs(transform[0][1]) > .0001 || Math.abs(transform[1][0]) > .0001 ||
          box.w < area.w * .9 || box.h < area.h * .2 || box.x > area.w * .06 || box.x + box.w < area.w * .94) continue;
      result.push({ node, transform, opacity: (node.opacity ?? 1) * (node === group ? 1 : group.opacity ?? 1) });
    }
  }
  return result;
}

// Temporary output-only clones. The source and its selection are restored even
// if PNG export fails. No masks are enabled or template resources read here.
export async function sampleBackgroundPng(ctx: ThemeContext, options: {
  includeColorVectors?: boolean;
  layers?: "combined" | "background" | "atmosphere";
} = {}): Promise<Uint8Array> {
  const bg = ctx.groupNodes["@bg"];
  const atmosphere = options.layers === "background" ? [] : atmosphericLayers(ctx, options.includeColorVectors);
  const includeBackground = options.layers !== "atmosphere" && !!bg;
  if ((!includeBackground && !atmosphere.length) || ![ctx.sourceArea.w, ctx.sourceArea.h].every(v => Number.isFinite(v) && v > 0)) throw Error("输入背景不可取样");
  const page = mg.document.currentPage, selection = [...(page.selection || [])];
  page.selection = [];
  let frame: MGNode | undefined;
  try {
    frame = mg.createFrame([]);
    page.appendChild(frame);
    frame.name = "主题底色临时取样";
    frame.width = ctx.sourceArea.w; frame.height = ctx.sourceArea.h;
    frame.fills = []; frame.clipsContent = true;
    frame.x = 100000; frame.y = 100000;
    if (includeBackground && bg) {
      const cloned = bg.clone();
      cloned.constraints = { horizontal: "START", vertical: "START" };
      frame.appendChild(cloned);
      cloned.relativeTransform = ctx.groupTransforms["@bg"] || nodeTransform(bg);
    }
    for (const layer of atmosphere) {
      const clone = layer.node.clone();
      clone.constraints = { horizontal: "START", vertical: "START" };
      frame.appendChild(clone); clone.relativeTransform = layer.transform; clone.opacity = layer.opacity;
    }
    if (!frame.exportAsync) throw Error("当前宿主不支持背景取样");
    return await hostOperation(ctx.runtime, `导出主题取样：${options.layers || "combined"}`, () => frame!.exportAsync!({ format: "PNG", constraint: { type: "WIDTH", value: 64 },
      useAbsoluteBounds: true, useRenderBounds: false }));
  } finally {
    try { ctx.sourceGuard?.restore(); }
    finally {
      try { frame?.remove?.(); }
      finally { page.selection = selection.filter(n => !n.removed); }
    }
  }
}
