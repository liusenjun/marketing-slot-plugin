import { hostOperation, GenerationStopped } from "./generation-runtime";
import type {
  VirtualNode,
  VFill,
  ImageRef,
  ChildTransform,
  DecorationReflowSpec,
  ThemeContext,
} from "./types";
import type { MGNode, Paint, Font, MG, Transform } from "../types/mg";
// Keep the runtime host subset explicit alongside the official paint typings.
declare const mg: MG;
import { compositionBounds, IDENTITY, multiply, nodeTransform, planDecoration } from "./decoration-layout";
import { linearGradientPaint, resizeLinearGradientPaint } from "./gradient-paint";
import { cloneFixedModule } from "./fixed-modules";
import { buildLayoutAsset } from "./layout-asset";
import { base64ToBytes } from "./asset-loader";
import { recolorTitle } from "./title-color";

// Cache created image hrefs so the same bytes are reused.
const imageRefCache = new Map<string, string>();

function bytesKey(ref: ImageRef): string {
  if (ref.base64) return ref.base64;
  if (ref.bytes) return Array.from(ref.bytes.slice(0, 64)).join(",");
  return "";
}

// Convert an ImageRef to a MasterGo image href (createImage is async).
async function getImageRef(ref: ImageRef, ctx: ThemeContext): Promise<string | null> {
  const key = `${mg.documentId ?? mg.document.id ?? mg.document.currentPage.id}:${bytesKey(ref)}`;
  if (imageRefCache.has(key)) return imageRefCache.get(key)!;
  let bytes: Uint8Array | undefined;
  if (ref.bytes) bytes = ref.bytes;
  else if (ref.base64) bytes = base64ToBytes(ref.base64);
  if (!bytes) {
    if (ref.required) throw Error("必要图片素材缺失，无法生成该资源位");
    return null;
  }
  try {
    const handle = await hostOperation(ctx.runtime, "导入布局图片", () => mg.createImage(bytes!), `layout-image:${key}`);
    imageRefCache.set(key, handle.href);
    return handle.href;
  } catch (error) {
    if (ref.required || ctx.runtime || error instanceof GenerationStopped) throw error;
    return null;
  }
}

async function toPaint(fill: VFill, ctx: ThemeContext): Promise<Paint | null> {
  if (fill.kind === "solid" && fill.color) {
    return { type: "SOLID", color: fill.color };
  }
  if (fill.kind === "image" && fill.image) {
    const href = await getImageRef(fill.image, ctx);
    if (!href) return null;
    return { type: "IMAGE", imageRef: href, scaleMode: fill.scaleMode || "FILL" };
  }
  if (fill.kind === "linear" && fill.stops) {
    return linearGradientPaint(fill.stops, fill.angle);
  }
  return null;
}

function setPaints(node: MGNode, paints: Paint[]): void {
  node.fills = paints;
  for (let index = 0; index < paints.length; index++) {
    if (paints[index].type === "GRADIENT_LINEAR" && node.fills[index]?.type !== "GRADIENT_LINEAR") {
      throw new Error(`「${node.name}」渐变未被宿主接受（实际返回 ${node.fills[index]?.type || "无填充"}）`);
    }
    if (paints[index].type === "GRADIENT_LINEAR") {
      const expected = paints[index].gradientStops || [];
      const actual = node.fills[index]?.gradientStops || [];
      const near = (a: number, b: number) => Math.abs(a - b) < .001;
      if (expected.length !== actual.length || expected.some((stop, i) =>
        !near(stop.position, actual[i].position) ||
        !(["r", "g", "b", "a"] as const).every(c => near(stop.color[c], actual[i].color[c])))) {
        throw new Error(`「${node.name}」渐变色标写入后不一致`);
      }
    }
  }
}

async function applyFills(node: MGNode, fills: VFill[] | undefined, ctx: ThemeContext): Promise<void> {
  if (!fills || fills.length === 0) {
    node.fills = [];
    return;
  }
  const resolved: (Paint | null)[] = [];
  for (const fill of fills) resolved.push(await toPaint(fill, ctx));
  setPaints(node, resolved.filter((p): p is Paint => p !== null));
}

