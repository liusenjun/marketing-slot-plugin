import { recommendSubjectType } from "./core/subject-recommendation";
import { loadSubjectSettings, readSubjectSettings, saveSubjectSettings, subjectType } from "./core/subject-settings";
import { latestSourceBatch } from "./core/source-batches";
import { GenerationRuntime } from "./core/generation-runtime";
import { generateAll } from "./core/generator";
import { categoryMode } from "./core/slot-categories";
import { arrangeBatch, batchNodes, selectedLayoutBatches, LAYOUT_MODE_META } from "./core/batch-layout";
import type { BatchLayoutContext } from "./core/batch-layout";
import { getAllRules } from "./core/rule-engine";
import { inspectSource } from "./core/input-check";
import type { InputReport } from "./core/input-check";
import type { SlotResult, ThemeContext } from "./core/types";
import { fallbackThemeColor, recommendThemeColor } from "./core/theme-palette";
import type { ThemeColorDecision } from "./core/theme-palette";
import { atmosphericLayers, sampleBackgroundPng } from "./core/theme-sampling";
import { isThemeSurface, recolorThemeSurfaces, surfaceContext } from "./core/theme-surface";
import type { SurfaceContext } from "./core/theme-surface";
import { fallbackPopupTheme, recommendPopupTheme } from "./core/popup-theme";
import { isPopupSurface, popupSurfaceContext, recolorPopupSurfaces } from "./core/popup-surface";
import type { PopupSurfaceContext } from "./core/popup-surface";
import type { MGNode, MG } from "./types/mg";
import { recoverSelectedSource } from "./core/source-protection";
import type { SourceRecoveryTarget } from "./core/source-protection";
declare const mg: MG;
declare const __SOURCE_RECOVERY__: SourceRecoveryTarget | null;

interface IncomingMessage {
  type: string;
  subjectType?: string;
  categoryMode?: string;
  selectedIds?: string[];
  requestId?: string;
  sourceId?: string;
  nodeId?: string;
  allowInputIssues?: boolean;
  backgroundAlignment?: "top" | "center";
  analysisId?: string;
  pixels?: number[];
  reason?: string;
  contextToken?: string;
  themeColorId?: string;
  themeMainHex?: string;
}
const BUILD_VERSION = "subject-geometry-r105";
let activeSubjectType: import("./core/types").SubjectType = "wide";
let generating = false;
let activeRun: GenerationRuntime | undefined;
let arranging = false;
let layoutSequence = 0;
let layoutSession: { token: string; batchId: string; pageId: string; documentId: string } | null = null;
let sequence = 0;
let transportWarningShown = false;
const seenRequests = new Set<string>();
let boundSource: MGNode | null = null;
let boundPage: MGNode | null = null;
let latestReport: InputReport | null = null;
let surfaceSequence = 0;
let surfaceSession: { token: string; scope: SurfaceContext["scope"]; nodes: MGNode[];
  pageId: string; documentId: string; sourceId?: string; decision?: ThemeColorDecision } | null = null;
