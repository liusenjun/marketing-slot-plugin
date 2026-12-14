import type { MGNode, Transform } from "../types/mg";
import type { AssetNode, FixedBundle } from "../core/asset-schema";
import { appearanceProperties, autoLayoutProperties } from "../core/asset-schema";
import { compositionBounds, nodeTransform } from "../core/decoration-layout";

// DEVELOPMENT ONLY. This file is not imported by the production entry point.
// IDs are extraction provenance, never production dependencies.
const layouts = [
  ["home-pulldown-347x416", "126:5955"], ["delivery-pulldown-346x416", "126:5975"],
  ["home-pulldown-521x626-4", "126:5995"], ["pulldown-small-347x200", "126:6263"],
  ["hitch-xp-710x150", "126:6405"], ["hitch-home-350x415", "126:6428"],
  ["ride-main-a1-1065x162", "126:6449"], ["popup-three-coupons-884x1178", "126:5613"],
  ["ride-post-trip-popup-884x1178", "126:5784"],
] as const;

type Native = MGNode & Record<string, any>;
declare const mg: any;
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));

function bytes64(bytes: Uint8Array): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let result = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = bytes[i + 1], c = bytes[i + 2];
    result += chars[a >> 2] + chars[((a & 3) << 4) | ((b || 0) >> 4)] +
      (i + 1 < bytes.length ? chars[((b & 15) << 2) | ((c || 0) >> 6)] : "=") +
      (i + 2 < bytes.length ? chars[c & 63] : "=");
  }
  return result;
}

function resource(id: string): Native {
  const node = mg.getNodeById(id);
  if (!node || node.removed) throw Error(`开发采集缺少资源节点 ${id}，请打开营销延展规则资源包`);
  return node;
}

