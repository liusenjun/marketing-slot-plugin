import { hostOperation } from "./generation-runtime";
import type { MGNode, Paint, RGBA, Transform } from "../types/mg";
import type { ThemeContext } from "./types";
import { IDENTITY, multiply, nodeTransform } from "./decoration-layout";

type Point = { x: number; y: number };
type Role = "theme" | "white" | "keep";
interface Unit {
  node: MGNode; members: MGNode[]; path: MGNode[]; polygon: Point[];
  order: number; area: number; kind: "text" | "vector" | "mask" | "image";
  white: boolean; paints: Paint[];
}
const visible = (p: Paint) => p.visible !== false && (p as any).isVisible !== false &&
  ((p as any).alpha ?? p.opacity ?? 1) > 0 && (p.color?.a ?? 1) > 0;
const isWhite = (p: Paint) => p.type === "SOLID" && !!p.color &&
  Math.min(p.color.r, p.color.g, p.color.b) >= .97;
function paints(n: MGNode): Paint[] {
  const spans = n.type === "TEXT" ? (n as any).textStyles || [] : [];
  const fills = (spans.length ? spans.flatMap((s: any) => s.fills || []) : n.fills || []).filter(visible);
  return fills.length ? fills : (n.strokes || []).filter(visible);
}
function polygon(n: MGNode, t: Transform): Point[] {
  const p = [[0, 0], [n.width, 0], [n.width, n.height], [0, n.height]]
    .map(([x, y]) => ({ x: t[0][0] * x + t[0][1] * y + t[0][2], y: t[1][0] * x + t[1][1] * y + t[1][2] }));
  return signedArea(p) < 0 ? p.reverse() : p;
}
function signedArea(p: Point[]): number {
  return p.reduce((sum, a, i) => { const b = p[(i + 1) % p.length]; return sum + a.x * b.y - b.x * a.y; }, 0) / 2;
}
const side = (a: Point, b: Point, p: Point) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
// Polygon clipping avoids pairing rotated text merely because two AABBs overlap.
function intersection(subject: Point[], clip: Point[]): Point[] {
  let result = subject;
  for (let i = 0; i < clip.length && result.length; i++) {
    const a = clip[i], b = clip[(i + 1) % clip.length], input = result; result = [];
    for (let j = 0; j < input.length; j++) {
      const p = input[j], q = input[(j + 1) % input.length], dp = side(a, b, p), dq = side(a, b, q);
      if (dp >= -1e-6) result.push(p);
      if ((dp >= 0) !== (dq >= 0)) {
        const t = dp / (dp - dq); result.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
      }
    }
  }
  return result;
}
function leaves(n: MGNode): MGNode[] {
  if (n.isVisible === false || n.isMask || n.opacity === 0) return [];
  return [n, ...(n.children || []).flatMap(leaves)];
}
function units(root: MGNode): Unit[] {
  const result: Unit[] = [];
  function walk(n: MGNode, parent: Transform, ancestors: MGNode[], clips: Point[][]) {
    if (n.isVisible === false || n.isMask || n.opacity === 0) return;
    const t = multiply(parent, nodeTransform(n)), path = [...ancestors, n];
    const masks = (n.children || []).filter(c => c.isMask && c.isVisible !== false);
    // A masked paint rectangle belongs to its glyph unit, never a backplate.
    const members = masks.length ? leaves(n) : [n];
    const ps = members.flatMap(paints);
    let p = masks.length === 1 ? polygon(masks[0], multiply(t, nodeTransform(masks[0]))) : polygon(n, t);
    for (const clip of clips) p = intersection(p, clip);
    const area = Math.abs(signedArea(p));
    if (ps.length && area > 1e-6 && Number.isFinite(area)) {
      result.push({ node: n, members, path, polygon: p, area, paints: ps, order: result.length,
        kind: masks.length ? "mask" : ps.some(p => p.type === "IMAGE") ? "image" : n.type === "TEXT" ? "text" : "vector",
        white: ps.every(isWhite) });
    }
    if (masks.length) return;
    const nextClips = n.clipsContent ? [...clips, polygon(n, t)] : clips;
    (n.children || []).forEach(c => walk(c, t, path, nextClips));
  }
  walk(root, IDENTITY, [], []); return result;
}
// Art is never classified stroke by stroke. A maximal branch without native
// TEXT is one recoloring transaction: monochrome => theme, complex => keep.
function artBranches(root: MGNode): MGNode[] {
  const hasText = (n: MGNode): boolean => n.isVisible !== false && !n.isMask &&
    (n.type === "TEXT" || (n.children || []).some(hasText));
  const result: MGNode[] = [];
  function walk(n: MGNode) {
    if (n.isVisible === false || n.isMask || n.opacity === 0) return;
    if (!hasText(n)) result.push(n);
    else (n.children || []).forEach(walk);
  }
  walk(root); return result;
}
function complexArt(root: MGNode): boolean {
  const ps = leaves(root).flatMap(paints);
  if (ps.some(p => p.type === "IMAGE" || (p.type !== "SOLID" && !p.type.startsWith("GRADIENT_")))) return true;
  const colors = ps.flatMap(p => p.color ? [p.color] : (p.gradientStops || []).map(s => s.color))
    .filter(c => c.a > .02);
  const first = colors[0];
  // Small near-monochrome sampling differences are not separate design colors.
  return !!first && colors.some(c => Math.max(Math.abs(c.r-first.r), Math.abs(c.g-first.g), Math.abs(c.b-first.b)) > .06);
}
function sharedDepth(a: Unit, b: Unit): number {
  let i = 0; while (i < Math.min(a.path.length, b.path.length) && a.path[i] === b.path[i]) i++; return i;
}