const analyses = new Map<string, { resolve: (pixels: number[]) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();
let popupSession: { token: string; scope: PopupSurfaceContext["scope"]; nodes: MGNode[];
  pageId: string; documentId: string; sourceId?: string } | null = null;
let selectionEventsBound = false;
const currentDocumentId = () => String(mg.documentId ?? mg.document.id ?? "");
function post(data: Record<string, unknown>): void {
  try { mg.ui.postMessage(data); }
  catch {
    if (!transportWarningShown) {
      transportWarningShown = true;
      mg.notify("插件面板通信未就绪，请重新打开开发插件。");
    }
  }
}
function findNode(root: MGNode, id: string): MGNode | null {
  if (root.removed) return null;
  if (root.id === id) return root;
  for (const child of root.children || []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}
function bindSurface(nodes: MGNode[], scope: SurfaceContext["scope"], decision?: ThemeColorDecision, sourceId?: string): SurfaceContext | null {
  const live = nodes.filter(isThemeSurface);
  if (!live.length) { surfaceSession = null; return null; }
  const token = `surface-${++surfaceSequence}`;
  surfaceSession = { token, nodes: live, scope, decision, sourceId, pageId: mg.document.currentPage.id, documentId: currentDocumentId() };
  return surfaceContext(token, scope, live, decision);
}
function selectionBatchIds(): string[] {
  const page = mg.document.currentPage, selection = page.selection || [];
  if (selection.length === 1) {
    const latest = latestSourceBatch(page, selection[0]);
    if (latest) return batchNodes(page, latest).length ? [latest] : [];
  }
  return selectedLayoutBatches(selection);
}
function publishSurfaceSelection(): void {
  const ids = selectionBatchIds();
  const nodes = ids.length === 1 ? batchNodes(mg.document.currentPage, ids[0]) : [];
  post({ type: "theme-color-context", context: bindSurface(nodes, "batch") });
}
function updateSurface(msg: IncomingMessage): void {
  const session = surfaceSession, page = mg.document.currentPage;
  if (generating) throw Error("生成完成后才能修改背景色");
  if (!session || msg.contextToken !== session.token || session.pageId !== page.id || session.documentId !== currentDocumentId()) {
    throw Error("背景色修改目标已变化，请重新选中生成的资源位");
  }
  const live = session.nodes.filter(n => !n.removed && !!findNode(page, n.id));
  const count = recolorThemeSurfaces(live, msg.themeColorId || "");
  session.nodes = live.filter(isThemeSurface);
  session.decision = { id: msg.themeColorId as ThemeColorDecision["id"], mode: "manual", confidence: 1, note: "用户手动选择" };
  mg.commitUndo();
  post({ type: "theme-color-updated", context: surfaceContext(session.token, session.scope, session.nodes, session.decision), count });
}
function bindPopupSurface(nodes: MGNode[], scope: PopupSurfaceContext["scope"], sourceId?: string): PopupSurfaceContext | null {
  const live = nodes.filter(isPopupSurface);
  if (!live.length) { popupSession = null; return null; }
  const token = `popup-${++surfaceSequence}`;
  popupSession = { token, nodes: live, scope, sourceId, pageId: mg.document.currentPage.id, documentId: currentDocumentId() };
  return popupSurfaceContext(token, scope, live);
}
function publishPopupSelection(): void {
  const ids = selectionBatchIds();
  const nodes = ids.length === 1 ? batchNodes(mg.document.currentPage, ids[0]) : [];
  post({ type: "popup-theme-context", context: bindPopupSurface(nodes, "batch") });
}
function updatePopupSurface(msg: IncomingMessage): void {
  const session = popupSession, page = mg.document.currentPage;
  if (generating) throw Error("生成完成后才能修改主题渐变色");
  if (!session || msg.contextToken !== session.token || session.pageId !== page.id || session.documentId !== currentDocumentId()) {
    throw Error("主题色修改目标已变化，请重新选中生成的资源位");
  }
  const live = session.nodes.filter(n => !n.removed && !!findNode(page, n.id));
  const count = recolorPopupSurfaces(live, msg.themeMainHex || "");
  session.nodes = live.filter(isPopupSurface);
  mg.commitUndo();
  post({ type: "popup-theme-updated", context: popupSurfaceContext(session.token, session.scope, session.nodes), count });
}
function requestBackgroundPixels(bytes: Uint8Array): Promise<number[]> {
  const analysisId = `background-${Date.now()}-${++surfaceSequence}`;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { analyses.delete(analysisId); reject(Error("背景取样超时")); }, 10000);
    analyses.set(analysisId, { resolve, reject, timer });
    post({ type: "analyze-theme-background", analysisId, bytes: Array.from(bytes) });
  });
}
async function resolveThemeColor(ctx: ThemeContext): Promise<ThemeColorDecision> {
  let bytes: Uint8Array;
  try { bytes = await sampleBackgroundPng(ctx); }
  catch {
    ctx.sourceGuard?.restore();
    return fallbackThemeColor("背景取样未完成，暂用浅粉，可在生成后改选");
  }
  try { return recommendThemeColor(await requestBackgroundPixels(bytes)); }
  catch { return fallbackThemeColor("背景分析未完成，暂用浅粉，可在生成后改选"); }
}
async function resolvePopupTheme(ctx: ThemeContext) {
  // Native exports are sequential to keep temporary frames/selection isolated;
  // independent iframe decoding can run concurrently after both exports.
  try {
    let background: Uint8Array | undefined, atmosphere: Uint8Array | undefined;
    try { background = await sampleBackgroundPng(ctx, { layers: "background" }); } catch { /* Decor can still supply the theme. */ }
    if (ctx.decorKeys?.length && atmosphericLayers(ctx, true).length) {
      try { atmosphere = await sampleBackgroundPng(ctx, { includeColorVectors: true, layers: "atmosphere" }); }
      catch { /* Valid background remains usable. */ }
    }
    const [pixels, decorPixels] = await Promise.all([
      background ? requestBackgroundPixels(background).catch(() => []) : [],
      atmosphere ? requestBackgroundPixels(atmosphere).catch(() => []) : [],
    ]);
    const result = recommendPopupTheme(pixels, decorPixels);
    if (atmosphere && !decorPixels.length) result.note += "；Decor取样未完成，本次参考背景";
    return result;
  } catch {
    ctx.sourceGuard?.restore();
    return fallbackPopupTheme("背景取样未完成，暂用中性渐变；可在生成后修改主题色");
  }
}
function resolveBoundSource(): MGNode {
  const page = mg.document.currentPage;
  if (!boundSource || !boundPage || page.id !== boundPage.id ||
      boundSource.removed || !findNode(page, boundSource.id)) {
    throw Error("请重新选中一张源开屏 Frame。");
  }
  return boundSource;
}
function readSelection(): MGNode {
  const list = mg.document.currentPage.selection || [];
  if (list.length !== 1) throw Error(list.length ? "请只选中一张源开屏 Frame。" : "请选中一张 2688 源开屏 Frame。");
  const selected = list[0];
  if (selectedLayoutBatches([selected]).length) throw Error("请选择源开屏 Frame，而不是生成结果。");
  // A located descendant remains part of the checked source, even if it is
  // itself a Frame. Selecting a different source automatically switches input.
  if (boundSource && boundPage?.id === mg.document.currentPage.id && findNode(boundSource, selected.id)) {
    return resolveBoundSource();
  }
  if (selected.type !== "FRAME") throw Error("请选中整张源开屏 Frame，而不是内部图层。");
  boundSource = selected;
  boundPage = mg.document.currentPage;
  latestReport = null;
  return selected;
}
function layoutContext(): BatchLayoutContext | null {
  const page = mg.document.currentPage, session = layoutSession;
  if (!session || session.pageId !== page.id || session.documentId !== currentDocumentId()) return null;
  const nodes = batchNodes(page, session.batchId);
  if (!nodes.length) return null;
  const modes = new Set(nodes.map(node => node.getPluginData?.(LAYOUT_MODE_META)));
  const value = modes.size === 1 ? [...modes][0] : undefined;
  return { token: session.token, batchId: session.batchId, count: nodes.length,
    mode: value === "style" || value === "business" ? value : null,
    note: "仅移动位置，保留修改。" };
}
function bindLayout(batchId?: string): BatchLayoutContext | null {
  layoutSession = batchId ? { token: `layout-${++layoutSequence}`, batchId,
    pageId: mg.document.currentPage.id, documentId: currentDocumentId() } : null;
  return layoutContext();
}
function publishLayoutSelection(): void {
  const ids = selectionBatchIds();
  let note = "选中一张生成结果，即可重排整批。";
  if (!ids.length) bindLayout();
  if (ids.length > 1) { bindLayout(); note = "请选择同一批次的结果。"; }
  else if (ids.length === 1 && (ids[0] !== layoutSession?.batchId || !layoutContext())) bindLayout(ids[0]);
  const context = layoutContext();
  if (!context) layoutSession = null;
  post({ type: "layout-context", context, note });
}
async function reorderOutputs(msg: IncomingMessage): Promise<void> {
  const session = layoutSession, page = mg.document.currentPage;
  if (generating || arranging) throw Error("请等待当前操作完成。");
  if (!session || msg.contextToken !== session.token || session.pageId !== page.id || session.documentId !== currentDocumentId()) {
    throw Error("排列目标已变化，请重新选中需要整理的资源位。");
  }
  const selected = selectionBatchIds();
  if (selected.length !== 1 || selected[0] !== session.batchId) {
    throw Error("当前选中结果属于其他批次，请重新选择后排列。");
  }
  arranging = true;
  try {
    const count = await arrangeBatch(page, session.batchId, categoryMode(msg.categoryMode));
    mg.commitUndo();
    post({ type: "layout-updated", context: layoutContext(), count });
  } finally { arranging = false; }
}
async function handleSubjectType(msg: IncomingMessage): Promise<void> {
  if (generating || arranging) throw Error("请等当前操作完成后再设置主体类型");
  const source = readSelection(), page = mg.document.currentPage, documentId = currentDocumentId();
  if (source.id !== msg.sourceId) throw Error("源开屏已变化，请重新操作");
  const settings = { subjectType: subjectType(msg.subjectType) };
  await saveSubjectSettings(page, source.id, settings);
  if (boundSource !== source || mg.document.currentPage.id !== page.id || currentDocumentId() !== documentId || readSelection() !== source) {
    handleSelection(); throw Error("源开屏已变化，请重新操作");
  }
  activeSubjectType = settings.subjectType; handleGetSlots();
  post({ type: "subject-type-saved", sourceId: source.id, requestId: msg.requestId, subjectType: settings.subjectType });
}
let selectionTicket = 0;
async function handleSelection(): Promise<void> {
  const ticket = ++selectionTicket;
  publishLayoutSelection();
  publishSurfaceSelection();
  publishPopupSelection();
  if (selectedLayoutBatches(mg.document.currentPage.selection || []).length) {
    boundSource = null; boundPage = null; latestReport = null;
    post({ type: "selection-status", ok: false, selectionKind: "output",
      reason: "已选中生成结果", sequence: ++sequence });
    return;
  }
  try {
    const source = readSelection();
    const page = mg.document.currentPage, docId = currentDocumentId();
    const settings = await loadSubjectSettings(page, source.id);
    if (ticket !== selectionTicket || page.id !== mg.document.currentPage.id || docId !== currentDocumentId() || source.removed) return;
    activeSubjectType = settings.subjectType;
    handleGetSlots();
    post({ type: "selection-status", ok: true, nodeId: source.id, name: source.name,
      width: source.width, height: source.height, sequence: ++sequence });
  } catch (err) {
    if (ticket !== selectionTicket) return;
    boundSource = null; boundPage = null; latestReport = null;
    post({ type: "selection-status", ok: false,
      reason: err instanceof Error ? err.message : String(err), sequence: ++sequence });
  }
}
function publishReport(source: MGNode, requestId?: string): InputReport {
  const report = inspectSource(source);
  latestReport = report;
  post({ type: "input-report", report, requestId, sequence: ++sequence });
  return report;
}
function handleGetSlots(): void {
  post({ type: "slots-list", subjectType: activeSubjectType, slots: getAllRules(activeSubjectType).map(r => ({ id: r.id, name: r.name, group: r.group, backgroundRole: r.backgroundRole })) });
}
function bindSelectionEvents(): void {
  if (selectionEventsBound) return;
  try {
    mg.on?.("selectionchange", () => { if (!generating && !arranging) handleSelection(); });
    mg.on?.("currentpagechange", () => {
      activeRun?.cancel("页面已切换，生成已停止");
      if (!generating && !arranging) { boundSource = null; boundPage = null; latestReport = null; layoutSession = null; handleSelection(); }
    });
    selectionEventsBound = true;
  } catch { /* Older hosts can use the existing reselect button. */ }
}
function locate(msg: IncomingMessage): void {
  const source = resolveBoundSource();
  if (!latestReport || msg.sourceId !== source.id) throw Error("源稿已切换，请再次检查后定位。");
  const allowed = msg.nodeId === source.id || latestReport.issues.some(i => i.targets.some(t => t.nodeId === msg.nodeId));
  const node = allowed && msg.nodeId ? findNode(source, msg.nodeId) : null;
  if (!node) throw Error("该图层已删除或移出源稿，请再次检查。");
  mg.document.currentPage.selection = [node];
  if (mg.viewport?.scrollAndZoomIntoView) mg.viewport.scrollAndZoomIntoView([node]);
  else mg.notify("已选中对应图层，当前宿主未提供视口聚焦接口。");
  post({ type: "input-located", name: node.name });
}