export async function captureFixedAssets(progress: (message: string) => void, options?: {
  layouts: readonly (readonly [string, string])[];
  exclusions: (key: string) => string[];
}): Promise<FixedBundle> {
  const bundle: FixedBundle = { schemaVersion: 1, version: "fixed-assets-r22", images: {}, modules: {}, layouts: {} };
  const imageKeys = new Map<string, string>();
  async function paints(value: any): Promise<any> {
    const result = copy(value);
    async function walk(item: any): Promise<void> {
      if (!item || typeof item !== "object") return;
      for (const key of Object.keys(item)) if (/StyleId$|VariableId$/.test(key) || key === "boundVariables" || key === "id") delete item[key];
      if (item.type === "REFERENCE") throw Error("固定资源包含未解析样式引用，无法独立固化");
      if (item.type === "IMAGE" && item.imageRef) {
        const href = item.imageRef;
        if (!imageKeys.has(href)) {
          const key = `image-${imageKeys.size + 1}`;
          const bytes = await mg.getImageByHref(href).getBytesAsync();
          if (!bytes.length) throw Error("固定资源图片为空");
          bundle.images[key] = bytes64(bytes); imageKeys.set(href, key);
        }
        item.imageRef = `embedded:${imageKeys.get(href)}`;
      }
      for (const child of Object.values(item)) if (child && typeof child === "object") await walk(child);
    }
    await walk(result); return result;
  }
  async function snapshot(node: Native, excluded: Set<string>): Promise<AssetNode> {
    const result: AssetNode = { type: node.type, name: node.name, width: node.width, height: node.height,
      transform: copy(nodeTransform(node)), props: {} };
    if (![result.width, result.height, ...result.transform.flat()].every(Number.isFinite)) throw Error(`非法几何：${node.name}`);
    if (excluded.has(node.name.trim().toLowerCase())) {
      // Theme placeholders carry geometry only; no reference artwork/images.
      result.type = "FRAME";
      result.props = { fills: [], clipsContent: node.clipsContent ?? true };
      if (node.layoutPositioning) result.props.layoutPositioning = node.layoutPositioning;
      return result;
    }
    for (const key of [...appearanceProperties, ...autoLayoutProperties]) {
      if (node.type === "GROUP" && (autoLayoutProperties as readonly string[]).includes(key)) continue;
      const value = node[key];
      if (value !== undefined && typeof value !== "symbol" && typeof value !== "function") {
        result.props[key] = key === "fills" || key === "strokes" ? await paints(value) : copy(value);
      }
    }
    if (node.type === "GROUP") result.props.clipsContent = false;
    if (node.type === "TEXT") {
      result.props.characters = node.characters;
      result.props.textAutoResize = node.textAutoResize;
      result.textStyles = [];
      for (const segment of node.textStyles || []) {
        result.textStyles.push({ start: segment.start, end: segment.end,
          textStyle: copy(segment.textStyle), fills: await paints(segment.fills) });
      }
      if (node.characters && !result.textStyles.length) throw Error(`文字「${node.name}」未取得原生分段样式`);
      result.listStyles = copy(node.listStyles || []);
    } else if (node.type === "PEN") {
      const paths = node.penPaths;
      result.penPaths = copy(Array.isArray(paths) ? paths : [paths]);
      if (!result.penPaths?.length || result.penPaths.some(p => typeof p?.data !== "string")) throw Error(`矢量「${node.name}」缺少完整路径`);
    } else if (!["FRAME", "GROUP", "COMPONENT", "INSTANCE", "RECTANGLE", "ELLIPSE", "LINE", "POLYGON", "STAR"].includes(node.type)) {
      const exported = await node.exportAsync!({ format: "SVG" });
      const raw = typeof exported === "string" ? exported : decodeURIComponent(Array.from(exported,
        byte => `%${byte.toString(16).padStart(2, "0")}`).join(""));
      if (!raw.includes("<svg")) throw Error(`不支持固化的节点类型 ${node.type}：${node.name}`);
      if (/(?:href|src)=["'](?:https?:|\/)/.test(raw)) throw Error(`矢量「${node.name}」仍有外部资源引用`);
      result.svg = raw;
      if (node.isMask && node.isMaskVisible) {
        result.svgMaskAppearance = {};
        for (const key of ["fills", "strokes", "strokeWeight", "strokeAlign", "strokeCap", "strokeJoin", "strokeStyle", "strokeDashes", "effects", "opacity", "blendMode"]) {
          if (node[key] !== undefined) result.svgMaskAppearance[key] = key === "fills" || key === "strokes" ? await paints(node[key]) : copy(node[key]);
        }
      }
      const render = node.absoluteRenderBounds;
      const world = node.absoluteTransform;
      const width = Number(raw.match(/<svg[^>]*\bwidth="([\d.]+)"/)?.[1]);
      const height = Number(raw.match(/<svg[^>]*\bheight="([\d.]+)"/)?.[1]);
      if (!render || !world || !width || !height) throw Error(`矢量「${node.name}」缺少精确渲染视口`);
      const [[a, b, x], [c, d, y]] = world, determinant = a * d - b * c;
      if (Math.abs(determinant) < 1e-9) throw Error(`矢量「${node.name}」变换不可逆`);
      result.svgPlacement = { width, height, transform: [[d / determinant, -b / determinant,
        (d * (render.x - x) - b * (render.y - y)) / determinant], [-c / determinant, a / determinant,
        (-c * (render.x - x) + a * (render.y - y)) / determinant]] };
      // SVG owns its geometry/paints/effects; do not apply those a second time.
      result.props = Object.fromEntries(Object.entries(result.props).filter(([key]) =>
        ["constraints", "layoutPositioning", "alignSelf", "flexGrow", "isMask", "isMaskOutline", "isMaskVisible", "isVisible"].includes(key)));
      return result;
    }
    if (node.children?.length) {
      result.children = [];
      for (const child of node.children) result.children.push(await snapshot(child as Native, excluded));
    }
    return result;
  }
  if (!options) {
  const template = resource("126:5195");
  const ctas: Native[] = [];
  function findCTA(node: Native): void {
    if (node.name.trim().toLowerCase() === "@cta") { ctas.push(node); return; }
    for (const child of node.children || []) findCTA(child as Native);
  }
  findCTA(template);
  if (ctas.length !== 1) throw Error(`微信模板中 @cta 数量为 ${ctas.length}，需要唯一模组`);
  const cta = ctas[0];
  const legacy = cta.width === 420 && cta.height === 336 && !(cta.fills || []).length;
  const bounds = legacy ? compositionBounds(cta) : { x: 0, y: 0, w: cta.width, h: cta.height };
  const root = await snapshot(cta, new Set()); root.transform = [[1, 0, 0], [0, 1, 0]];
  bundle.modules["wechat-claim-order"] = { root, bounds };
  progress("微信固定 CTA 已采集");
  }
  for (const [key, id] of options?.layouts || layouts) {
    const roles = new Set(options ? options.exclusions(key) : key.includes("popup") ? ["@hero", "@bg", "@title", "@logo"] : ["@hero"]);
    const data = await snapshot(resource(id), roles);
    data.transform = [[1, 0, 0], [0, 1, 0]] as Transform;
    bundle.layouts[key] = data;
    progress(`已采集 ${key}`);
  }
  return bundle;
}