/** Plan from untouched paints, then recolor the output clone. No source or layout edits. */
export async function recolorContrastTitle(root: MGNode, color: RGBA, ctx: ThemeContext): Promise<void> {
  const all = units(root), roles = new Map<MGNode, Role>(), preserved = new Set<Unit>();
  const pairs: { ink: Unit; plate: Unit }[] = [];
  const frozen = new Set<MGNode>();
  const fallbackNames = new Set<string>();
  for (const branch of artBranches(root)) if (complexArt(branch)) {
    leaves(branch).forEach(n => frozen.add(n));
    fallbackNames.add(branch.name);
  }
  for (const u of all) if (u.members.some(n => frozen.has(n))) preserved.add(u);
  for (const ink of all) {
    // Only real text is eligible for automatic panel/foreground inference.
    // Outlined/boolean/masked artwork is handled atomically by artBranches.
    if (ink.node.type !== "TEXT") continue;
    if (ink.kind === "image") preserved.add(ink);
    const candidates = all.filter(plate => {
      if (plate.kind !== "vector" || (plate.node.children || []).length ||
          plate.order >= ink.order || plate.area < ink.area * 1.15 ||
          plate.area > ink.area * 24 ||
          plate.paints.some(p => p.type !== "SOLID" && !p.type.startsWith("GRADIENT_"))) return false;
      const depth = sharedDepth(plate, ink);
      if (!depth || plate.path.length - depth > 3 || ink.path.length - depth > 5) return false;
      // Background-bearing ancestor containers aren't dedicated text backplates.
      if (ink.path.includes(plate.node)) return false;
      // Do not select one stroke inside a multi-part artwork as a text panel.
      if (plate.path.slice(depth, -1).some(group =>
        all.filter(u => u.path.includes(group)).length > 1)) return false;
      const coverage = Math.abs(signedArea(intersection(ink.polygon, plate.polygon))) / ink.area;
      if (coverage < .70) return false;
      // A broad surface behind several independent sibling compositions is not a badge.
      const common = ink.path[depth - 1];
      const branches = new Set(all.filter(u => u.path[depth - 1] === common).map(u => u.path[depth]).filter(Boolean));
      if (branches.size > 3 && plate.area >= common.width * common.height * .8) return false;
      return true;
    }).sort((a, b) => sharedDepth(b, ink) - sharedDepth(a, ink) || a.area - b.area);
    if (!candidates.length) continue;
    // Two plausible overlapping plates: keep the full local relationship instead of guessing.
    if (candidates.length > 1 || candidates[0].white === ink.white) {
      preserved.add(ink); candidates.forEach(p => preserved.add(p)); continue;
    }
    pairs.push({ ink, plate: candidates[0] });
  }
  // A panel can contain several words; propagate uncertainty over the whole pair.
  let changed = true;
  while (changed) {
    changed = false;
    for (const { ink, plate } of pairs) if (preserved.has(ink) || preserved.has(plate)) {
      for (const u of [ink, plate]) if (!preserved.has(u)) { preserved.add(u); changed = true; }
    }
  }
  // Recolor all eligible paints, including glyph paint rectangles whose own
  // bounds are clipped or empty. Geometry is used only to pair native text.
  for (const n of leaves(root)) roles.set(n, "theme");
  for (const { ink, plate } of pairs) {
    plate.members.forEach(n => roles.set(n, plate.white ? "white" : "theme"));
    ink.members.forEach(n => roles.set(n, plate.white ? "theme" : "white"));
  }
  for (const u of preserved) {
    u.members.forEach(n => roles.set(n, "keep"));
    if (!u.members.some(n => frozen.has(n))) fallbackNames.add(u.node.name);
  }
  for (const n of frozen) roles.set(n, "keep");
  const paint = (p: Paint, role: Role): Paint => {
    if (!visible(p) || p.type === "IMAGE" || role === "keep") return p;
    const rgb = role === "white" ? { r: 1, g: 1, b: 1 } : color;
    if (p.type.startsWith("GRADIENT_") && p.gradientStops?.length) {
      // Retain stop alpha and geometry (e.g. a fade) while changing only RGB.
      return { ...p, gradientStops: p.gradientStops.map(s => ({ ...s, color: { ...s.color, r: rgb.r, g: rgb.g, b: rgb.b } })) };
    }
    return { ...p, type: "SOLID", color: { ...rgb, a: p.color?.a ?? 1 } };
  };
  async function apply(n: MGNode) {
    await ctx.runtime?.checkpoint(`标题上色：${n.name}`);
    if (n.isVisible === false || n.isMask || n.opacity === 0) return;
    const role = roles.get(n);
    if (role && role !== "keep") {
      if (n.type === "TEXT") {
        const text = n as any, spans = text.textStyles || [];
        for (const span of spans) {
          const font = span.textStyle?.fontName;
          if (font && (await hostOperation(ctx.runtime, `加载标题字体：${font.family} / ${font.style}`, () => mg.loadFontAsync(font), `font:${JSON.stringify(font)}`)) === false) throw Error(`标题字体无法加载：${font.family}`);
          if (span.end > span.start) text.setRangeFills(span.start, span.end, (span.fills || n.fills || []).map((p: Paint) => paint(p, role)));
        }
        if (!spans.length && text.characters?.length) {
          if (text.fontName && (await hostOperation(ctx.runtime, `加载标题字体：${text.fontName.family}`, () => mg.loadFontAsync(text.fontName), `font:${JSON.stringify(text.fontName)}`)) === false) throw Error("标题字体无法加载");
          text.setRangeFills(0, text.characters.length, (n.fills || []).map(p => paint(p, role)));
        }
      } else if (n.fills?.length) n.fills = n.fills.map(p => paint(p, role));
      if (n.strokes?.length) n.strokes = n.strokes.map(p => paint(p, role));
    }
    for (const child of n.children || []) await apply(child);
  }
  await apply(root);
  const count = pairs.filter(p => !preserved.has(p.ink) && !preserved.has(p.plate)).length;
  ctx.diagnostics.push(`标题保守上色：${count} 组原生文字/底板关系；单色艺术字整组转主题色，复杂艺术字整组保留`);
  if (fallbackNames.size) ctx.warnings.push(`标题组合保留原色（多色艺术字、图片或文字底板关系不明确）：${[...fallbackNames].slice(0,6).join("、")}；可在画布调整`);
}
