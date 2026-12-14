import { hostOperation, GenerationStopped } from "./generation-runtime";
import captured from "../../assets/packaged/fixed-bundle.json";
import type { AssetNode, FixedBundle } from "./asset-schema";
import type { MGNode, MG } from "../types/mg";
import type { ImageTiming, ThemeContext } from "./types";
import { base64ToBytes } from "./asset-loader";
import { inflateSync, strFromU8 } from "fflate/browser";
declare const mg: MG;
// Production bundles embed the compact JSON as short string chunks. Parse the
// large asset tree only when a packaged layout is actually generated; eagerly
// creating that object during plugin startup can overwhelm the host sandbox.
const capturedValue = captured as unknown as FixedBundle | string[] | (() => string);
let parsedBundle: FixedBundle | null = null;
function bundle(): FixedBundle {
  if (!parsedBundle) {
    const value = typeof capturedValue === "function" ? capturedValue() : capturedValue;
    parsedBundle = Array.isArray(value) ? JSON.parse(value.join("")) as FixedBundle
      : typeof value === "string" && value.startsWith("deflate:")
        ? JSON.parse(strFromU8(inflateSync(base64ToBytes(value.slice(8))))) as FixedBundle
        : typeof value === "string" ? JSON.parse(value) as FixedBundle : value;
  }
  return parsedBundle;
}
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const imageRefs = new Map<string, string>();
const loadedFonts = new Set<string>();
const clock = () => typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : Date.now();
const CACHE_WAIT_MS = 3000;
function recordImageTiming(ctx: ThemeContext, phase: ImageTiming["phase"], path: string, assetKey: string, started: number) {
  (ctx.imageTimings ||= []).push({ slot: ctx.runtime?.slot || path.split("/")[0], path, assetKey, phase,
    elapsedMs: Math.max(0, clock() - started) });
}
function imageStorageKey(assetKey: string): string | null {
  const documentId = mg.documentId ?? mg.document.id;
  return documentId === undefined || documentId === null ? null
    : `resource-slot-v2:fixed-image:${documentId}:${bundle().version}:${assetKey}`;
}
async function settleWithin<T>(pending: Promise<T>, timeoutMs: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(pending).catch(() => null),
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), timeoutMs); }),
    ]);
  } finally { if (timer !== undefined) clearTimeout(timer); }
}
function sameBytes(actual: Uint8Array, expected: Uint8Array): boolean {
  if (!actual || actual.length !== expected.length) return false;
  for (let i = 0; i < actual.length; i++) if (actual[i] !== expected[i]) return false;
  return true;
}
function priorOutputImageHrefs(assetKey: string): string[] {
  const names = new Set<string>();
  const visitAsset = (node: AssetNode) => {
    if (Object.values(node.props).some(value => Array.isArray(value) &&
      value.some((paint: any) => paint?.imageRef === `embedded:${assetKey}`))) names.add(node.name);
    for (const child of node.children || []) visitAsset(child);
  };
  for (const layout of Object.values(bundle().layouts)) visitAsset(layout);
  const hrefs = new Set<string>();
  const visitOutput = (node: MGNode) => {
    if (names.has(node.name)) {
      for (const paint of [...(node.fills || []), ...(node.strokes || [])]) {
        if (paint.type === "IMAGE" && paint.imageRef) hrefs.add(paint.imageRef);
      }
    }
    for (const child of node.children || []) visitOutput(child);
  };
  for (const root of mg.document.currentPage.children || []) {
    if (root.getPluginData?.("packaged-asset-version") !== bundle().version ||
        !root.getPluginData?.("packaged-layout-key")) continue;
    visitOutput(root);
  }
  return [...hrefs];
}
async function saveImageHref(assetKey: string, href: string, byteLength: number): Promise<void> {
  const storageKey = imageStorageKey(assetKey);
  if (!storageKey || !mg.clientStorage || !mg.getImageByHref) return;
  try { await settleWithin(mg.clientStorage.setAsync(storageKey, { href, byteLength }), CACHE_WAIT_MS); }
  catch { /* A storage failure must not invalidate the created image. */ }
}
async function cachedImageHref(ctx: ThemeContext, path: string, assetKey: string, expected: Uint8Array): Promise<string | null> {
  const storageKey = imageStorageKey(assetKey);
  if (!mg.getImageByHref) return null;
  let cached: unknown;
  if (storageKey && mg.clientStorage) {
    const lookupStarted = clock();
    try { cached = await settleWithin(mg.clientStorage.getAsync(storageKey), CACHE_WAIT_MS); }
    catch { /* Try generated output nodes when local storage is unavailable. */ }
    finally { recordImageTiming(ctx, "lookup", path, assetKey, lookupStarted); }
  }
  const validate = async (href: string): Promise<boolean> => {
    try {
      const image = mg.getImageByHref!(href);
      if (!image?.getBytesAsync) return false;
      const validateStarted = clock();
      const bytes = await hostOperation(ctx.runtime, `校验固定图片缓存：${path} / ${assetKey}`,
        () => settleWithin(image.getBytesAsync(), CACHE_WAIT_MS));
      recordImageTiming(ctx, "validate", path, assetKey, validateStarted);
      return !!bytes && sameBytes(bytes, expected);
    } catch (error) {
      if (error instanceof GenerationStopped) throw error;
      return false;
    }
  };
  const storedHref = cached && typeof cached === "object" && typeof (cached as any).href === "string" &&
    (cached as any).byteLength === expected.length ? (cached as any).href as string : "";
  if (storedHref && await validate(storedHref)) return storedHref;
  for (const href of priorOutputImageHrefs(assetKey)) {
    if (href !== storedHref && await validate(href)) {
      await saveImageHref(assetKey, href, expected.length);
      return href;
    }
  }
  return null;
}