// Load the font required by a text node before setting characters.
async function loadFont(ctx: ThemeContext, family: string, style?: string): Promise<Font> {
  const candidates = [
    { family, style: style || "Regular" },
    { family, style: "Regular" },
    { family: "PingFang SC", style: "Regular" },
    { family: "Inter", style: "Regular" },
  ];
  for (const font of candidates) {
    try {
      if (await hostOperation(ctx.runtime, `加载布局字体：${font.family} / ${font.style}`, () => mg.loadFontAsync(font), `font:${JSON.stringify(font)}`) === false) throw Error("字体不可用");
      return font;
    } catch (error) { if (error instanceof GenerationStopped) throw error; /* existing fallback policy */ }
  }
  throw new Error(`无法加载文字字体 ${family}`);
}

// Find a direct child of a group by name (+ordinal) or structural role.
function findChild(
  group: MGNode,
  match: {
    id?: string;
    name?: string;
    nameIncludes?: string | string[];
    ordinal?: number;
    role?: "image" | "fullbleed-image" | "gradient-vector";
  }
): MGNode | null {
  const kids = group.children || [];
  if (match.id) return kids.find((k) => k.id === match.id) || null;
  if (match.role === "image") {
    return kids.find((k) => hasImageFill(k)) || null;
  }
  if (match.role === "fullbleed-image") {
    // The backdrop: largest direct child that carries an image fill.
    const imgs = kids.filter(hasImageFill);
    if (imgs.length === 0) return null;
    return imgs.reduce((a, b) => (b.width * b.height > a.width * a.height ? b : a));
  }
  if (match.role === "gradient-vector") {
    return kids.find((k) => hasGradientFill(k)) || null;
  }
  if (match.name) {
    const same = kids.filter((k) => k.name === match.name);
    const ord = match.ordinal ?? 0;
    return same[ord] || same[0] || null;
  }
  if (match.nameIncludes) {
    const needles = Array.isArray(match.nameIncludes)
      ? match.nameIncludes
      : [match.nameIncludes];
    return (
      kids.find(
        (k) => k.name && needles.some((n) => k.name!.includes(n))
      ) || null
    );
  }
  return null;
}

function hasImageFill(n: MGNode): boolean {
  return (n.fills || []).some((f) => f.type === "IMAGE");
}

function hasGradientFill(n: MGNode): boolean {
  return (n.fills || []).some((f) => f.type === "GRADIENT_LINEAR");
}

function setSize(n: MGNode, w?: number, h?: number): void {
  if (w === undefined && h === undefined) return;
  // ★ 直接赋值 width/height，不用 resize()：
  //   MasterGo 的 group.resize() 存在二次缩放——resize 组后子节点连带缩放，
  //   再次读取/渲染时组高漂移（实测 promo 组 resize 到 677 渲染成 642.39
  //   = 677×(677/695)²），导致组底锚定失效。直接赋值则精确（title/logo
  //   实测无漂移）。子节点几何由 restoreSourceGeometry 显式恢复。
  if (w !== undefined) n.width = w;
  if (h !== undefined) n.height = h;
}

// Apply a linear-gradient stop override to a child.
function applyGradientStops(child: MGNode, t: ChildTransform): void {
  if (!t.gradientStops) return;
  const fills = (child.fills || []).map((f: Paint) => {
    if (f.type === "GRADIENT_LINEAR" && (f.gradientStops?.length || 0) > 0) {
      return { ...f, gradientStops: t.gradientStops!.map((s) => ({ position: s.position, color: s.color })) };
    }
    return f;
  });
  child.fills = fills;
}

// Override layer blur radius on a node (preserves other effects).
function applyBlur(child: MGNode, radius: number): void {
  const effects: any[] = Array.isArray((child as any).effects) ? (child as any).effects : [];
  let blur = effects.find((e) => e && e.type === "LAYER_BLUR");
  if (blur) {
    blur.radius = radius;
    (child as any).effects = [...effects];
  } else {
    (child as any).effects = [
      ...effects,
      { type: "LAYER_BLUR", radius, visible: true },
    ];
  }
}

