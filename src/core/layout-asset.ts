import { referenceHero } from "./hero-reference";
import type { MGNode, Transform } from "../types/mg";
import type { ThemeContext, VirtualNode } from "./types";
import { compositionBounds, IDENTITY, multiply, nodeTransform, transformedBox } from "./decoration-layout";
import { instantiateAsset, packagedLayout } from "./packaged-assets";
import { setThemeSurface } from "./theme-surface";
import { fallbackThemeColor } from "./theme-palette";
import { COUPON_POPUP_IDS, fallbackPopupTheme } from "./popup-theme";
import { setPopupTheme } from "./popup-surface";

function inverse(t: Transform): Transform {
  const [[a, b, x], [c, d, y]] = t;
  const determinant = a * d - b * c;
  if (!Number.isFinite(determinant) || Math.abs(determinant) < 1e-9) throw Error("模板主体容器变换不可逆");
  return [[d / determinant, -b / determinant, (b * y - d * x) / determinant],
    [-c / determinant, a / determinant, (c * x - a * y) / determinant]];
}

interface Pose { node: MGNode; transform: Transform }
interface HeroSlot { parent: MGNode; parentTransform: Transform; node: MGNode; index: number; ancestors: Pose[] }
type Build = (v: VirtualNode, ctx: ThemeContext) => Promise<MGNode>;

function restorePoses(ancestors: Pose[]): void {
  for (const pose of ancestors) {
    const current = nodeTransform(pose.node);
    if (current.some((row, r) => row.some((n, c) => Math.abs(n - pose.transform[r][c]) > .001))) {
      pose.node.relativeTransform = pose.transform.map(row => [...row]) as Transform;
    }
  }
}

function namedSlot(root: MGNode, name: string): HeroSlot {
  const matches: HeroSlot[] = [];
  function walk(parent: MGNode, transform: Transform, ancestors: Pose[]): void {
    (parent.children || []).forEach((node, index) => {
      if (node.name.trim().toLowerCase() === name.toLowerCase()) {
        matches.push({ parent, parentTransform: transform, node, index, ancestors });
      } else walk(node, multiply(transform, nodeTransform(node)), [...ancestors, { node, transform: nodeTransform(node) }]);
    });
  }
  walk(root, IDENTITY, [{ node: root, transform: nodeTransform(root) }]);
  if (matches.length !== 1) throw Error(`内置布局区域「${name}」应恰好存在一个，实际 ${matches.length} 个`);
  return matches[0];
}

// Place before reparenting, so native Group auto-bounds never sees a child
// temporarily at page origin. Also used for theme regions with native masks.
function placeChild(root: MGNode, parent: MGNode, child: MGNode, index: number,
  parentTransform: Transform, local: Transform, ancestors: Pose[]): void {
  if (!parent.insertChild) throw Error("当前宿主不支持内置布局区域替换");
  const currentParent = child.parent;
  const currentWorld = currentParent && currentParent.type !== "PAGE"
    ? currentParent.absoluteTransform || nodeTransform(currentParent) : IDENTITY;
  child.relativeTransform = multiply(inverse(currentWorld),
    multiply(root.absoluteTransform || nodeTransform(root), multiply(parentTransform, local)));
  parent.insertChild(index, child);
  restorePoses(ancestors);
  child.relativeTransform = local;
}

async function bindThemeRegions(root: MGNode, v: VirtualNode, ctx: ThemeContext, build: Build): Promise<void> {
  for (const binding of v.assetBindings || []) {
    ctx.onStage?.(`正在适配主题分组：${v.name} / ${binding.targetName}`);
    const slot = namedSlot(root, binding.targetName);
    const content = await build(binding.content, ctx);
    content.constraints = { horizontal: "START", vertical: "START" };
    if (binding.replaceChildren) {
      const parent = slot.node;
      const old = binding.replaceChildren.map(name => {
        const children = (parent.children || []).filter(n => n.name.trim().toLowerCase() === name.toLowerCase());
        if (children.length !== 1 || !children[0].remove) throw Error(`内置布局区域「${binding.targetName}」缺少唯一的 ${name}`);
        if (children[0].isMask) throw Error(`内置布局区域 ${name} 是蒙版，不能替换为主题内容`);
        return children[0];
      });
      const index = Math.min(...old.map(n => (parent.children || []).indexOf(n)));
      const parentTransform = multiply(slot.parentTransform, nodeTransform(parent));
      const ancestors = [...slot.ancestors, { node: parent, transform: nodeTransform(parent) }];
      const local: Transform = [[1, 0, binding.content.x || 0], [0, 1, binding.content.y || 0]];
      placeChild(root, parent, content, index, parentTransform, local, ancestors);
      old.forEach(n => n.remove!());
      restorePoses(ancestors);
      content.relativeTransform = local;
    } else {
      if (!slot.node.remove) throw Error("当前宿主不支持内置布局区域替换");
      if (binding.rootTransform && binding.targetName === "@hero") {
        for (const pose of slot.ancestors.slice(1)) pose.node.clipsContent = false;
      }
      const local = binding.rootTransform
        ? multiply(inverse(slot.parentTransform), binding.rootTransform) : nodeTransform(slot.node);
      placeChild(root, slot.parent, content, slot.index, slot.parentTransform, local, slot.ancestors);
      slot.node.remove();
      restorePoses(slot.ancestors);
      content.relativeTransform = local;
    }
    ctx.onStage?.(`正在适配主题分组：${v.name} / ${binding.targetName}`, "success");
  }
}

