import { hostOperation } from "./generation-runtime";
import type { MGNode, Paint, MG } from "../types/mg";
import type { ThemeContext } from "./types";
import { transformedBox, nodeTransform, compositionBounds } from "./decoration-layout";
import { recolorContrastTitle } from "./title-contrast";
declare const mg: MG;

const visiblePaint = (p: Paint) => p.visible !== false && (p as any).isVisible !== false;
const white = (p: Paint) => p.type === "SOLID" && p.color &&
  p.color.r > .97 && p.color.g > .97 && p.color.b > .97;
function hasText(n: MGNode): boolean { return n.type === "TEXT" || (n.children || []).some(hasText); }

// White shapes behind a sibling text group are contrast backplates (e.g. the
// discount heart), not foreground glyphs. Masked image glyphs keep their masks;
// only their existing color surfaces change. No selection-driven mask creation.
function backplates(root: MGNode): Set<MGNode> {
  const keep = new Set<MGNode>();
  function walk(parent: MGNode) {
    const kids = parent.children || [];
    const text = kids.filter(hasText);
    for (const node of kids) {
      const fills = (node.fills || []).filter(visiblePaint);
      if (!node.isMask && !hasText(node) && !(node.children || []).length && fills.length && fills.every(white)) {
        const box = transformedBox(node, nodeTransform(node));
        // Test the actual content center, allowing the padding in a text group.
        if (text.some(label => {
          const content = compositionBounds(label), t = nodeTransform(label);
          const x = t[0][0] * (content.x + content.w / 2) + t[0][1] * (content.y + content.h / 2) + t[0][2];
          const y = t[1][0] * (content.x + content.w / 2) + t[1][1] * (content.y + content.h / 2) + t[1][2];
          return x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;
        })) keep.add(node);
      }
      walk(node);
    }
  }
  walk(root); return keep;
}

export async function recolorTitle(root: MGNode, hex: string, ctx: ThemeContext, contrast = false): Promise<void> {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw Error("标题颜色非法");
  const color = { r: parseInt(hex.slice(1, 3), 16) / 255, g: parseInt(hex.slice(3, 5), 16) / 255,
    b: parseInt(hex.slice(5, 7), 16) / 255, a: 1 };
  if (contrast) return recolorContrastTitle(root, color, ctx);
  const keep = backplates(root);
  const paint = (p: Paint): Paint => {
    if (!visiblePaint(p) || p.type === "IMAGE") return p;
    return { type: "SOLID", color: { ...color, a: p.color?.a ?? 1 },
      ...((p as any).alpha === undefined ? {} : { alpha: (p as any).alpha }) };
  };
  async function walk(node: MGNode): Promise<void> {
    await ctx.runtime?.checkpoint(`标题上色：${node.name}`);
    if (node.isVisible === false || keep.has(node)) return;
    // A mask defines alpha/shape, never a title foreground color.
    if (!node.isMask) {
      if (node.type === "TEXT") {
        const text = node as any;
        const spans = text.textStyles || [];
        for (const span of spans) {
          const font = span.textStyle?.fontName;
          if (font && (await hostOperation(ctx.runtime, `加载标题字体：${font.family} / ${font.style}`, () => mg.loadFontAsync(font), `font:${JSON.stringify(font)}`)) === false) throw Error(`标题字体无法加载：${font.family}`);
          if (span.end > span.start) text.setRangeFills(span.start, span.end, (span.fills || []).map(paint));
        }
        if (!spans.length && text.characters?.length) text.setRangeFills(0, text.characters.length, [{ type: "SOLID", color }]);
      } else if (node.fills?.length) node.fills = node.fills.map(paint);
      if (node.strokes?.length) node.strokes = node.strokes.map(paint);
    }
    for (const child of node.children || []) await walk(child);
  }
  await walk(root);
  ctx.diagnostics.push(`艺术标题使用固定色 ${hex}，保留 ${keep.size} 个白色文字底片及原始蒙版`);
}