// Apply one child transform to a cloned node, using the ORIGINAL source child
// for reading its actual box so the affine mapping adapts to new themes.
function applyChildTransform(
  clonedChild: MGNode,
  sourceChild: MGNode,
  t: ChildTransform
): void {
  if (t.gradientStops) applyGradientStops(clonedChild, t);
  if (t.blur !== undefined) applyBlur(clonedChild, t.blur);
  if (t.fillScaleMode) {
    // Keep content proportional (e.g. crop a full-bleed backdrop instead of
    // stretching it to the target box).
    const fills = (clonedChild.fills || []).map((f: Paint) =>
      f.type === "IMAGE" ? { ...f, scaleMode: t.fillScaleMode } : f
    );
    clonedChild.fills = fills;
  }

  if (t.from && t.to) {
    const sx = t.to.w / t.from.w;
    const sy = t.to.h / t.from.h;
    const nw = sourceChild.width * sx;
    const nh = sourceChild.height * sy;
    const nx = (sourceChild.x - t.from.x) * sx + t.to.x;
    const ny = (sourceChild.y - t.from.y) * sy + t.to.y;
    setSize(clonedChild, nw, nh);
    clonedChild.x = nx;
    clonedChild.y = ny;
  } else {
    if (t.scale !== undefined) {
      if (!Number.isFinite(t.scale) || t.scale <= 0 || !clonedChild.rescale) {
        throw new Error(`「${sourceChild.name}」整体缩放参数非法或宿主不支持 rescale`);
      }
      clonedChild.rescale(t.scale);
    }
    if (t.w !== undefined && t.h !== undefined) setSize(clonedChild, t.w, t.h);
    if (t.x !== undefined) clonedChild.x = t.x;
    if (t.y !== undefined) clonedChild.y = t.y;
  }
}

// Each direct subtree is a declared design unit. Only its outer transform is
// changed; nested vectors, masks, fonts and rotations remain together.
function reflowDecorations(
  sourceGroup: MGNode,
  cloned: MGNode,
  spec: DecorationReflowSpec
): string[] {
  const srcKids = sourceGroup.children || [];
  const log: string[] = [];
  srcKids.forEach((srcChild, idx) => {
    const clonedChild = cloned.children ? cloned.children[idx] : null;
    if (!clonedChild) return;
    const plan = planDecoration(srcChild, spec);
    if (plan.resize) {
      setSize(clonedChild, plan.resize.width, plan.resize.height);
      // MasterGo gradient handles and stop positions are relative. Preserve
      // the complete paint, including its transform, handles and colors.
      clonedChild.fills = [...srcChild.fills];
      if (plan.gradientProfile) {
        const profile = plan.gradientProfile;
        setPaints(clonedChild, srcChild.fills.map(paint => {
          if (paint.type !== "GRADIENT_LINEAR" || paint.gradientStops?.length !== 3) return paint;
          const stops = paint.gradientStops.map((stop, i) => i === 1
            ? { position: profile.middlePosition, color: { ...stop.color,
                a: Math.max(0, Math.min(1, stop.color.a * profile.middleOpacityScale)) } }
            : { position: stop.position, color: { ...stop.color } });
          return paint.gradientHandlePositions
            ? { ...paint, ...resizeLinearGradientPaint(stops, paint.gradientHandlePositions,
                { width: srcChild.width, height: srcChild.height }, plan.resize!) }
            : { ...paint, gradientStops: stops };
        }));
        clonedChild.effects = (srcChild.effects || []).map(effect => effect.type === "LAYER_BLUR"
          ? { ...effect, radius: effect.radius * profile.blurScale } : { ...effect });
      }
    } else if (plan.scale !== 1) {
      if (!clonedChild.rescale) throw new Error(`装饰「${srcChild.name}」整体缩放需要宿主支持 rescale`);
      clonedChild.rescale(plan.scale);
    }
    clonedChild.relativeTransform = plan.transform;
    clonedChild.setPluginData?.("extension-layout", JSON.stringify({ sourceNodeId: srcChild.id, ...plan }));
    log.push(`装饰「${srcChild.name}」：${plan.category}，锚点 ${plan.anchorX}/${plan.anchorY}，${plan.gradientProfile ? "横版顶部渐变" : plan.resize ? "色彩区域适配" : `等比 ×${plan.scale.toFixed(5)}`}`);
  });
  return log;
}

