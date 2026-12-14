import { sourceVehicles, VEHICLE_ONLY_SLOTS } from "./hero-vehicles";
import { rememberSourceBatch } from "./source-batches";
import { GenerationRuntime, GenerationStopped } from "./generation-runtime";
import { arrangeBatch, planBatchLayout, SLOT_ID_META, BUSINESS_THEME_META } from "./batch-layout";
import { categoryGroups, type CategoryMode } from "./slot-categories";
import { parseSource } from "./source-parser";
import { runRule, getAllRules } from "./rule-engine";
import { buildNode } from "./node-builder";
import type {
  ThemeContext,
  SlotResult,
  VirtualNode,
  SlotRule,
  BackgroundAlignment,
} from "./types";
import type { MGNode, MG } from "../types/mg";
declare const mg: MG;
import { inspectSource, InputValidationError } from "./input-check";
import { protectSource } from "./source-protection";
import { fallbackThemeColor } from "./theme-palette";
import type { ThemeColorDecision } from "./theme-palette";
import { GENERATION_BATCH_META, markThemeSurface } from "./theme-surface";
import { fallbackPopupTheme } from "./popup-theme";
import type { PopupThemeDecision } from "./popup-theme";
import { markPopupTheme } from "./popup-surface";

export type ProgressCb = (done: number, total: number, result: SlotResult) => void;
export type StageCb = (label: string, status?: "start" | "success") => void;

// A same-size empty frame with a red warning (Tier 2 fallback).
function fallbackFrame(rule: SlotRule, reason: string): VirtualNode {
  return {
    type: "FRAME",
    name: rule.name,
    width: rule.width,
    height: rule.height,
    cornerRadius: 16,
    clipsContent: true,
    fills: [{ kind: "solid", color: { r: 1, g: 1, b: 1, a: 1 } }],
    children: [
      {
        type: "RECTANGLE",
        name: "失败提示",
        width: rule.width,
        height: rule.height,
        fills: [{ kind: "solid", color: { r: 1, g: 0.9, b: 0.9, a: 1 } }],
      },
    ],
  };
}

function checkBuiltGeometry(expected: VirtualNode, actual: MGNode): string[] {
  const messages: string[] = [];
  const expectedPromo = expected.children?.find((c) => c.groupKey === "@slot-bottom-ui" || c.groupKey === "@promo");
  if (!expectedPromo) return messages;
  const promo = actual.children?.find((c) => c.name === expectedPromo.name);
  if (!promo) return [`未生成 ${expectedPromo.name}`];
  const near = (a: number, b: number) => Number.isFinite(a) && Math.abs(a - b) <= 1;
  if (expectedPromo.height !== undefined && !near(promo.height, expectedPromo.height)) {
    messages.push(`服务区高度 ${promo.height.toFixed(2)}，预期 ${expectedPromo.height.toFixed(2)}`);
  }
  if (expectedPromo.y !== undefined && !near(promo.y, expectedPromo.y)) {
    messages.push(`服务区 Y=${promo.y.toFixed(2)}，预期 ${expectedPromo.y.toFixed(2)}`);
  }
  const transition = promo.children?.find((c) => c.name.includes("底部白色过度"));
  if (transition && expectedPromo.height !== undefined && !near(transition.height, expectedPromo.height)) {
    messages.push(`过渡层高度 ${transition.height.toFixed(2)}，预期 ${expectedPromo.height.toFixed(2)}`);
  }
  const hand = promo.children?.find((c) => c.name.includes("手"));
  const sourceHand = expectedPromo.childTransforms?.find((t) => t.match.nameIncludes === "手");
  if (hand && sourceHand?.w !== undefined && !near(hand.width, sourceHand.w)) {
    messages.push(`小手宽度 ${hand.width.toFixed(2)}，预期 ${sourceHand.w.toFixed(2)}`);
  }
  return messages;
}

