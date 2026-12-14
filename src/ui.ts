import { generationWaitHint } from "./ui/generation-wait";
import { categoryGroups, type CategoryMode } from "./core/slot-categories";
import type { BatchLayoutContext } from "./core/batch-layout";
import type { InputIssue, InputReport } from "./core/input-check";
import { THEME_PALETTE, paletteColor } from "./core/theme-palette";
import type { SurfaceContext } from "./core/theme-surface";
import { decodeBackgroundPixels } from "./ui/background-pixels";
import { COUPON_POPUP_IDS, manualPopupTheme, normalizeHex } from "./core/popup-theme";
import type { PopupSurfaceContext } from "./core/popup-surface";
interface SlotMeta { id: string; name: string; group?: string; backgroundRole?: string }
interface ResultRow { id: string; name: string; status: "success" | "degraded" | "failed"; messages: string[]; notes?: string[] }
let slots: SlotMeta[] = [];
let categoryView: CategoryMode = "style";
let layoutContext: BatchLayoutContext | null = null;
let arranging = false;
const expandedGroups = new Set<string>();
const slotInputs = new Map<string, HTMLInputElement>();
// New tall coupon slots start checked even when the initial list was wide.
// Remember explicit choices across category and subject-type switches.
const couponSelections = new Map<string, boolean>();
const groupControls: { input: HTMLInputElement; label: HTMLElement; ids: string[]; name: string; key: string }[] = [];
let sourceId = "";
let subjectType: "wide" | "tall" = "wide";
let changingSubject = false;
let pendingSubjectType: "wide" | "tall" | null = null;
let analyzingSubject = false;
let subjectAnalysisId = "";
let subjectSaveId = "";
function resetSubjectStep(): void {
  analyzingSubject = false; changingSubject = false;
  subjectAnalysisId = ""; subjectSaveId = ""; pendingSubjectType = null;
}
function renderSubjectType(): void {
  const disabled = visibleState !== "subject" || !sourceId || analyzingSubject || generationInProgress || arranging || changingSubject;
  for (const type of ["wide", "tall", "full"] as const) {
    const input = $("subject-type-" + type) as HTMLInputElement;
    input.checked = !!sourceId && type === pendingSubjectType;
    input.disabled = type === "full" || disabled;
  }
  $("subject-type").setAttribute("aria-busy", String(analyzingSubject));
  button("btn-confirm-subject").disabled = disabled || !pendingSubjectType || !selectedIds().length;
  button("btn-confirm-subject").textContent = changingSubject ? "正在准备生成…" : `确认并生成 ${selectedIds().length} 个资源位`;
  button("btn-back-subject").disabled = changingSubject;
}
let report: InputReport | null = null;
let reviewSourceId = "";
let generationInProgress = false;
let activeRunId = "";
let waitHintRevision = 0;
function resetWaitHint(pending = false, waitingForHost = false) {
  const revision = ++waitHintRevision, started = Date.now();
  $("gen-reassurance").textContent = "";
  if (!pending) return;
  const update = () => {
    if (!generationInProgress || revision !== waitHintRevision) return;
    $("gen-reassurance").textContent = generationWaitHint(Date.now() - started, waitingForHost);
    setTimeout(update, 1000);
  };
  setTimeout(update, 1000);
}