// Recursively restore every descendant to its source geometry, counteracting
// the non-uniform squash that MasterGo applies when the group is resized
// (sx≠sy). Setting group width/height re-scales children, so we recurse and
// overwrite each descendant's box with its source values — final state is
// exactly the source geometry regardless of intermediate cascades.
function restoreSourceGeometry(srcNode: MGNode, clonedNode: MGNode): void {
  const srcKids = srcNode.children || [];
  const clonedKids = clonedNode.children || [];
  for (let i = 0; i < srcKids.length && i < clonedKids.length; i++) {
    const s = srcKids[i];
    const c = clonedKids[i];
    if (!c) continue;
    if (typeof s.width === "number") c.width = s.width;
    if (typeof s.height === "number") c.height = s.height;
    if (typeof s.x === "number") c.x = s.x;
    if (typeof s.y === "number") c.y = s.y;
    restoreSourceGeometry(s, c);
  }
}

// Clone a source @group and apply per-child transforms.
function cloneGroup(v: VirtualNode, ctx: ThemeContext): MGNode | null {
  if (!v.groupKey) return null;
  const sourceGroup = ctx.groupNodes[v.groupKey];
  if (!sourceGroup) return null;
  if (v.contentTransform) {
    const t = v.contentTransform;
    if (!Number.isFinite(t.scale) || t.scale <= 0 || !Number.isFinite(t.x) || !Number.isFinite(t.y)) {
      throw new Error(`${v.name} 整体变换参数非法`);
    }
    // Hero geometry belongs to its contents, not the source canvas-sized frame.
    // Normalize only direct-child origins; nested groups and mask siblings stay
    // intact and in order. Compensate that origin change after uniform scaling.
    const bounds = v.groupKey === "@hero" || t.normalizeContent ? compositionBounds(sourceGroup, t.sourceTransform) : null;
    const content = bounds ? mg.createFrame([]) : sourceGroup.clone(); ctx.runtime?.track(content);
    if (bounds) {
      setSize(content, bounds.w, bounds.h);
      content.fills = [];
      content.clipsContent = false;
      if (sourceGroup.children?.length) {
        if (sourceGroup.opacity !== undefined) content.opacity = sourceGroup.opacity;
        if (sourceGroup.blendMode !== undefined) content.blendMode = sourceGroup.blendMode;
        if (sourceGroup.isVisible !== undefined) content.isVisible = sourceGroup.isVisible;
        content.effects = [...(sourceGroup.effects || [])];
      }
      const sourceChildren = sourceGroup.children?.length ? sourceGroup.children : [sourceGroup];
      for (const sourceChild of sourceChildren) {
        const child = sourceChild.clone(); ctx.runtime?.track(child);
        child.constraints = { horizontal: "START", vertical: "START" };
        content.appendChild(child);
        const transform = sourceChild === sourceGroup
          ? (t.sourceTransform || IDENTITY).map(row => [...row]) as Transform
          : multiply(t.sourceTransform || IDENTITY, nodeTransform(sourceChild));
        transform[0][2] -= bounds.x;
        transform[1][2] -= bounds.y;
        child.relativeTransform = transform;
      }
    }
    content.name = t.name || "主体组合";
    if (!content.rescale) {
      throw new Error(`${v.name} 整体缩放需要宿主支持 rescale`);
    }
    content.rescale(t.scale);
    if (t.wrap === false) {
      content.name = v.name;
      if (v.clipsContent !== undefined) content.clipsContent = v.clipsContent;
      content.constraints = { horizontal: "START", vertical: "START" };
      return content;
    }
    content.clipsContent = false;
    content.constraints = { horizontal: "START", vertical: "START" };

    const viewport = mg.createFrame([]); ctx.runtime?.track(viewport);
    viewport.name = v.name;
    viewport.fills = [];
    setSize(viewport, v.width, v.height);
    viewport.clipsContent = v.clipsContent ?? true;
    viewport.appendChild(content);
    content.x = t.x + (bounds?.x ?? 0) * t.scale;
    content.y = t.y + (bounds?.y ?? 0) * t.scale;
    return viewport;
  }
  const cloned = v.fixedContainer ? mg.createFrame([]) : sourceGroup.clone(); ctx.runtime?.track(cloned);
  cloned.name = v.name;

  if (v.fixedContainer) {
    // Size the empty viewport first. Resizing a populated container can alter
    // descendant rotations and vector paths; restoring boxes cannot undo it.
    setSize(cloned, v.width, v.height);
    cloned.fills = [...(sourceGroup.fills || [])];
    cloned.effects = [...(sourceGroup.effects || [])];
    if (sourceGroup.opacity !== undefined) cloned.opacity = sourceGroup.opacity;
    if (sourceGroup.blendMode !== undefined) cloned.blendMode = sourceGroup.blendMode;
    if (sourceGroup.isVisible !== undefined) cloned.isVisible = sourceGroup.isVisible;
    if (sourceGroup.isMask !== undefined) cloned.isMask = sourceGroup.isMask;
    for (const srcChild of sourceGroup.children || []) {
      const child = srcChild.clone(); ctx.runtime?.track(child);
      // Pin the intact direct subtree before reparenting. Its internal
      // constraints, rotations, vector geometry and text stay untouched.
      child.constraints = { horizontal: "START", vertical: "START" };
      cloned.appendChild(child);
      child.x = srcChild.x;
      child.y = srcChild.y;
    }
  }

  // ★ 组 resize 会连带缩放所有子节点（sx=新宽/源宽, sy=新高/源高，非等比时
  //   后代被压扁——这是 bg/decor 图片"形变"的根因）。因此 setSize 组之后
  //   立即「递归」把全部后代恢复为源几何，抵消连带缩放；再交给
  //   childTransforms / decorationReflow 在「源几何」基础上做映射，
  //   保证内容元素只做等比缩放 + 位移，绝不继承非等比压扁。
  // ★ 组尺寸设置用直接赋值（setSize 已不用 resize()）：
  //   MasterGo 的 group.resize() 存在二次缩放——resize 组后子节点连带缩放，
  //   再次渲染时组高漂移（实测 promo 组 resize 到 677 渲染成 642.39
  //   = 677×(677/695)²），导致 promoY 正确（=1825−677=1148）但组底
  //   变成 1790.39 ≠ 1825。直接赋值则组高精确，子节点由恢复+变换覆盖。
  if (!v.fixedContainer) setSize(cloned, v.width, v.height);
  if (v.clipsContent !== undefined) cloned.clipsContent = v.clipsContent;
  if (!v.fixedContainer) restoreSourceGeometry(sourceGroup, cloned);

  const srcKids = sourceGroup.children || [];

  for (const t of v.childTransforms || []) {
    const srcChild = findChild(sourceGroup, t.match);
    if (!srcChild) continue;
    const idx = srcKids.findIndex((k) => k === srcChild);
    if (idx < 0) continue;
    const clonedChild = cloned.children ? cloned.children[idx] : null;
    if (!clonedChild) continue;
    applyChildTransform(clonedChild, srcChild, t);
  }

  if (v.decorationReflow) {
    const logs = reflowDecorations(sourceGroup, cloned, v.decorationReflow);
    (ctx.diagnostics ||= []).push(...logs);
  }

  return cloned;
}

