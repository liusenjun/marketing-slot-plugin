import type { ThemeContext, VirtualNode, Box } from "./types";
import { compositionBounds, IDENTITY } from "./decoration-layout";

export interface ReferenceMapping {
  scale: number;
  sourceAnchor: { x: number; y: number };
  targetAnchor: { x: number; y: number };
  mirror?: boolean;
}

// Map actual input geometry using a learned similarity transform. Container
// dimensions describe the new contents, never a reference box to fit or crop.
export function referenceComposition(ctx: ThemeContext, key: "@hero" | "@title", mapping: ReferenceMapping): VirtualNode {
  const source = ctx.groupNodes[key];
  if (!source) throw Error(`缺少输入分组 ${key}`);
  const sourceTransform = ctx.groupTransforms[key] || IDENTITY;
  const b = compositionBounds(source, sourceTransform), k = mapping.scale;
  const x = mapping.targetAnchor.x + (mapping.mirror ? -1 : 1) * k * (b.x - mapping.sourceAnchor.x);
  const y = mapping.targetAnchor.y + k * (b.y - mapping.sourceAnchor.y);
  return { type: "CLONE_GROUP", name: key, groupKey: key,
    x: mapping.mirror ? x - b.w * k : x, y, width: b.w * k, height: b.h * k,
    clipsContent: false,
    ...(mapping.mirror ? { transform: [[-1, 0, x], [0, 1, y]] as [[number, number, number], [number, number, number]] } : {}),
    contentTransform: { name: key === "@title" ? "标题组合" : "主体组合",
      scale: k, x: -b.x * k, y: -b.y * k, sourceTransform, normalizeContent: true } };
}

export function compositionBox(v: VirtualNode): Box {
  return { x: v.x!, y: v.y!, w: v.width!, h: v.height! };
}
