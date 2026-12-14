import type { MGNode, Transform } from "../types/mg";
import type { ThemeContext } from "./types";
import { IDENTITY, multiply, nodeTransform, transformedBox } from "./decoration-layout";

export const VEHICLE_KEY = "@hero-vehicles";
export const VEHICLE_ONLY_SLOTS = ["address-710x110", "hitch-xp-710x150", "pulldown-small-347x200"];
const names = new Set(["@vehicles", "vehicles", "@vehicle", "vehicle", "@hero-vehicles", "车辆组合", "二轮＋四轮", "二轮+四轮", "鲜花-车"]);
export type VehicleResolution = { kind: "source"; node: MGNode; transform: Transform }
  | { kind: "fallback"; reason: string };

function artwork(node: MGNode): boolean {
  if (node.isVisible === false || node.opacity === 0 || node.removed || node.isMask || node.type === "TEXT") return false;
  if (node.children?.length) return node.children.some(artwork);
  return !["FRAME", "GROUP"].includes(node.type) || !!node.fills?.length;
}

function priority(name: string): number {
  const normalized = name.trim().toLowerCase();
  if (names.has(normalized)) return 2;
  if (/标题|文案|文字|说明|按钮|背景|装饰|阴影|logo/.test(normalized)) return 0;
  return /车/.test(normalized) || /(?:^|[^a-z])(vehicles?|cars?|scooters?|bikes?)(?:$|[^a-z])/.test(normalized) ? 1 : 0;
}

// Read the independently grouped vehicle artwork, never split pixels or guess
// roles from a layer's aspect ratio/order. Legacy template naming is supported.
export function sourceVehicles(ctx: ThemeContext): VehicleResolution {
  const hero = ctx.groupNodes["@hero"];
  if (!hero) throw Error("输入开屏缺少 @hero 主体分组");
  delete ctx.groupNodes[VEHICLE_KEY];
  delete ctx.groupTransforms[VEHICLE_KEY];
  const matches: { node: MGNode; transform: Transform; priority: number; ancestors: MGNode[] }[] = [];
  function walk(parent: MGNode, parentTransform: Transform, ancestors: MGNode[]) {
    // A separately named image inside a mask chain cannot be extracted alone.
    if (parent.children?.some(n => n.isMask && n.isVisible !== false)) return;
    for (const node of parent.children || []) {
      if (node.isVisible === false || node.opacity === 0 || node.removed || node.isMask || node.type === "TEXT") continue;
      const transform = multiply(parentTransform, nodeTransform(node));
      const rank = priority(node.name);
      if (rank && artwork(node)) matches.push({ node, transform, priority: rank, ancestors });
      // Explicit vehicle wrappers own their nested pieces. A loose name must
      // not hide a more specific explicitly named descendant.
      if (rank !== 2) walk(node, transform, [...ancestors, node]);
    }
  }
  walk(hero, ctx.groupTransforms["@hero"] || IDENTITY, []);
  const best = Math.max(0, ...matches.map(m => m.priority));
  const candidates = matches.filter(m => m.priority === best)
    .filter(m => !matches.some(parent => parent.priority === best && m.ancestors.includes(parent.node)));
  if (candidates.length !== 1) return { kind: "fallback", reason: candidates.length
    ? "输入主体中有多个车辆候选，无法唯一判断，已使用内置默认车辆图"
    : "输入主体中未找到可独立使用的车辆素材，已使用内置默认车辆图" };
  const match = candidates[0], b = transformedBox(match.node, match.transform);
  if (![b.x, b.y, b.w, b.h].every(Number.isFinite) || b.w <= 0 || b.h <= 0 || match.node.isMask) {
    return { kind: "fallback", reason: "输入车辆素材边界无效，已使用内置默认车辆图" };
  }
  ctx.groupNodes[VEHICLE_KEY] = match.node;
  ctx.groupTransforms[VEHICLE_KEY] = match.transform;
  return { kind: "source", node: match.node, transform: match.transform };
}
