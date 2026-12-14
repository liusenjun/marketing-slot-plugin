import type { MGNode } from "../types/mg";
import { IDENTITY, multiply, nodeTransform, transformedBox } from "./decoration-layout";
import { canonicalRole, scanSource } from "./source-parser";

export interface IssueTarget { nodeId: string; label: string; path: string }
export interface InputIssue {
  code: string;
  severity: "error" | "warning";
  title: string;
  message: string;
  suggestion: string;
  targets: IssueTarget[];
}
export interface InputReport {
  source: { id: string; name: string; width: number; height: number };
  canGenerate: boolean;
  errors: number;
  warnings: number;
  issues: InputIssue[];
  notes: string[];
  decorGroups: number;
}

const CORE = ["@bg", "@hero", "@title", "@logo", "@slot-bottom-ui", "@slot-bottom-safe-area"];
const isDecor = (role: string) => /^@decor\d*$/.test(role);
const known = (role: string) => CORE.includes(role) || isDecor(role);
const active = (item: { visible?: boolean; isVisible?: boolean; opacity?: number }) =>
  item.visible !== false && item.isVisible !== false && item.opacity !== 0;
const ownsPaint = (node: MGNode): boolean =>
  [...(node.fills || []), ...(node.strokes || [])].some(active) ||
  (node.effects || []).some(active) || (node.type === "TEXT" && !!node.characters?.trim());
const visibleContent = (node: MGNode): boolean => active(node) &&
  (ownsPaint(node) || (node.children || []).some(visibleContent));
const target = (node: MGNode, path: string): IssueTarget => ({ nodeId: node.id, label: node.name, path });
const sameMatrix = (a: number[][], b: number[][]) =>
  a.every((row, y) => row.every((v, x) => Math.abs(v - b[y][x]) < 1e-6));