// Instantiate a single VirtualNode into a real MasterGo node.
async function instantiate(v: VirtualNode, ctx: ThemeContext): Promise<MGNode> {
  await ctx.runtime?.checkpoint(`构建主题图层：${v.name}`);
  let node: MGNode;

  if (v.type === "FIXED_MODULE") return cloneFixedModule(v, ctx);
  if (v.type === "LAYOUT_ASSET") return buildLayoutAsset(v, ctx, instantiate);

  // CLONE_GROUP short-circuits the normal node creation.
  if (v.type === "CLONE_GROUP") {
    const cloned = cloneGroup(v, ctx);
    if (!cloned) {
      // Degraded fallback: a grey box keeps the slot occupied.
      return await instantiate(
        {
          type: "RECTANGLE",
          name: `${v.name}-缺失`,
          width: v.width,
          height: v.height,
          x: v.x,
          y: v.y,
          fills: [
            { kind: "solid", color: { r: 0.85, g: 0.85, b: 0.85, a: 1 } },
          ],
        },
        ctx
      );
    }
    if (v.titleColor) {
      try { await recolorTitle(cloned, v.titleColor, ctx, v.titleContrast); }
      catch (error) { cloned.remove?.(); throw error; }
    }
    return cloned;
  }

  switch (v.type) {
    case "FRAME":
      node = mg.createFrame([]);
      break;
    case "RECTANGLE":
      node = mg.createRectangle();
      break;
    case "ELLIPSE":
      node = mg.createEllipse();
      break;
    case "TEXT":
      node = mg.createText();
      break;
    default:
      node = mg.createRectangle();
  }

  ctx.runtime?.track(node);
  node.name = v.name;
  if (v.width !== undefined) node.width = v.width;
  if (v.height !== undefined) node.height = v.height;
  if (v.cornerRadius !== undefined) node.cornerRadius = v.cornerRadius;
  if (v.opacity !== undefined) node.opacity = v.opacity;
  if (v.effects !== undefined) node.effects = v.effects;
  if (v.clipsContent !== undefined) node.clipsContent = v.clipsContent;

  await applyFills(node, v.fills, ctx);

  if (v.strokes && v.strokes.length > 0) {
    const resolved: (Paint | null)[] = [];
    for (const paint of v.strokes) resolved.push(await toPaint(paint, ctx));
    node.strokes = resolved.filter((p): p is Paint => p !== null);
    if (v.strokeWidth !== undefined) node.strokeWeight = v.strokeWidth;
  }

  if (v.type === "TEXT" && v.textStyle) {
    const ts = v.textStyle;
    const font = await loadFont(ctx, ts.family, ts.style);
    if (font.family !== ts.family) ctx.diagnostics.push(`文字「${v.name}」字体回退：${ts.family} → ${font.family}`);
    const text = node as ReturnType<typeof mg.createText>;
    text.textAutoResize = "NONE";
    const chars = v.characters || "";
    text.characters = chars;
    const len = chars.length;
    if (len > 0) {
      text.setRangeFontName(0, len, font);
      text.setRangeFontSize(0, len, ts.size);
      if (ts.lineHeight !== undefined) text.setRangeLineHeight(0, len, { unit: "PIXELS", value: ts.lineHeight });
      if (ts.letterSpacing !== undefined) text.setRangeLetterSpacing(0, len, { unit: "PIXELS", value: ts.letterSpacing });
      text.setRangeFills(0, len, [{ type: "SOLID", color: ts.color }]);
    }
    if (ts.align) text.textAlignHorizontal = ts.align;
    if (ts.verticalAlign) text.textAlignVertical = ts.verticalAlign;
    setSize(text, v.width, v.height);
  }

  for (const child of v.children || []) {
    const childNode = await instantiate(child, ctx);
    node.appendChild(childNode);
    // Set local coordinates after reparenting.
    if (child.x !== undefined) childNode.x = child.x;
    if (child.y !== undefined) childNode.y = child.y;
    if (child.transform) childNode.relativeTransform = child.transform;
  }

  return node;
}

// Build a VirtualNode subtree and return the root real node.
export async function buildNode(v: VirtualNode, ctx: ThemeContext): Promise<MGNode> {
  return instantiate(v, ctx);
}