// Generate all (or selected) slots from a source splash node.
export async function generateAll(
  source: MGNode,
  selectedIds: string[] | null,
  onProgress: ProgressCb,
  options: { subjectType?: import("./types").SubjectType; categoryMode?: CategoryMode; backgroundAlignment?: BackgroundAlignment; allowInputIssues?: boolean;
    resolveThemeColor?: (ctx: ThemeContext) => Promise<ThemeColorDecision>;
    resolvePopupTheme?: (ctx: ThemeContext) => Promise<PopupThemeDecision>;
    runtime?: GenerationRuntime; onStage?: StageCb } = {}
): Promise<{ results: SlotResult[]; ctx: ThemeContext; themeColorTargets: MGNode[]; popupThemeTargets: MGNode[]; batchId: string; stopped?: boolean }> {
  options.onStage?.("正在读取输入结构…");
  // Inspect before canvas writes. An explicit "仍然生成" choice permits
  // continuing with the existing rule/fallback behavior, without repairs.
  try {
    const report = inspectSource(source);
    if (!report.canGenerate && !options.allowInputIssues) throw new InputValidationError(report);
  } catch (err) {
    if (!options.allowInputIssues) throw err;
  }
  const ctx = await parseSource(source, options);
  options.onStage?.("正在读取输入结构…", "success");
  ctx.onStage = options.onStage;
  ctx.subjectType = options.subjectType || "wide";
  const all = getAllRules(ctx.subjectType);
  const selected = selectedIds ? all.filter(r => selectedIds.includes(r.id)) : all;
  if (ctx.subjectType === "tall" && selected.some(r => VEHICLE_ONLY_SLOTS.includes(r.id))) sourceVehicles(ctx);
  const mode = options.categoryMode || "style";
  const rules = categoryGroups(selected, mode).flatMap(group => group.members);
  if (rules.length !== selected.length) throw Error("部分资源位尚未配置分类，请更新分类清单后生成。");

  const results: SlotResult[] = [];
  const batchId = `generation-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const themeColorTargets: MGNode[] = [];
  const popupThemeTargets: MGNode[] = [];
  const placed: { node: MGNode; w: number; h: number }[] = [];
  const page = mg.document.currentPage;
  const savedSelection = [...(page.selection || [])];
  const protection = protectSource(source);
  ctx.sourceGuard = protection;
  page.selection = [];
  const origin = { x: protection.box.x + protection.box.w + 200, y: protection.box.y };
  const positionCompleted = () => {
    for (const p of planBatchLayout(placed.map(item => item.node), mode, origin).placements) { p.node.x = p.x; p.node.y = p.y; }
  };
  try {
  ctx.runtime = options.runtime?.scope("主题分析");
  if (rules.some(rule => rule.backgroundRole === "theme-palette")) {
    options.onStage?.("正在分析主题底色…");
    ctx.themeColor = options.resolveThemeColor ? await options.resolveThemeColor(ctx) : fallbackThemeColor("未启用背景取样，可在生成后从七色中改选");
    options.onStage?.("正在分析主题底色…", "success");
  }
  // Capture once even for non-popup selections: they can be reordered by business later.
  if (rules.length) {
    options.onStage?.("正在分析主题渐变色…");
    ctx.popupTheme = options.resolvePopupTheme ? await options.resolvePopupTheme(ctx) : fallbackPopupTheme();
    options.onStage?.("正在分析主题渐变色…", "success");
  }
  options.runtime?.check();
  ctx.runtime?.finish();
  ctx.runtime = undefined;
  for (let i = 0; i < rules.length; i++) {
    if (options.runtime?.cancelled) break;
    const rule = rules[i];
    ctx.runtime = options.runtime?.scope(rule.name);
    if (ctx.runtime) {
      const stage = mg.createFrame();
      stage.name = "资源位临时构建区"; stage.isVisible = false;
      page.appendChild(stage); ctx.runtime.staging = stage; ctx.runtime.track(stage);
    }
    options.onStage?.(`正在生成 ${i + 1} / ${rules.length}：${rule.name}`);
    const result: SlotResult = {
      id: rule.id,
      name: rule.name,
      status: "success",
      messages: [],
    };
    let node: MGNode | null = null;
    let expected: VirtualNode | null = null;
    try {
      const vnt = runRule(rule, ctx);
      vnt.name = rule.name;
      expected = vnt;
      node = await buildNode(vnt, ctx);
      result.messages.push(...(vnt.layoutWarnings || []));
      if (vnt.layoutNotes?.length) result.notes = [...vnt.layoutNotes];
    } catch (err) {
      ctx.runtime?.finish();
      ctx.runtime = undefined;
      if (err instanceof GenerationStopped) break;
      const reason = err instanceof Error ? err.message : String(err);
      result.status = "failed";
      result.messages.push(reason);
      try {
        ctx.runtime = options.runtime?.scope(rule.name + " / 失败占位");
        const fb = fallbackFrame(rule, reason);
        node = await buildNode(fb, ctx);
      } catch {
        ctx.runtime?.finish();
        ctx.runtime = undefined;
        node = null;
      }
    }

    if (node) {
      page.appendChild(node);
      result.nodeId = node.id;
      node.setPluginData?.(SLOT_ID_META, rule.id);
      node.setPluginData?.("subject-type", ctx.subjectType);
      node.setPluginData?.(GENERATION_BATCH_META, batchId);
      if (ctx.popupTheme) node.setPluginData?.(BUSINESS_THEME_META, ctx.popupTheme.deepHex);
      if (result.status !== "failed") {
        if (rule.backgroundRole === "theme-palette" && ctx.themeColor) {
          markThemeSurface(node, rule.id, ctx.themeColor);
          themeColorTargets.push(node);
        }
        if ((rule.popupTheme || rule.usesPopupTheme) && ctx.popupTheme) {
          markPopupTheme(node, ctx.popupTheme);
          popupThemeTargets.push(node);
        }
      }
      placed.push({ node, w: rule.width, h: rule.height });
      positionCompleted();
      rememberSourceBatch(page, source, batchId);
      ctx.runtime?.finish(node);
      ctx.runtime = undefined;
      if (expected && result.status === "success") {
        result.messages.push(...checkBuiltGeometry(expected, node));
      }
    }
    if (result.status === "success") {
      result.messages.push(...ctx.warnings.filter((w) => w.startsWith("缺少分组")));
      if (result.messages.length > 0) result.status = "degraded";
    }
    results.push(result);
    protection.restore();
    onProgress(i + 1, rules.length, result);
  }

  if (placed.length && !options.runtime?.cancelled) {
    try {
      ctx.runtime = options.runtime?.scope("分类排列");
      await arrangeBatch(page, batchId, mode, origin, ctx.runtime);
    }
    catch (error) {
      // Retain the same category geometry even if heading creation fails.
      for (const placement of planBatchLayout(placed.map(item => item.node), mode, origin).placements) {
        placement.node.x = placement.x; placement.node.y = placement.y;
      }
      ctx.warnings.push(`分类排列未完成，已使用普通排列：${error instanceof Error ? error.message : String(error)}`);
    }
  }
  mg.commitUndo();
  return { results, ctx, themeColorTargets, popupThemeTargets, batchId, stopped: options.runtime?.cancelled };
  } finally {
    try { ctx.runtime?.finish(); } finally {
      ctx.runtime = undefined;
      try { protection.restore(); }
      finally { page.selection = savedSelection.filter(node => !node.removed); }
    }
  }
}