export function packagedLayout(key: string): AssetNode {
  const data = bundle().layouts[key];
  if (!data) throw Error(`插件内置布局缺失：${key}，请重新安装完整插件包`);
  // User-confirmed common spec (2026-11-21). Change the viewport only;
  // preserve captured child geometry and the historical asset/batch key.
  if (key === "home-pulldown-521x626-4") return { ...data, height: 624, name: "主端首页-下拉banner__521x624" };
  return data;
}

export function packagedModule(key: string): FixedBundle["modules"][string] {
  const data = bundle().modules[key];
  if (!data) throw Error(`插件内置固定模组缺失：${key}，请重新安装完整插件包`);
  return data;
}

async function resolvedPaints(paints: any[], ctx: ThemeContext, path: string): Promise<any[]> {
  const result = copy(paints);
  for (const paint of result) {
    if (paint.type === "REFERENCE") throw Error("内置资源不能引用设计文件中的样式");
    if (paint.type !== "IMAGE") continue;
    if (!paint.imageRef?.startsWith("embedded:")) throw Error("内置图片仍引用外部设计文件");
    const key = paint.imageRef.slice("embedded:".length);
    const cacheKey = `${mg.documentId ?? mg.document.id ?? mg.document.currentPage.id}:${key}`;
    if (!imageRefs.has(cacheKey)) {
      const encoded = bundle().images[key];
      if (!encoded) throw Error(`内置图片缺失：${key}`);
      const decodeStarted = clock();
      const bytes = base64ToBytes(encoded);
      recordImageTiming(ctx, "decode", path, key, decodeStarted);
      let href = await cachedImageHref(ctx, path, key, bytes);
      if (!href) {
        const image = await hostOperation(ctx.runtime, `导入固定图片：${path} / ${key}`,
          async () => {
            const createStarted = clock();
            try { return await mg.createImage(bytes); }
            finally { recordImageTiming(ctx, "create", path, key, createStarted); }
          }, `image:${cacheKey}`);
        href = image.href;
        await saveImageHref(key, href, bytes.length);
      }
      imageRefs.set(cacheKey, href);
    }
    paint.imageRef = imageRefs.get(cacheKey);
  }
  return result;
}

async function loadTextFonts(data: AssetNode, ctx: ThemeContext): Promise<void> {
  for (const segment of data.textStyles || []) {
    const font = segment.textStyle.fontName;
    if (!font?.family || !font.style) throw Error(`内置文案字体数据缺失：${data.name}`);
    const key = JSON.stringify(font);
    if (!loadedFonts.has(key)) {
      ctx.onStage?.(`正在加载固定文案字体：${font.family} / ${font.style}`);
      try { if (await hostOperation(ctx.runtime, `加载固定字体：${font.family} / ${font.style}`, () => mg.loadFontAsync(font), `font:${key}`) === false) throw Error("字体加载返回false"); }
      catch (error) { if (error instanceof GenerationStopped) throw error; throw Error(`固定文案所需字体不可用：${font.family} / ${font.style}`); }
      loadedFonts.add(key);
      ctx.onStage?.(`正在加载固定文案字体：${font.family} / ${font.style}`, "success");
    }
  }
}