// Open the panel before accessing mg.ui. Some MasterGo sandbox sessions do not
// expose the UI bridge until showUI has initialized it; the UI retries its
// startup handshake, so the following synchronous handler registration is safe.
mg.showUI(__html__, { width: 380, height: 620 });
mg.ui.onmessage = async (raw: IncomingMessage | { pluginMessage?: IncomingMessage }) => {
  if (!raw || typeof raw !== "object") return;
  const msg = ("pluginMessage" in raw && raw.pluginMessage ? raw.pluginMessage : raw) as IncomingMessage;
  if (!msg?.type) return;
  if (typeof msg.requestId === "string") {
    if (seenRequests.has(msg.requestId)) return;
    seenRequests.add(msg.requestId);
  }
  try {
    if (msg.type === "theme-background-sampled" && msg.analysisId) {
      const pending = analyses.get(msg.analysisId);
      if (pending) {
        clearTimeout(pending.timer); analyses.delete(msg.analysisId);
        if (msg.reason || !Array.isArray(msg.pixels)) pending.reject(Error(msg.reason || "背景取样无效"));
        else pending.resolve(msg.pixels);
      }
      return;
    }
    if (msg.type === "analyze-subject") {
      if (generating || arranging) throw Error("请等当前操作完成后再识别构图");
      const source = readSelection();
      if (source.id !== msg.sourceId) throw Error("源开屏已变化，请重新操作");
      post({ type: "subject-analysis", sourceId: source.id, requestId: msg.requestId, ...recommendSubjectType(source) });
      return;
    }
    if (msg.type === "set-subject-type") { await handleSubjectType(msg); return; }
    if (msg.type === "reorder-outputs") { await reorderOutputs(msg); return; }
    if (arranging) return;
    if (msg.type === "apply-theme-color") { updateSurface(msg); return; }
    if (msg.type === "apply-popup-theme") { updatePopupSurface(msg); return; }
    if (msg.type === "ping") { bindSelectionEvents(); post({ type: "ready", buildVersion: BUILD_VERSION }); }
    if (msg.type === "get-slots") handleGetSlots();
    if (msg.type === "check-selection" && !generating) handleSelection();
    if (msg.type === "locate-input" && !generating) locate(msg);
    if (msg.type === "check-source" && !generating) {
      const source = resolveBoundSource();
      if (msg.sourceId !== source.id) throw Error("源稿已切换，请重新点击开始生成。");
      publishReport(source, msg.requestId);
    }
    if (msg.type === "generate") {
      if (generating) return;
      const source = readSelection();
      const type = subjectType(msg.subjectType || "wide");
      const settings = readSubjectSettings(mg.document.currentPage, source.id);
      if (type !== settings.subjectType) throw Error("主体类型已变化，请重新选择后生成");
      if (msg.sourceId !== source.id) throw Error("选中源稿已变化，请重新点击开始生成。");
      const ids = msg.selectedIds;
      if (!ids?.length || ids.some(id => !getAllRules(type).some(r => r.id === id))) throw Error("请选择有效的生成范围。");
      let report: InputReport | null = null;
      try { report = publishReport(source, msg.requestId); }
      catch (err) {
        latestReport = null;
        if (!msg.allowInputIssues) {
          post({ type: "input-check-failed", sourceId: source.id,
            reason: err instanceof Error ? err.message : String(err), sequence: ++sequence });
          post({ type: "generate-review" });
          return;
        }
      }
      if (report?.issues.length && !msg.allowInputIssues) {
        post({ type: "generate-review" });
        return;
      }
      if (report) post({ type: "generation-stage", label: "输入检查", status: "success" });
      generating = true;
      const runPage = mg.document.currentPage, runDocument = currentDocumentId();
      const slowestHostOperations: { slot: string; operation: string; elapsedMs: number; status: "success" | "error" }[] = [];
      activeRun = new GenerationRuntime({ runId: msg.requestId || String(Date.now()),
        validate: () => !source.removed && mg.document.currentPage.id === runPage.id && currentDocumentId() === runDocument,
        onEvent: event => {
          if ((event.status === "success" || event.status === "error") && event.elapsedMs !== undefined) {
            slowestHostOperations.push({ slot: event.slot, operation: event.operation, elapsedMs: event.elapsedMs, status: event.status });
            slowestHostOperations.sort((a, b) => b.elapsedMs - a.elapsedMs);
            if (slowestHostOperations.length > 3) slowestHostOperations.length = 3;
          }
          post({ type: "generation-operation", event });
        } });
      try {
        const { results, ctx, themeColorTargets, popupThemeTargets, batchId, stopped } = await generateAll(source, ids,
          (done: number, total: number, result: SlotResult) => post({ type: "progress", done, total, result }),
          { subjectType: type, runtime: activeRun, categoryMode: categoryMode(msg.categoryMode), backgroundAlignment: msg.backgroundAlignment === "center" ? "center" : "top",
            allowInputIssues: msg.allowInputIssues === true, resolveThemeColor, resolvePopupTheme,
            onStage: (label: string, status = "start") => post({ type: "generation-stage", label, status }) });
        const ok = results.filter(r => r.status === "success").length;
        const failed = results.filter(r => r.status === "failed").length;
        const degraded = results.length - ok - failed;
        post({ type: "generate-done", stopped, results, ok, degraded, failed, warnings: ctx.warnings,
          diagnostics: ctx.diagnostics, imageTimings: ctx.imageTimings || [], slowestHostOperations,
          inputWarnings: report?.issues.length || 0,
          layoutContext: bindLayout(batchId),
          surfaceContext: bindSurface(themeColorTargets || [], "batch", ctx.themeColor, source.id),
          popupThemeContext: bindPopupSurface(popupThemeTargets || [], "batch", source.id) });
        mg.notify(`已生成 ${ok} 个资源位${degraded ? `，${degraded} 个需检查` : ""}${failed ? `，${failed} 个失败` : ""}（${BUILD_VERSION}）`);
      } finally { generating = false; activeRun = undefined; }
    }
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    if (msg.type === "analyze-subject") post({ type: "subject-analysis-error", reason, sourceId: msg.sourceId, requestId: msg.requestId });
    else if (msg.type === "set-subject-type") post({ type: "subject-type-error", reason, sourceId: msg.sourceId, requestId: msg.requestId });
    else if (msg.type === "reorder-outputs") post({ type: "layout-error", reason, contextToken: msg.contextToken });
    else if (msg.type === "apply-popup-theme") post({ type: "popup-theme-error", reason, contextToken: msg.contextToken });
    else if (msg.type === "apply-theme-color") post({ type: "theme-color-error", reason, contextToken: msg.contextToken });
    else if (msg.type === "locate-input") post({ type: "input-locate-error", reason });
    else if (msg.type === "check-source") post({ type: "input-check-failed", sourceId: boundSource?.id,
      reason, requestId: msg.requestId, sequence: ++sequence });
    else post({ type: "generate-error", reason });
  }
};
if (typeof __SOURCE_RECOVERY__ !== "undefined" && __SOURCE_RECOVERY__) {
  try {
    if (recoverSelectedSource(__SOURCE_RECOVERY__)) mg.notify("已恢复原输入开屏的页面层级和可见性，未改动内部设计内容。");
  } catch (error) { mg.notify(`源稿恢复未完成：${error instanceof Error ? error.message : String(error)}`); }
}