// Read-only inspection. It never clones, resizes, renames, reparents or writes
// plugin data. Selection and viewport navigation belong to the sandbox only.
export function inspectSource(source: MGNode): InputReport {
  const report: InputReport = {
    source: { id: source.id, name: source.name, width: source.width, height: source.height },
    canGenerate: false, errors: 0, warnings: 0, issues: [], notes: [], decorGroups: 0,
  };
  const add = (code: string, severity: InputIssue["severity"], title: string,
    message: string, suggestion: string, targets = [target(source, source.name)]) => {
    report.issues.push({ code, severity, title, message, suggestion, targets });
  };
  const finish = () => {
    report.errors = report.issues.filter(i => i.severity === "error").length;
    report.warnings = report.issues.length - report.errors;
    report.canGenerate = report.errors === 0;
    return report;
  };
  if (source.type !== "FRAME") {
    add("source-type", "error", "请选择整张源开屏 Frame", "当前选中的是内部图层或其他类型的容器。", "在图层树中选中整张 1242×2688 源开屏。");
    return finish();
  }
  if (![source.width, source.height].every(Number.isFinite) ||
      Math.abs(source.width - 1242) > 1 || Math.abs(source.height - 2688) > 1) {
    add("source-size", "error", "源开屏尺寸不符合规范", `当前尺寸为 ${source.width}×${source.height}，输入要求为 1242×2688。`, "请由设计师检查画布尺寸；两个方向各允许 1px 数值误差。");
    return finish();
  }
  const scan = scanSource(source);
  report.decorGroups = scan.entries.filter(e => isDecor(e.role)).length;
  const rootVisible = active(source);
  for (const e of scan.entries.filter(e => rootVisible && isDecor(e.role) && !e.visible && active(e.node))) {
    add("hidden-wrapper", "error", "装饰的隐藏状态来自外层包装组", "提取装饰组后，外层包装组的隐藏状态不会自动随内容保留。", "请由设计师明确设置装饰组自身的可见性，或整理分组。", [target(e.node, e.path)]);
  }
  let hidden = 0;
  const geometryErrors = new Set<string>();
  const walkGeometry = (node: MGNode, path: string, visible: boolean) => {
    const shown = visible && active(node);
    if (!shown) { hidden++; return; }
    const t = nodeTransform(node);
    if (![node.width, node.height, ...t.flat()].every(Number.isFinite) || node.width < 0 || node.height < 0 ||
        Math.abs(t[0][0] * t[1][1] - t[0][1] * t[1][0]) < 1e-10) {
      geometryErrors.add(node.id);
      add("invalid-geometry", "error", "图层几何数据无效", `${node.name} 的尺寸或变换无法用于布局计算。`, "请检查该图层的尺寸和变换。", [target(node, path)]);
      return;
    }
    (node.children || []).forEach(child => walkGeometry(child, `${path} / ${child.name}`, shown));
  };
  walkGeometry(source, source.name, true);
  if (!rootVisible) add("source-hidden", "error", "源开屏整体不可见", "源 Frame 被隐藏或透明度为零。", "请由设计师确认源稿的可见性。");
  for (const role of CORE) {
    const entries = scan.entries.filter(e => e.role === role);
    if (!entries.length) {
      add("missing-role", "error", `缺少 ${role}`, "未找到该角色，当前生成规则无法取得对应输入。", `请按输入规范组织 ${role} 分组。`);
      continue;
    }
    if (entries.length > 1) {
      add("duplicate-role", "error", `发现多个 ${role}`, "这些图层表示同一角色，插件不能替设计师决定使用哪一份。", "请合并为一个角色，或移除不使用的副本。", entries.map(e => target(e.node, e.path)));
      continue;
    }
    const e = entries[0];
    if (rootVisible && (!e.visible || !visibleContent(e.node))) {
      add("empty-role", "error", `${role} 为空或整体不可见`, "该角色没有可用于生成的可见内容。", "请检查该组及其内容的可见性和组织方式。", [target(e.node, e.path)]);
    }
    if (e.node.width <= 0 || e.node.height <= 0) {
      add("role-size", "error", `${role} 的外框尺寸无效`, "核心角色外框需要有效的宽度与高度。", "请检查角色容器的外框。", [target(e.node, e.path)]);
    }
    // The current title/logo/service/background paths use local coordinates.
    // Accept identity wrappers, never promise unsupported inherited transforms.
    if (role !== "@slot-bottom-safe-area" && !sameMatrix(e.parentTransform, IDENTITY)) {
      add("wrapper-transform", "error", `${role} 位于带变换的包装组内`, "当前生成路径不能完整沿用该包装组的坐标变换。", "请由设计师将该角色整理为源 Frame 下的并列分组，并保持画面位置。", [target(e.node, e.path)]);
    }
  }
  const safeEntries = scan.entries.filter(e => e.role === "@slot-bottom-safe-area");
  if (safeEntries.length === 1 && !geometryErrors.has(safeEntries[0].node.id)) {
    const e = safeEntries[0], box = transformedBox(e.node, e.transform);
    const t = e.transform;
    if (![box.x, box.y, box.w, box.h].every(Number.isFinite) ||
        Math.abs(box.x) > 1 || Math.abs(box.y - 2305) > 1 ||
        Math.abs(box.w - 1242) > 1 || Math.abs(box.h - 383) > 1 ||
        Math.abs(box.y + box.h - source.height) > 1 ||
        Math.abs(t[0][1]) > 1e-6 || Math.abs(t[1][0]) > 1e-6 ||
        Math.abs(t[0][0] - 1) > 1e-6 || Math.abs(t[1][1] - 1) > 1e-6) {
      add("safe-geometry", "error", "底部安全留白的位置或尺寸不符", `当前源坐标为 (${box.x.toFixed(2)}, ${box.y.toFixed(2)})，尺寸 ${box.w.toFixed(2)}×${box.h.toFixed(2)}。`, "应为 X=0、Y=2305、宽1242、高383，并与画布底部对齐。", [target(e.node, e.path)]);
    }
  }
  const scanUnowned = (node: MGNode, path: string, visible: boolean) => {
    if (!visible || !active(node)) return;
    const role = canonicalRole(node.name);
    if (role.startsWith("@")) {
      if (!known(role) && visibleContent(node)) add("unknown-role", "error", "发现未识别的分组", `${node.name} 不在当前规则中，其可见内容将不会生成。`, "请检查名称，或将内容归入已有语义分组。", [target(node, path)]);
      return;
    }
    if (ownsPaint(node)) {
      add("unowned-content", "error", "可见内容未归入规则分组", `${node.name} 的内容或自身样式不会被当前规则生成。`, "请将内容归入对应分组；包装容器自身的底色和效果也需要有明确归属。", [target(node, path)]);
      return;
    }
    (node.children || []).forEach(child => scanUnowned(child, `${path} / ${child.name}`, true));
  };
  (source.children || []).forEach(child => scanUnowned(child, `${source.name} / ${child.name}`, rootVisible));

  const service = scan.entries.filter(e => e.role === "@slot-bottom-ui");
  if (service.length === 1 && service[0].visible && visibleContent(service[0].node)) {
    const e = service[0], children = e.node.children || [];
    // Match the same direct child predicates as the existing service rule.
    const cards = children.filter(k => k.name.includes("navigation") || k.name.includes("底导") || k.name === "编组 3");
    const gradients = children.filter(k => (k.fills || []).some(f => f.type === "GRADIENT_LINEAR"));
    const hands = children.filter(k => k.name.includes("手"));
    const refs = (nodes: MGNode[]) => nodes.map(n => target(n, `${e.path} / ${n.name}`));
    if (cards.length !== 1) add("service-card", "error", cards.length ? "服务卡匹配到多个图层" : "未识别到服务卡", "当前规则需要唯一的直接子层服务卡。", "请将完整服务卡组织为 @slot-bottom-navigation。", cards.length ? refs(cards) : [target(e.node, e.path)]);
    if (cards.length === 1 && !visibleContent(cards[0])) add("service-card-hidden", "error", "服务卡为空或不可见", "已找到服务卡名称，但没有可见的服务卡内容。", "请检查服务卡及内部内容的可见性。", refs(cards));
    if (gradients.length > 1) add("service-gradients", "error", "服务区主过渡渐变不唯一", "多个直接子层会命中主过渡规则，无法明确使用哪一个。", "请按模板保留一个主过渡层；属于内容内部的渐变应放在相应内容组中。", refs(gradients));
    if (!gradients.length) add("service-no-gradient", "warning", "未找到服务区主过渡渐变", "生成时将按服务区外框高度适配。", "如果需要底部过渡，请按模板放入该组。", [target(e.node, e.path)]);
    if (hands.length > 1) add("service-hands", "warning", "发现多个手势候选", "这些名称含“手”的子层会按手势规则定位。", "请确认哪些图层需要使用手势定位。", refs(hands));
    const extra = children.filter(k => !cards.includes(k) && !gradients.includes(k) && !hands.includes(k) && visibleContent(k));
    if (extra.length) add("service-extra", "warning", "服务区还有其他内容", "这些内容会保留，但不会按服务卡或手势规则单独定位。", "请确认它们适合沿用服务区内的原位置。", refs(extra));
  }
  for (const e of scan.entries.filter(e => known(e.role) && e.visible)) {
    const nested = (node: MGNode, path: string) => {
      for (const child of node.children || []) {
        const p = `${path} / ${child.name}`, role = canonicalRole(child.name);
        if (!active(child)) continue;
        if (known(role)) add("nested-role", "warning", "语义角色位于另一个角色内部", `${child.name} 将随 ${e.node.name} 的内容变化，不会作为独立顶层角色处理。`, "如果希望独立应用该角色规则，请由设计师调整分组。", [target(child, p)]);
        else nested(child, p);
      }
    };
    nested(e.node, e.path);
    if (!isDecor(e.role)) continue;
    const children = e.node.children || [];
    const masks = children.filter(c => c.isMask && active(c));
    if (masks.length && children.length > 1) add("decor-mask", "warning", "装饰存在同级蒙版关系", "直接同级的装饰会分别判断，蒙版与其他图层可能需要共同变化。", "如果它们应保持遮罩关系，请先由设计师分为一组。", masks.map(c => target(c, `${e.path} / ${c.name}`)));
    for (const child of children.filter(visibleContent)) {
      if (geometryErrors.has(child.id)) continue;
      const b = transformedBox(child, multiply(e.transform, nodeTransform(child)));
      if (b.x + b.w <= 0 || b.x >= source.width || b.y + b.h <= 0 || b.y >= 2305) {
        add("decor-outside", "warning", "装饰完全位于内容区域外", `${child.name} 生成后可能不可见。`, "请确认该越界位置是否为设计意图。", [target(child, `${e.path} / ${child.name}`)]);
      }
    }
  }
  for (const e of scan.entries) {
    if (["@tittle", "@promo", "@资源位固有-底部留白"].includes(e.node.name.trim().toLowerCase())) {
      report.notes.push(`已兼容旧名称 ${e.node.name}，新稿建议使用 ${e.role}。`);
    }
  }
  if (hidden) report.notes.push(`有 ${hidden} 个不可见分支未参与可见内容检查；必需角色仍检查其可见性。`);
  report.notes = [...new Set(report.notes)];
  return finish();
}

export class InputValidationError extends Error {
  constructor(public report: InputReport) {
    super(`输入检查发现 ${report.errors} 项结构提示，请查看问题清单。`);
    this.name = "InputValidationError";
  }
}