// Adjust only output clones. Surfaces resize; artwork/control subtrees scale uniformly.
function placeNativeModules(root: MGNode, v: VirtualNode): void {
  for (const placement of v.assetPlacements || []) {
    const slot = namedSlot(root, placement.targetName), n = slot.node, b = placement.box;
    const oldWorld = multiply(slot.parentTransform, nodeTransform(n));
    if (placement.resizeSurface) {
      // Populated surface frames are sized in the asset description before
      // instantiation; leaf masks can resize without touching artwork children.
      if (!n.children?.length) { n.width = b.w; n.height = b.h; }
    } else {
      const scale = Math.min(b.w / n.width, b.h / n.height);
      if (!n.rescale || !Number.isFinite(scale) || scale <= 0) throw Error(`无法缩放固定模块 ${n.name}`);
      n.rescale(scale);
    }
    restorePoses(slot.ancestors);
    n.relativeTransform = multiply(inverse(slot.parentTransform), placement.keepOrientation
      ? [[oldWorld[0][0], oldWorld[0][1], b.x], [oldWorld[1][0], oldWorld[1][1], b.y]]
      : [[1, 0, b.x], [0, 1, b.y]]);
  }
}

// Native layout preserves exact typography, CTA, corner styles and grouping.
// Only semantic Hero viewports are replaced, each by one uniform input subtree.
export async function buildLayoutAsset(v: VirtualNode, ctx: ThemeContext, build: Build): Promise<MGNode> {
  const template = packagedLayout(v.layoutAssetKey || "");
  if ((v.width !== undefined && Math.abs(template.width - v.width) > .01) ||
      (v.height !== undefined && Math.abs(template.height - v.height) > .01)) {
    throw Error(`资源位「${v.name}」内置布局尺寸与规格不一致`);
  }
  const filteredTemplate = v.omitAssetChildren?.length
    ? { ...template, children: template.children?.filter(n => !v.omitAssetChildren!.includes(n.name)) }
    : template;
  const outputTemplate = v.cornerRadius === undefined ? filteredTemplate : {
    ...filteredTemplate, props: { ...filteredTemplate.props, cornerRadius: v.cornerRadius,
      topLeftRadius: v.cornerRadius, topRightRadius: v.cornerRadius,
      bottomLeftRadius: v.cornerRadius, bottomRightRadius: v.cornerRadius },
  };
  function surfaceSizes(data: import("./asset-schema").AssetNode, insideReplacement = false): import("./asset-schema").AssetNode {
    const replacement = !insideReplacement && v.assetReplacements?.find(r => r.targetName === data.name);
    if (replacement) data = { ...replacement.asset, transform: data.transform };
    const surface = v.assetPlacements?.find(p => p.resizeSurface && p.targetName === data.name);
    return { ...data, ...(surface ? { width: surface.box.w, height: surface.box.h } : {}),
      ...(data.children ? { children: data.children.map(child => surfaceSizes(child, insideReplacement || !!replacement)) } : {}) };
  }
  const result = await instantiateAsset((v.assetPlacements?.length || v.assetReplacements?.length) ? surfaceSizes(outputTemplate) : outputTemplate, ctx);
  result.name = v.name;
  result.constraints = { horizontal: "START", vertical: "START" };
  const slots: HeroSlot[] = [];
  function collect(parent: MGNode, transform: Transform, ancestors: Pose[]): void {
    (parent.children || []).forEach((node, index) => {
      if (node.name.trim().toLowerCase() === "@hero") {
        slots.push({ parent, parentTransform: transform, node, index, ancestors });
      } else collect(node, multiply(transform, nodeTransform(node)), [...ancestors, { node, transform: nodeTransform(node) }]);
    });
  }
  // The template frame's page position is deliberately excluded.
  collect(result, IDENTITY, [{ node: result, transform: nodeTransform(result) }]);
  try {
    placeNativeModules(result, v);
    if (v.popupTheme) {
      // Older packaged layouts used @bg for this decoration placeholder. Only
      // migrate the output clone; reference assets/source designs stay intact.
      if (!COUPON_POPUP_IDS.includes(v.layoutAssetKey!)) {
        const visual = namedSlot(result, "@visual-area").node;
        const oldBackgrounds = (visual.children || []).filter(n => n.name === "@bg");
        if (!(visual.children || []).some(n => n.name === "@decor") && oldBackgrounds.length === 1) oldBackgrounds[0].name = "@decor";
      }
      result.setPluginData?.("packaged-layout-key", v.layoutAssetKey!);
      setPopupTheme(result, ctx.popupTheme || fallbackPopupTheme());
    }
    if (v.backgroundRole === "theme-palette") setThemeSurface(result, (ctx.themeColor || fallbackThemeColor()).id);
    else if (v.backgroundRole === "white") result.fills = [{ type: "SOLID", color: { r: 1, g: 1, b: 1, a: 1 } }];
    if (v.assetBindings?.length) {
      await bindThemeRegions(result, v, ctx, build);
      if (v.mirrorHero === undefined) {
        result.setPluginData?.("packaged-layout-key", v.layoutAssetKey!);
        ctx.diagnostics.push(`资源位「${v.name}」：源主题整体适配，使用内置蒙版、券组、文案和CTA`);
        return result;
      }
    }
    if (slots.length && !ctx.groupNodes["@hero"]) throw Error("缺少输入主体 @hero");
    for (const slot of slots) {
      if (!slot.parent.insertChild || !slot.node.remove) throw Error("当前宿主不支持资源位主体替换");
      const target = transformedBox(slot.node, multiply(slot.parentTransform, nodeTransform(slot.node)));
      const source = compositionBounds(ctx.groupNodes["@hero"]);
      if (![source.w, source.h, target.w, target.h].every(n => Number.isFinite(n) && n > 0)) {
        throw Error("资源位主体边界非法");
      }
      const heroSpec = referenceHero(ctx, v.layoutAssetKey!, { x: 0, y: 0, w: target.w, h: target.h });
      const scale = heroSpec.contentTransform!.scale;
      const hero = await build(heroSpec, ctx);
      hero.constraints = { horizontal: "START", vertical: "START" };
      if (slot.node.layoutPositioning !== undefined) hero.layoutPositioning = slot.node.layoutPositioning;
      const targetTransform: Transform = v.mirrorHero
        ? [[-1, 0, target.x + target.w], [0, 1, target.y]]
        : [[1, 0, target.x], [0, 1, target.y]];
      // A native Group may re-bound itself around an incoming page-positioned
      // node. Position the new viewport over its final WORLD box first; adding
      // a node still at page (0,0) moved XP's wrapper from y=5 to y=-8270.
      const rootWorld = result.absoluteTransform || nodeTransform(result);
      const currentParent = hero.parent;
      const currentParentWorld = currentParent && currentParent.type !== "PAGE"
        ? currentParent.absoluteTransform || nodeTransform(currentParent) : IDENTITY;
      hero.relativeTransform = multiply(inverse(currentParentWorld), multiply(rootWorld, targetTransform));
      slot.parent.insertChild(slot.index, hero);
      restorePoses(slot.ancestors);
      // Cancel inherited rotation/flip/scale from a layout wrapper, preserving
      // the input Hero orientation in the final frame. Never resize a parent.
      const localTransform = multiply(inverse(slot.parentTransform), targetTransform);
      hero.relativeTransform = localTransform;
      hero.setPluginData?.("layout-hero-binding", JSON.stringify({ sourceNodeId: ctx.sourceNodeId,
        slotNodeId: slot.node.id, target, scale, transform: heroSpec.contentTransform }));
      slot.node.remove();
      // Removing the old child may cause one more Group bounds update.
      restorePoses(slot.ancestors);
      hero.relativeTransform = localTransform;
      const liveParent = slot.ancestors.slice(1).reduce((t, pose) => multiply(t, nodeTransform(pose.node)), IDENTITY);
      const placed = transformedBox(hero, multiply(liveParent, nodeTransform(hero)));
      if ((["x", "y", "w", "h"] as const).some(key => Math.abs(placed[key] - target[key]) > 1)) {
        throw Error(`资源位「${v.name}」主体位置在插入后发生漂移`);
      }
      ctx.diagnostics.push(`资源位「${v.name}」主体组合：整体等比 ×${scale.toFixed(5)}，应用参考位移${v.mirrorHero ? "，完整组合左右翻转" : ""}`);
    }
    result.setPluginData?.("packaged-layout-key", v.layoutAssetKey!);
    ctx.diagnostics.push(`资源位「${v.name}」：使用内置底色、可编辑文案和固定模块${slots.length ? "" : "；本资源位无Hero"}`);
    return result;
  } catch (error) {
    result.remove?.();
    throw error;
  }
}