async function applyText(node: any, data: AssetNode, ctx: ThemeContext, path: string): Promise<void> {
  await ctx.runtime?.checkpoint(`写入固定文字：${path}`);
  node.textAutoResize = "NONE";
  node.characters = data.props.characters || "";
  for (const segment of data.textStyles || []) {
    if (segment.start < 0 || segment.end > node.characters.length || segment.end < segment.start) throw Error(`内置文案分段非法：${data.name}`);
    if (segment.start === segment.end) continue;
    const style = segment.textStyle, font = style.fontName;
    const start = segment.start, end = segment.end;
    if (style.textDecoration && style.textDecoration !== "NONE") node.setRangeTextDecoration(start, end, style.textDecoration);
    if (style.textCase && style.textCase !== "ORIGINAL") node.setRangeTextCase(start, end, style.textCase);
    // Establish the intended size before installing the font, so its initial
    // glyph layout uses the captured size rather than the new node's default.
    // Native visual verification is still required for variable-font rendering.
    await ctx.runtime?.checkpoint(`设置字号：${path} / ${style.fontSize}`);
    node.setRangeFontSize(start, end, style.fontSize);
    await ctx.runtime?.checkpoint(`应用字体：${path} / ${font.family} / ${font.style}`);
    node.setRangeFontName(start, end, copy(font));
    await ctx.runtime?.checkpoint(`设置文字样式：${path}`);
    if (style.letterSpacing !== undefined) node.setRangeLetterSpacing(start, end, copy(style.letterSpacing));
    if (style.lineHeight !== undefined) node.setRangeLineHeight(start, end, copy(style.lineHeight));
    node.setRangeFills(start, end, await resolvedPaints(segment.fills || [], ctx, path));
  }
  for (const list of data.listStyles || []) {
    if (list.type === "NONE") continue;
    if (!node.setRangeListStyle) throw Error("当前宿主不支持内置文字列表");
    if (list.level !== 0) throw Error("内置文案包含当前宿主无法重建的嵌套列表");
    node.setRangeListStyle(list.start, list.end, list.type);
  }
  // Variable-font headlines and explicitly opted-in source point text must stay on one line.
  // Converting them to a fixed box activates wrapping/justification and can
  // overflow into the subtitle. Their enclosing fixed module does not resize.
  if (nativeSingleLine(data)) {
    node.textAutoResize = "WIDTH_AND_HEIGHT";
  } else {
    node.textAutoResize = "NONE";
    node.width = data.width;
    node.height = data.height;
  }
  if (node.hasMissingFont === true) throw Error(`内置文案字体未能正确加载：${data.name}`);
  if (Array.isArray(node.textStyles)) {
    for (const expected of data.textStyles || []) {
      if (expected.start === expected.end) continue;
      const spans = node.textStyles.filter((s: any) => s.start < expected.end && s.end > expected.start);
      if (!spans.length || spans.some((span: any) => span.textStyle.fontName?.family !== expected.textStyle.fontName.family ||
          span.textStyle.fontName?.style !== expected.textStyle.fontName.style ||
          !Number.isFinite(span.textStyle.fontSize) ||
          Math.abs(span.textStyle.fontSize - expected.textStyle.fontSize) > .01)) {
        throw Error(`内置文字字体或字号未生效：${data.name}，需要${expected.textStyle.fontName.family}/${expected.textStyle.fontName.style}/${expected.textStyle.fontSize}，实际${JSON.stringify(spans.map((s: any) => ({ font: s.textStyle.fontName, size: s.textStyle.fontSize })))}`);
      }
    }
  }
}

function nativeSingleLine(data: AssetNode): boolean {
  return data.type === "TEXT" && data.props.textAutoResize === "WIDTH_AND_HEIGHT" &&
    (data.textSizing === "native-single-line" && !/[\r\n]/.test(data.props.characters || "") ||
      !!data.textStyles?.some(segment => /\bVF\b/.test(segment.textStyle.fontName?.family || "")));
}