let visibleState: "ready" | "subject" | "generating" | "result" = "ready";
let outputSelection = false;
let checking = false;
let pendingCheckId = "";
let lastSequence = 0;
let selectionReceived = false;
let slotsReceived = false;
let handshakeAttempt = 0;
let messageSequence = 0;
let colorContext: SurfaceContext | null = null;
let applyingColor = false;
let chosenColorId = "";
const colorButtons = new Map<string, HTMLButtonElement>();
let popupContext: PopupSurfaceContext | null = null;
let popupChosenHex = "";
let applyingPopup = false;
const generationHistory: { label: string; className: string }[] = [];
const messageSession = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
function send(data: Record<string, unknown>): string {
  const message = { ...data, requestId: `${messageSession}-${++messageSequence}` };
  try { parent.postMessage(message, "*"); } catch { /* Startup handshake will retry. */ }
  try { parent.postMessage({ pluginMessage: message }, "*"); } catch { /* compatibility transport */ }
  return message.requestId;
}
function $(id: string): HTMLElement { return document.getElementById(id)!; }
function button(id: string): HTMLButtonElement { return $(id) as HTMLButtonElement; }
function text(tag: string, value: string, className?: string): HTMLElement {
  const el = document.createElement(tag);
  el.textContent = value;
  if (className) el.className = className;
  return el;
}
function show(state: "ready" | "subject" | "generating" | "result"): void {
  visibleState = state;
  for (const key of ["ready", "subject", "generating", "result"]) $("state-" + key).classList.toggle("hidden", outputSelection || key !== state);
  renderSubjectType(); renderSurfaceEditor(); renderPopupEditor(); renderLayout();
}
function selectedIds(): string[] {
  return Array.from(document.querySelectorAll<HTMLInputElement>('#slots input[type="checkbox"]:checked')).map(el => el.dataset.id!).filter(Boolean);
}
function updateGenerate(): void {
  renderSubjectType();
  button("btn-generate").disabled = !sourceId || visibleState === "subject" || checking || generationInProgress || arranging || changingSubject || !selectedIds().length;
  button("btn-generate").textContent = checking ? "正在检查…" : reviewSourceId === sourceId && !!sourceId ? "仍然生成" : `生成 ${selectedIds().length} 个资源位`;
  button("btn-recheck").disabled = checking || generationInProgress || arranging;
  button("btn-reselect").disabled = checking || generationInProgress || arranging;
  for (const group of groupControls) {
    const count = group.ids.filter(id => slotInputs.get(id)?.checked).length;
    group.input.checked = count === group.ids.length;
    group.input.indeterminate = count > 0 && count < group.ids.length;
    group.label.textContent = `${group.key ? (expandedGroups.has(group.key) ? "▾ " : "▸ ") : ""}${group.name}（${count}/${group.ids.length}）`;
  }
  $("layout-hint").textContent = `已选 ${selectedIds().length} / ${slots.length} 个，将按${categoryView === "style" ? "样式" : "业务"}分区排列`;
  renderSurfaceEditor();
  renderPopupEditor();
  renderLayout();
}
function renderPopupEditor(): void {
  $("popup-theme-panel").classList.toggle("hidden", !popupContext || generationInProgress || visibleState === "subject");
  if (!popupContext) return;
  const mode = popupContext.mode === "auto" ? "自动取色" : popupContext.mode === "manual" ? "手动修改" : popupContext.mode === "fallback" ? "暂用中性色" : "当前色彩不一致";
  $("popup-theme-scope").textContent = `${popupContext.scope === "batch" ? "本批次" : "当前"} ${popupContext.count} 个资源位 · ${mode}`;
  const popupNote = popupContext.mode === "mixed" ? "颜色不一致，应用后统一。"
    : popupContext.mode === "fallback" ? "主题色不明确，建议确认。"
    : popupContext.mode === "auto" && popupContext.candidates.length > 1 ? "主题色不够明确，建议确认。"
    : popupContext.mode === "auto" && popupContext.note.includes("彩色信息较少") ? "色彩信息较少，建议确认。" : "";
  $("popup-theme-note").textContent = popupNote;
  $("popup-theme-note").classList.toggle("hidden", !popupNote);
  let valid = false, hex = "";
  try { hex = normalizeHex(popupChosenHex); valid = true; } catch { /* unfinished hex entry */ }
  if (valid) {
    const colors = hex === popupContext.mainHex && popupContext.deepHex && popupContext.secondaryHex
      ? { deepHex: popupContext.deepHex, secondaryHex: popupContext.secondaryHex } : manualPopupTheme(hex);
    $("popup-theme-preview").style.background = `linear-gradient(to bottom, ${colors.deepHex} 10%, ${colors.secondaryHex} 50%, #FFFFFF 100%)`;
    $("popup-theme-deep-level").textContent = `10% ${colors.deepHex}`;
    $("popup-theme-secondary-level").textContent = `50% ${colors.secondaryHex}`;
    ($("popup-theme-picker") as HTMLInputElement).value = hex;
  }
  ($("popup-theme-hex") as HTMLInputElement).value = popupChosenHex;
  ($("popup-theme-picker") as HTMLInputElement).disabled = applyingPopup || generationInProgress || arranging;
  ($("popup-theme-hex") as HTMLInputElement).disabled = applyingPopup || generationInProgress || arranging;
  button("btn-apply-popup-theme").disabled = applyingPopup || generationInProgress || arranging || !valid || hex === popupContext.mainHex;
  button("btn-apply-popup-theme").textContent = applyingPopup ? "正在更新…" : "应用主题色";
}
function setPopupContext(next: PopupSurfaceContext | null): void {
  popupContext = next; applyingPopup = false; popupChosenHex = next?.mainHex || "#A0A0A0";
  $("popup-theme-message").textContent = "";
  renderPopupEditor(); renderLayout();
}
function renderSurfaceEditor(): void {
  $("theme-color-panel").classList.toggle("hidden", !colorContext || generationInProgress || visibleState === "subject");
  if (!colorContext) return;
  const chosen = colorContext.currentId ? paletteColor(colorContext.currentId) : null;
  const mode = colorContext.mode === "auto" ? "自动推荐" : colorContext.mode === "fallback" ? "暂定推荐" : colorContext.mode === "manual" ? "手动选择" : "当前底色";
  $("theme-color-current").textContent = chosen ? `${chosen.name} ${chosen.hex} · ${mode}` : colorContext.currentHex ? `${colorContext.currentHex}（非规范色）` : "多种底色";
  $("theme-color-swatch").style.backgroundColor = colorContext.currentHex || "transparent";
  $("theme-color-scope").textContent = `${colorContext.scope === "batch" ? "本批次" : "当前"} ${colorContext.count} 个资源位 · 白底不变`;
  const themeNote = colorContext.mode === "mixed" ? "底色不一致，应用后统一。"
    : !chosen ? "请选择一种规范底色。"
    : colorContext.mode === "fallback" ? "推荐色不明确，建议确认。"
    : colorContext.note.includes("接近") ? "有相近色系，可改选。" : "";
  $("theme-color-note").textContent = themeNote;
  $("theme-color-note").classList.toggle("hidden", !themeNote);
  for (const [id, item] of colorButtons) {
    item.setAttribute("aria-pressed", String(id === chosenColorId));
    item.disabled = applyingColor || generationInProgress || arranging;
  }
  button("btn-apply-theme-color").disabled = applyingColor || generationInProgress || arranging || !chosenColorId || chosenColorId === colorContext.currentId;
  button("btn-apply-theme-color").textContent = applyingColor ? "正在更新…" : "统一应用底色";
}
function setSurfaceContext(next: SurfaceContext | null): void {
  colorContext = next; applyingColor = false;
  chosenColorId = next?.currentId || "";
  $("theme-color-message").textContent = "";
  renderSurfaceEditor(); renderLayout();
}
function clearReview(): void {
  report = null; reviewSourceId = "";
  $("input-check").classList.add("hidden");
  $("check-issues").textContent = "";
  $("check-message").textContent = "";
}
function renderSlots(): void {
  const container = $("slots"), previous = new Set(selectedIds()), first = !container.children.length;
  for (const id of COUPON_POPUP_IDS) {
    const input = slotInputs.get(id);
    if (input) couponSelections.set(id, input.checked);
  }
  container.textContent = ""; slotInputs.clear(); groupControls.length = 0;
  for (const mode of ["style", "business"] as const) {
    const tab = button(`tab-${mode}`);
    tab.setAttribute("aria-selected", String(mode === categoryView));
    tab.tabIndex = mode === categoryView ? 0 : -1;
  }
  container.setAttribute("aria-labelledby", `tab-${categoryView}`);
  for (const category of categoryGroups(slots, categoryView)) {
    const key = `${categoryView}-${category.id}`;
    const group = text("div", "", "slot-group");
    const row = text("div", "", "slot-group-row");
    const groupInput = document.createElement("input"); groupInput.type = "checkbox";
    groupInput.setAttribute("aria-label", `选择全部${category.name}资源位`);
    const toggle = document.createElement("button"); toggle.type = "button"; toggle.className = "slot-group-toggle";
    toggle.setAttribute("aria-expanded", String(expandedGroups.has(key)));
    const members = text("div", "", "slot-group-members"); members.id = `category-${key}`;
    members.classList.toggle("hidden", !expandedGroups.has(key));
    toggle.setAttribute("aria-controls", members.id);
    toggle.onclick = () => {
      if (expandedGroups.has(key)) expandedGroups.delete(key); else expandedGroups.add(key);
      members.classList.toggle("hidden", !expandedGroups.has(key));
      toggle.setAttribute("aria-expanded", String(expandedGroups.has(key))); updateGenerate();
    };
    groupInput.onchange = () => {
      category.members.forEach(slot => { slotInputs.get(slot.id)!.checked = groupInput.checked; }); updateGenerate();
    };
    groupControls.push({ input: groupInput, label: toggle, ids: category.members.map(s => s.id), name: category.name, key });
    row.appendChild(groupInput); row.appendChild(toggle); group.appendChild(row);
    const sections = categoryView === "style" && category.id === "popup"
      ? [
        { name: "基础弹窗", slots: category.members.filter(slot => !COUPON_POPUP_IDS.includes(slot.id)) },
        { name: "破型弹窗", slots: category.members.filter(slot => COUPON_POPUP_IDS.includes(slot.id)) },
      ] : [{ name: "", slots: category.members }];
    for (const section of sections) {
      if (!section.slots.length) continue;
      let list = members;
      if (section.name) {
        const subgroup = text("div", "", "slot-subgroup");
        const heading = document.createElement("label"); heading.className = "slot-subgroup-title";
        const check = document.createElement("input"); check.type = "checkbox";
        check.setAttribute("aria-label", `选择全部${section.name}资源位`);
        const name = text("span", section.name);
        check.onchange = () => {
          section.slots.forEach(slot => { slotInputs.get(slot.id)!.checked = check.checked; }); updateGenerate();
        };
        groupControls.push({ input: check, label: name, ids: section.slots.map(slot => slot.id), name: section.name, key: "" });
        heading.appendChild(check); heading.appendChild(name); subgroup.appendChild(heading);
        list = text("div", "", "slot-subgroup-members"); subgroup.appendChild(list); members.appendChild(subgroup);
      }
      for (const slot of section.slots) {
        const label = document.createElement("label"); label.className = "slot";
        const input = document.createElement("input"); input.type = "checkbox";
        input.checked = COUPON_POPUP_IDS.includes(slot.id) ? couponSelections.get(slot.id) ?? true
          : first ? slot.id !== "top-banner-1125x840" : previous.has(slot.id);
        input.dataset.id = slot.id; input.onchange = updateGenerate;
        slotInputs.set(slot.id, input);
        label.appendChild(input); label.appendChild(text("span", slot.name)); list.appendChild(label);
      }
    }
    group.appendChild(members); container.appendChild(group);
  }
  updateGenerate();
}
function renderLayout(): void {
  $("layout-panel").classList.toggle("hidden", generationInProgress || visibleState === "subject" || !layoutContext?.count);
  const mode = layoutContext?.mode;
  $("layout-scope").textContent = layoutContext ? `本批次 ${layoutContext.count} 个 · ${mode ? `按${mode === "style" ? "样式" : "业务"}` : "未分类"}` : "未选择结果";
  for (const view of ["style", "business"] as const) {
    button(`btn-layout-${view}`).disabled = !layoutContext || arranging || generationInProgress || applyingColor || applyingPopup;
  }
}
function setLayoutContext(next: BatchLayoutContext | null, note?: string): void {
  if (next?.token !== layoutContext?.token) $("layout-message").textContent = "";
  layoutContext = next;
  $("layout-note").textContent = next ? "仅移动位置，保留修改。" : note || "选中一张生成结果，即可重排整批。";
  renderLayout();
}
function renderIssue(issue: InputIssue): HTMLElement {
  const row = document.createElement("div"); row.className = "issue";
  row.appendChild(text("strong", issue.title));
  row.appendChild(text("p", issue.message));
  const details = document.createElement("details");
  details.appendChild(text("summary", "处理建议"));
  details.appendChild(text("p", issue.suggestion, "muted"));
  for (const target of issue.targets) details.appendChild(text("p", target.path, "issue-path"));
  row.appendChild(details);
  for (const target of issue.targets) {
    const locate = document.createElement("button"); locate.className = "locate"; locate.type = "button";
    locate.textContent = issue.targets.length > 1 ? `定位：${target.label}` : "定位图层";
    locate.onclick = () => {
      if (!report || checking || generationInProgress) return;
      send({ type: "locate-input", sourceId: report.source.id, nodeId: target.nodeId });
    };
    row.appendChild(locate);
  }
  return row;
}
function renderReport(): void {
  if (!report || report.source.id !== sourceId) return;
  if (!report.issues.length) {
    clearReview();
    updateGenerate();
    return;
  }
  reviewSourceId = sourceId;
  $("input-check").classList.remove("hidden");
  $("check-status").textContent = `发现 ${report.issues.length} 项输入提示`;
  $("check-message").textContent = "可以修改后再次检查，也可以直接生成。";
  const container = $("check-issues"); container.textContent = "";
  // Keep the ready panel compact. Longer reports remain available on demand.
  report.issues.forEach((issue, index) => {
    if (index === 0) container.appendChild(renderIssue(issue));
    else {
      let extra = container.querySelector("details.more-issues");
      if (!extra) {
        extra = document.createElement("details"); extra.className = "more-issues";
        extra.appendChild(text("summary", `其余 ${report!.issues.length - 1} 项提示`)); container.appendChild(extra);
      }
      extra.appendChild(renderIssue(issue));
    }
  });
  updateGenerate();
}
function connect(): void {
  if (selectionReceived && slotsReceived) { $("connection-note").classList.add("hidden"); return; }
  if (handshakeAttempt++ >= 4) {
    $("connection-note").textContent = "面板连接尚未完成，请点击“重新检测选中”重试，或重新打开插件。";
    $("connection-note").classList.remove("hidden");
    return;
  }
  send({ type: "ping" });
  send({ type: "get-slots" });
  send({ type: "check-selection" });
  setTimeout(connect, 800);
}
function resultLine(row: ResultRow): HTMLElement {
  const icon = row.status === "success" ? "✅" : row.status === "degraded" ? "⚠️" : "❌";
  return text("div", `${icon} ${row.name}${row.messages.length ? "（" + row.messages.join("，") + "）" : ""}`,
    row.status === "success" ? "s" : row.status === "degraded" ? "d" : "f");
}
function appendGenerationLine(line: HTMLElement): void {
  generationHistory.push({ label: line.textContent || "", className: line.className });
  const log = $("gen-log");
  log.appendChild(line);
  log.scrollTop = log.scrollHeight;
}
function summarizedGenerationLines(results: ResultRow[]): { label: string; className: string }[] {
  const lines: { label: string; className: string }[] = [];
  const completed = generationHistory.filter(line => line.label.startsWith("✓ ")).map(line => line.label);
  const checked = completed.some(label => label.includes("输入检查"));
  const parsed = completed.some(label => label.includes("读取输入结构"));
  if (checked || parsed) lines.push({ label: checked && parsed ? "✓ 输入检查与结构读取" : checked ? "✓ 输入检查" : "✓ 读取输入结构", className: "s" });
  if (completed.some(label => /分析主题底色|分析主题渐变色/.test(label))) lines.push({ label: "✓ 主题色分析", className: "s" });
  if (completed.some(label => /加载固定文案字体|重建固定布局|应用固定蒙版|适配主题分组/.test(label)))
    lines.push({ label: "✓ 固定素材处理", className: "s" });
  const groups = categoryGroups(results, categoryView);
  for (const group of groups) {
    const success = group.members.filter(row => row.status === "success").length;
    const degraded = group.members.filter(row => row.status === "degraded").length;
    const failed = group.members.filter(row => row.status === "failed").length;
    const detail = [`${success} 正常`, degraded ? `${degraded} 需检查` : "", failed ? `${failed} 失败` : ""].filter(Boolean).join("，");
    lines.push({ label: `${failed ? "❌" : degraded ? "⚠️" : "✅"} ${group.name}：${detail}`,
      className: failed ? "f" : degraded ? "d" : "s" });
  }
  for (const row of results.filter(row => !groups.length || row.status !== "success")) {
    const line = resultLine(row);
    lines.push({ label: line.textContent || "", className: line.className });
  }
  return lines;
}
window.addEventListener("message", async (event: MessageEvent) => {
  const msg = event.data?.pluginMessage || event.data;
  if (!msg?.type) return;
  if (msg.type === "analyze-theme-background") {
    try { send({ type: "theme-background-sampled", analysisId: msg.analysisId, pixels: await decodeBackgroundPixels(msg.bytes) }); }
    catch (error) { send({ type: "theme-background-sampled", analysisId: msg.analysisId,
      reason: error instanceof Error ? error.message : String(error) }); }
    return;
  }
  if (msg.type === "layout-context") { setLayoutContext(msg.context || null, msg.note); return; }
  if (msg.type === "layout-updated") {
    if (msg.context?.token !== layoutContext?.token) return;
    arranging = false; setLayoutContext(msg.context); updateGenerate();
    $("layout-message").textContent = `已重排 ${msg.count} 个`; return;
  }
  if (msg.type === "layout-error") {
    if (msg.contextToken && msg.contextToken !== layoutContext?.token) return;
    arranging = false; $("layout-message").textContent = msg.reason; updateGenerate(); return;
  }
  if (msg.type === "theme-color-context") { setSurfaceContext(msg.context || null); return; }
  if (msg.type === "popup-theme-context") { setPopupContext(msg.context || null); return; }
  if (msg.type === "popup-theme-updated") {
    if (msg.context?.token !== popupContext?.token) return;
    setPopupContext(msg.context);
    $("popup-theme-message").textContent = `已更新 ${msg.count} 个资源位的两档主题色，底部保持纯白`;
    return;
  }
  if (msg.type === "popup-theme-error") {
    if (msg.contextToken && msg.contextToken !== popupContext?.token) return;
    applyingPopup = false; $("popup-theme-message").textContent = msg.reason; renderPopupEditor(); renderLayout(); return;
  }
  if (msg.type === "theme-color-updated") {
    if (msg.context?.token !== colorContext?.token) return;
    setSurfaceContext(msg.context);
    $("theme-color-message").textContent = `已更新 ${msg.count} 个资源位的背景色`;
    return;
  }
  if (msg.type === "theme-color-error") {
    if (msg.contextToken && msg.contextToken !== colorContext?.token) return;
    applyingColor = false; $("theme-color-message").textContent = msg.reason; renderSurfaceEditor(); renderLayout(); return;
  }
  if (msg.type === "ready") {
    if (msg.buildVersion) $("build-version").textContent = "构建版本：" + msg.buildVersion;
    send({ type: "get-slots" });
    if (!generationInProgress) send({ type: "check-selection" });
  }
  if (msg.type === "slots-list") {
    slotsReceived = true; subjectType = msg.subjectType === "tall" ? "tall" : "wide";
    slots = msg.slots; renderSlots();
  }
  if (msg.type === "subject-analysis" || msg.type === "subject-analysis-error") {
    if (visibleState !== "subject" || !analyzingSubject || msg.requestId !== subjectAnalysisId || msg.sourceId !== sourceId) return;
    analyzingSubject = false; subjectAnalysisId = "";
    const recommendation = msg.type === "subject-analysis" ? msg.recommendation : null;
    pendingSubjectType = recommendation === "full" ? "tall"
      : recommendation === "wide" || recommendation === "tall" ? recommendation : null;
    $("subject-intro").textContent = pendingSubjectType ? "已为你推荐构图类型，可根据画面调整。"
      : "暂未识别出明确的构图类型，请手动选择。";
    updateGenerate();
  }
  if (msg.type === "subject-type-error" || msg.type === "subject-type-saved") {
    if (visibleState !== "subject" || !changingSubject || msg.requestId !== subjectSaveId || msg.sourceId !== sourceId) return;
    changingSubject = false; subjectSaveId = "";
    if (msg.type === "subject-type-error") { $("subject-message").textContent = msg.reason; updateGenerate(); }
    else if (msg.subjectType === pendingSubjectType) { subjectType = msg.subjectType; startGeneration(); }
    else { $("subject-message").textContent = "构图类型已变化，请重新确认。"; updateGenerate(); }
  }
  if (msg.type === "selection-status") {
    if (msg.sequence < lastSequence) return;
    lastSequence = msg.sequence;
    const wasOutputSelection = outputSelection;
    outputSelection = msg.selectionKind === "output";
    if (wasOutputSelection && !outputSelection && !generationInProgress) visibleState = "ready";
    show(visibleState);
    selectionReceived = true;
    const nextId = msg.ok ? msg.nodeId : "";
    if (sourceId !== nextId) {
      clearReview(); checking = false; pendingCheckId = ""; resetSubjectStep();
      if (visibleState === "subject") show("ready");
    }
    sourceId = nextId;
    $("selection-label").textContent = msg.ok ? msg.name : msg.reason;
    $("selection-label").className = msg.ok ? "ok" : "muted";
    $("groups").textContent = msg.ok ? `${msg.width}×${msg.height}` : "";
    updateGenerate();
  }
  if (selectionReceived && slotsReceived) $("connection-note").classList.add("hidden");
  if (msg.type === "input-report" || msg.type === "input-check-failed") {
    if (msg.sequence < lastSequence) return;
    const responseSourceId = msg.report?.source.id || msg.sourceId;
    if (responseSourceId !== sourceId) return;
    if (checking && msg.requestId && msg.requestId !== pendingCheckId) return;
    lastSequence = msg.sequence;
    checking = false; pendingCheckId = "";
    if (msg.type === "input-report") { report = msg.report; renderReport(); }
    else {
      report = null; reviewSourceId = sourceId;
      $("input-check").classList.remove("hidden");
      $("check-status").textContent = "输入检查未完成";
      $("check-issues").textContent = "";
      $("check-message").textContent = `${msg.reason}。可以再次检查，也可以尝试直接生成。`;
      updateGenerate();
    }
  }
  if (msg.type === "input-located") $("check-message").textContent = `已定位：${msg.name}。仍使用原源开屏生成。`;
  if (msg.type === "input-locate-error") $("check-message").textContent = msg.reason;
  if (msg.type === "generate-review") { generationInProgress = false; resetWaitHint(); show("ready"); updateGenerate(); }
  if (msg.type === "generation-operation" && generationInProgress && msg.event.runId === activeRunId) {
    const event = msg.event;
    resetWaitHint(event.status === "start", event.waitingForHost === true);
    $("gen-label").textContent = event.status === "start" ? `${event.slot}：${event.operation}` :
      `${event.operation} · ${event.status === "success" ? "完成" : event.reason || "已结束"}`;
  }
  if (msg.type === "generation-stage" && generationInProgress) {
    resetWaitHint(msg.status !== "success");
    if (msg.status === "success") {
      const label = String(msg.label).replace(/^正在/, "").replace(/…$/, "");
      appendGenerationLine(text("div", `✓ ${label}`, "s"));
      $("gen-label").textContent = `${label} · 完成`;
    } else $("gen-label").textContent = String(msg.label).replace(/…$/, "");
  }
  if (msg.type === "progress") {
    resetWaitHint();
    $("gen-fill").style.width = `${Math.round(msg.done / msg.total * 100)}%`;
    $("gen-label").textContent = `正在生成 ${msg.done} / ${msg.total}`;
    appendGenerationLine(resultLine(msg.result));
  }
  if (msg.type === "generate-done") {
    generationInProgress = false;
    resetWaitHint();
    setLayoutContext(msg.layoutContext || null);
    const layoutWarning = (msg.warnings || []).find((w: string) => w.startsWith("分类排列未完成"));
    if (layoutWarning) $("layout-message").textContent = layoutWarning;
    setSurfaceContext(msg.surfaceContext || null);
    setPopupContext(msg.popupThemeContext || null);
    const summary = [`${msg.stopped ? "已停止 · " : ""}已生成 ${msg.ok + msg.degraded} 个`];
    if (msg.degraded) summary.push(`${msg.degraded} 个需检查`);
    if (msg.failed) summary.push(`${msg.failed} 个失败`);
    $("result-summary").textContent = summary.join(" · ");
    const summarized = summarizedGenerationLines(msg.results as ResultRow[]);
    ($("result-details") as HTMLDetailsElement).open = false;
    $("result-details").classList.toggle("hidden", !summarized.length);
    $("result-details-label").textContent = "完成内容";
    $("result-log").textContent = "";
    for (const line of summarized) $("result-log").appendChild(text("div", line.label, line.className));
    const noted = (msg.results as ResultRow[]).filter(row => row.notes?.length);
    if (noted.length) {
      const details = document.createElement("details");
      details.className = "muted";
      details.appendChild(text("summary", `布局参考信息（${noted.length} 个，不计入需检查）`));
      for (const row of noted) details.appendChild(text("div", `${row.name}：${row.notes!.join("；")}`));
      $("result-log").appendChild(details);
    }
    updateGenerate(); show("result");
  }
  if (msg.type === "generate-error") {
    generationInProgress = false;
    resetWaitHint();
    $("result-summary").textContent = "❌ " + msg.reason;
    $("result-log").textContent = "";
    $("result-details").classList.add("hidden");
    updateGenerate(); show("result");
  }
});
for (const type of ["wide", "tall"] as const) {
  const input = $("subject-type-" + type) as HTMLInputElement;
  input.onchange = () => {
    if (!input.checked || input.disabled || visibleState !== "subject") return;
    pendingSubjectType = type;
    $("subject-message").textContent = "";
    updateGenerate();
  };
}
button("btn-generate").onclick = () => {
  if (!sourceId || visibleState === "subject" || checking || generationInProgress || arranging || changingSubject || !selectedIds().length) return;
  resetSubjectStep(); analyzingSubject = true;
  $("subject-intro").textContent = "正在根据画面主体匹配构图类型。";
  $("subject-message").textContent = "";
  show("subject"); updateGenerate();
  $("subject-legend").focus?.();
  const requestId = subjectAnalysisId = send({ type: "analyze-subject", sourceId });
  setTimeout(() => {
    if (visibleState !== "subject" || subjectAnalysisId !== requestId || !analyzingSubject) return;
    analyzingSubject = false; subjectAnalysisId = "";
    $("subject-intro").textContent = "识别暂未完成，你可以手动选择构图类型。";
    updateGenerate();
  }, 10000);
};
button("btn-back-subject").onclick = () => {
  if (visibleState !== "subject" || changingSubject) return;
  resetSubjectStep(); show("ready"); updateGenerate(); button("btn-generate").focus?.();
};
button("btn-confirm-subject").onclick = () => {
  if (button("btn-confirm-subject").disabled || visibleState !== "subject" || !pendingSubjectType) return;
  changingSubject = true; $("subject-message").textContent = ""; updateGenerate();
  const requestId = subjectSaveId = send({ type: "set-subject-type", sourceId, subjectType: pendingSubjectType });
  setTimeout(() => {
    if (visibleState !== "subject" || subjectSaveId !== requestId || !changingSubject) return;
    changingSubject = false; subjectSaveId = "";
    $("subject-message").textContent = "暂未收到确认，请重试。"; updateGenerate();
  }, 10000);
};
function startGeneration(): void {
  if (!sourceId || generationInProgress || !selectedIds().length) return;
  generationInProgress = true;
  resetWaitHint(true);
  generationHistory.length = 0;
  $("gen-log").textContent = ""; $("gen-fill").style.width = "0%";
  $("gen-label").textContent = "正在检查输入";
  show("generating"); updateGenerate();
  activeRunId = send({ type: "generate", subjectType, categoryMode: categoryView, sourceId, selectedIds: selectedIds(), allowInputIssues: reviewSourceId === sourceId,
    backgroundAlignment: ($("background-alignment-center") as HTMLInputElement).checked ? "center" : "top" });
}
button("btn-recheck").onclick = () => {
  if (!sourceId || checking || generationInProgress) return;
  checking = true; $("check-message").textContent = "正在再次检查…"; updateGenerate();
  pendingCheckId = send({ type: "check-source", sourceId });
};
button("btn-reselect").onclick = () => {
  handshakeAttempt = 0; selectionReceived = false; slotsReceived = false; connect();
};
for (const [id, checked] of [["select-all", true], ["select-none", false]] as const) {
  $(id).onclick = e => {
    e.preventDefault(); slotInputs.forEach(input => { input.checked = checked; }); updateGenerate();
  };
}
for (const mode of ["style", "business"] as const) {
  button(`tab-${mode}`).onclick = () => {
    if (generationInProgress || arranging || categoryView === mode) return;
    categoryView = mode; renderSlots();
  };
  button(`tab-${mode}`).onkeydown = event => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === "Home" ? "style" : event.key === "End" ? "business" : mode === "style" ? "business" : "style";
    button(`tab-${next}`).click(); button(`tab-${next}`).focus();
  };
  button(`btn-layout-${mode}`).onclick = () => {
    if (!layoutContext || arranging || generationInProgress || applyingColor || applyingPopup) return;
    arranging = true; $("layout-message").textContent = "重排中…"; updateGenerate();
    send({ type: "reorder-outputs", contextToken: layoutContext.token, categoryMode: mode });
  };
}
button("btn-again").onclick = () => {
  clearReview(); show("ready"); send({ type: "check-selection" }); updateGenerate();
};
for (const color of THEME_PALETTE) {
  const choice = document.createElement("button"); choice.type = "button"; choice.className = "theme-color-choice";
  choice.style.backgroundColor = color.hex;
  choice.title = `${color.name} ${color.hex}`; choice.setAttribute("aria-label", choice.title);
  choice.setAttribute("aria-pressed", "false");
  choice.onclick = () => { if (!applyingColor && !generationInProgress && !arranging) { chosenColorId = color.id; renderSurfaceEditor(); } };
  const option = text("div", "", "theme-color-option");
  option.appendChild(choice); option.appendChild(text("span", color.hex, "theme-color-hex"));
  colorButtons.set(color.id, choice); $("theme-color-choices").appendChild(option);
}
button("btn-apply-theme-color").onclick = () => {
  if (!colorContext || applyingColor || generationInProgress || arranging || !chosenColorId || chosenColorId === colorContext.currentId) return;
  applyingColor = true; $("theme-color-message").textContent = ""; renderSurfaceEditor(); renderLayout();
  send({ type: "apply-theme-color", contextToken: colorContext.token, themeColorId: chosenColorId });
};
for (const id of ["popup-theme-picker", "popup-theme-hex"]) {
  ($(id) as HTMLInputElement).oninput = () => {
    if (!applyingPopup && !generationInProgress && !arranging) {
      popupChosenHex = ($(id) as HTMLInputElement).value;
      $("popup-theme-message").textContent = "";
      renderPopupEditor();
    }
  };
}
button("btn-apply-popup-theme").onclick = () => {
  if (!popupContext || applyingPopup || generationInProgress || arranging) return;
  let hex: string;
  try { hex = normalizeHex(popupChosenHex); }
  catch { $("popup-theme-message").textContent = "请输入六位主题色，如 #8B5CF6"; return; }
  if (hex === popupContext.mainHex) return;
  applyingPopup = true; renderPopupEditor(); renderLayout();
  send({ type: "apply-popup-theme", contextToken: popupContext.token, themeMainHex: hex });
};
connect();