// Rebuild editable geometry and styles using bundled values, without external
// templates or components. A prior output's image href is usable only after
// its bytes match the bundled image exactly.
export async function instantiateAsset(data: AssetNode, ctx: ThemeContext): Promise<MGNode> {
  ctx.onStage?.(`正在重建固定布局：${data.name}`);
  const created: MGNode[] = [];
  const page = mg.document.currentPage;
  const savedSelection = [...(page.selection || [])];
  page.selection = [];
  const stage = mg.createFrame([]);
  ctx.runtime?.track(stage);
  stage.name = "固定资源临时构建区";
  stage.fills = []; stage.clipsContent = false;
  const placements: { node: MGNode; parent: MGNode; transform: MGNode["relativeTransform"] }[] = [];
  const masks: { node: MGNode; source: AssetNode }[] = [];
  const maskGroups = new Set<MGNode>();
  async function build(source: AssetNode, parent: MGNode, path = source.name): Promise<MGNode> {
    await ctx.runtime?.checkpoint(`创建固定图层：${path}`);
    if (source.type === "TEXT") await loadTextFonts(source, ctx);
    let node: MGNode;
    if (source.svg) {
      if (!mg.createNodeFromSvgAsync) throw Error("当前宿主不支持内置矢量资源");
      if (!source.svgPlacement) throw Error("内置矢量缺少原始视口变换");
      node = mg.createFrame([]);
    } else {
      switch (source.type) {
        case "FRAME": case "GROUP": case "COMPONENT": case "INSTANCE": node = mg.createFrame([]); break;
        case "RECTANGLE": node = mg.createRectangle(); break;
        case "TEXT": node = mg.createText(); break;
        case "ELLIPSE": node = mg.createEllipse(); break;
        case "PEN":
          if (!mg.createPen) throw Error("当前宿主不支持内置矢量路径");
          node = mg.createPen(); break;
        case "LINE":
          if (!mg.createLine) throw Error("当前宿主不支持内置线段");
          node = mg.createLine(); break;
        case "POLYGON":
          if (!mg.createPolygon) throw Error("当前宿主不支持内置多边形");
          node = mg.createPolygon(); break;
        case "STAR":
          if (!mg.createStar) throw Error("当前宿主不支持内置星形");
          node = mg.createStar(); break;
        default: throw Error(`内置资源类型未支持：${source.type}`);
      }
    }
    created.push(node); ctx.runtime?.track(node);
    parent.appendChild(node);
    placements.push({ node, parent, transform: copy(source.transform) });
    const target = node as any;
    node.name = source.name;
    if (["FRAME", "GROUP", "COMPONENT", "INSTANCE"].includes(source.type) || source.svg) {
      node.clipsContent = false;
      target.flexMode = "NONE";
      target.mainAxisSizingMode = "FIXED";
      target.crossAxisSizingMode = "FIXED";
    }
    if (source.penPaths) target.penPaths = copy(source.penPaths);
    if (source.type === "TEXT") target.textAutoResize = "NONE";
    // Size before inserting children. Never squash a populated native subtree.
    if (Math.abs(node.width - source.width) > .0001) node.width = source.width;
    if (source.type !== "LINE" && Math.abs(node.height - source.height) > .0001) node.height = source.height;
    node.fills = [];
    // Native getters expose mask defaults even on ordinary layers, but the
    // setters reject those properties until the layer is actually a mask.
    const deferred = new Set(["characters", "textAutoResize", "flexMode", "mainAxisSizingMode", "crossAxisSizingMode",
      "isMask", "isMaskOutline", "isMaskVisible"]);
    for (const [key, value] of Object.entries(source.props)) {
      if (deferred.has(key)) continue;
      const prepared = key === "fills" || key === "strokes" ? await resolvedPaints(value, ctx, path) : copy(value);
      const imageKeys = (key === "fills" || key === "strokes") && Array.isArray(value)
        ? value.filter((paint: any) => paint?.type === "IMAGE" && paint.imageRef?.startsWith("embedded:"))
          .map((paint: any) => paint.imageRef.slice("embedded:".length)) as string[] : [];
      const fillStarted = imageKeys.length ? clock() : 0;
      target[key] = prepared;
      for (const imageKey of imageKeys) recordImageTiming(ctx, "fill", path, imageKey, fillStarted);
      if (key === "fills" || key === "strokes") {
        if (!Array.isArray(target[key]) || target[key].length !== value.length ||
          value.some((paint: any, i: number) => paint.type !== target[key][i]?.type)) throw Error(`内置资源绘制属性未被宿主接受：${source.name} / ${key}`);
      }
    }
    // Apply ranged paints AFTER the node-level base fill, otherwise a mixed
    // color label would be reset/invisible by the ordinary geometry paints.
    if (source.type === "TEXT") await applyText(target, source, ctx, path);
    if (source.svg && source.svgPlacement) {
      const imported = await hostOperation(ctx.runtime, `导入固定矢量：${path}`, () => mg.createNodeFromSvgAsync!(source.svg!), undefined, node => node.remove?.());
      ctx.runtime?.track(imported);
      created.push(imported);
      const placement = source.svgPlacement;
      if (Math.abs(imported.width - placement.width) > .02 || Math.abs(imported.height - placement.height) > .02) {
        throw Error(`内置矢量导入视口不一致：${source.name}`);
      }
      if (source.svgMaskAppearance || source.svgMaskFills?.length) {
        const painted: MGNode[] = [];
        const visit = (n: MGNode) => {
          if (n.children?.length) n.children.forEach(visit);
          else if (n.fills?.length) painted.push(n);
        };
        visit(imported);
        if (painted.length !== 1) throw Error(`内置蒙版的可见填充路径不唯一：${source.name}`);
        const appearance = source.svgMaskAppearance || { fills: source.svgMaskFills };
        for (const [key, value] of Object.entries(appearance)) {
          (painted[0] as any)[key] = key === "fills" || key === "strokes" ? await resolvedPaints(value, ctx, path) : copy(value);
        }
      }
      imported.name = `${source.name}矢量`;
      node.appendChild(imported);
      imported.relativeTransform = copy(placement.transform);
      placements.push({ node: imported, parent: node, transform: copy(placement.transform) });
    }
    for (const childData of source.children || []) {
      const child = await build(childData, node, `${path}/${childData.name}`);
      child.relativeTransform = copy(childData.transform);
    }
    // GROUP/COMPONENT/INSTANCE fixed compositions become transparent editable
    // containers, preserving geometry, effects, clipping and nested mask order.
    // Auto-layout applies after all native children/fonts have been restored.
    // A fixed module is reconstructed at its recorded geometry. Enabling hug
    // sizing here remeasures text and changes padding/container dimensions.
    // Its text, vector paths and child containers remain independently editable.
    if (source.props.isMask) masks.push({ node, source });
    if (nativeSingleLine(source) ? ![node.width, node.height].every(value => Number.isFinite(value) && value > 0) :
        Math.abs(node.width - source.width) > 1 || Math.abs(node.height - source.height) > 1) {
      throw Error(`内置资源重建尺寸不一致：${source.name}，${node.width}×${node.height}，预期${source.width}×${source.height}`);
    }
    node.relativeTransform = copy(source.transform);
    return node;
  }
  try {
    const root = await build(data, stage);
    for (let i = 0; i < masks.length; i++) {
      const { node, source } = masks[i];
      await ctx.runtime?.checkpoint(`应用固定蒙版：${data.name} / ${i + 1}`);
      ctx.onStage?.(`正在应用固定蒙版：${data.name}（${i + 1} / ${masks.length}）`);
      // isMask may invoke the host's selection-based mask command. Isolate the
      // target in the staging tree; the input source is never part of selection.
      page.selection = [node];
      node.isMask = true;
      if (!node.isMask) throw Error(`内置蒙版未生效：${node.name}`);
      for (const key of ["isMaskOutline", "isMaskVisible"] as const) {
        if (source.props[key] !== undefined) (node as any)[key] = source.props[key];
      }
      page.selection = [];
      const intended = placements.find(p => p.node === node)!.parent;
      let parent = node.parent;
      while (parent && parent !== intended && parent !== stage && !created.includes(parent)) {
        if (parent.type === "GROUP") maskGroups.add(parent);
        parent = parent.parent;
      }
      ctx.sourceGuard?.restore();
      ctx.onStage?.(`正在应用固定蒙版：${data.name}（${i + 1} / ${masks.length}）`, "success");
    }
    // Restore captured parents/order if a mask setter added automatic groups.
    // This only reparents the newly allocated asset nodes, never input layers.
    for (const placement of placements) {
      placement.parent.appendChild(placement.node);
      if (placement.transform) placement.node.relativeTransform = copy(placement.transform);
    }
    for (const group of maskGroups) if (!group.removed && !group.children?.length) group.remove?.();
    (ctx.runtime?.staging || page).appendChild(root);
    root.relativeTransform = copy(data.transform);
    root.setPluginData?.("packaged-asset-version", bundle().version);
    ctx.diagnostics.push(`内置资源「${data.name}」：从插件数据重建，可编辑；无模板文件依赖`);
    ctx.onStage?.(`正在重建固定布局：${data.name}`, "success");
    return root;
  } catch (error) {
    ctx.sourceGuard?.restore();
    for (const node of created.reverse()) if (!node.removed) { try { node.remove?.(); } catch { /* parent may already have been removed */ } }
    throw error;
  } finally {
    try { ctx.sourceGuard?.restore(); }
    finally {
      if (!stage.removed) stage.remove?.();
      page.selection = savedSelection.filter(node => !node.removed);
    }
  }
}
