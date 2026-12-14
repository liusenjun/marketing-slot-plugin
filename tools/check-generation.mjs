import assert from 'node:assert/strict';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { validSource, image, node } from './helpers/input-fixtures.mjs';
const projectRoot = fileURLToPath(new URL('../', import.meta.url));
async function bundle(entry, replacements = {}) {
  const r = await build({ absWorkingDir: projectRoot, entryPoints: [entry], bundle: true, write: false, platform: 'node', format: 'cjs',
    plugins: [{ name: 'test-host', setup(api) {
      for (const [path, contents] of Object.entries(replacements)) api.onLoad({ filter: new RegExp(path.replaceAll('.', '\\.') + '$') }, () => ({ contents, loader: 'ts' }));
    } }] });
  return r.outputFiles[0].text;
}
const source = validSource();
const baseReport = { source: { id: source.id, name: source.name, width: 1242, height: 2688 },
  canGenerate: true, errors: 0, warnings: 0, issues: [], notes: [], decorGroups: 1 };
const badReport = { ...baseReport, canGenerate: false, errors: 1, issues: [{ code: 'missing-role', severity: 'error',
  title: '缺少标题', message: '未识别到标题组', suggestion: '请检查 @title',
  targets: [{ nodeId: source.id, label: source.name, path: source.name }] }] };
const html = readFileSync(new URL('../src/ui.html', import.meta.url), 'utf8');
const htmlIds = new Set([...html.matchAll(/id="([^"]+)"/g)].map(m => m[1]));
const makeElement = (hidden = false) => {
  const classes = new Set(hidden ? ['hidden'] : []);
  return { children: [], dataset: {}, style: {}, className: '',
    classList: { add: key => classes.add(key), remove: key => classes.delete(key), contains: key => classes.has(key),
      toggle(key, enabled) { if (enabled ?? !classes.has(key)) classes.add(key); else classes.delete(key); } },
    appendChild(child) { this.children.push(child); }, setAttribute() {},
    querySelector() { return this.children.find(c => c.className === 'more-issues') || null; },
    get textContent() { return this._text || ''; }, set textContent(v) { this._text = v; this.children = []; },
    set innerHTML(v) { throw Error('Names must be rendered as text'); },
  };
};
const elements = new Map();
const element = id => {
  assert.ok(htmlIds.has(id), `missing UI element ${id}`);
  if (!elements.has(id)) elements.set(id, makeElement(['input-check', 'connection-note'].includes(id)));
  return elements.get(id);
};
const checked = [{ dataset: { id: 'splash-1242x2208' }, checked: true }];
const sent = [], timers = [];
let receiveUI;
vm.runInNewContext(await bundle('src/ui.ts'), {
  document: { getElementById: element, querySelectorAll: () => checked.filter(i => i.checked), createElement: () => makeElement() },
  window: { addEventListener(type, callback) { if (type === 'message') receiveUI = callback; } },
  setTimeout: callback => timers.push(callback),
  parent: { postMessage: msg => sent.push(msg) },
});
assert.equal(element('input-check').classList.contains('hidden'), true);
assert.ok(!sent.some(m => m.type === 'check-source'), 'opening must not perform a full input check');
const beforeRetry = sent.length;
timers.shift()(); // model a lost initial startup handshake
assert.ok(sent.length > beforeRetry, 'startup retries lost messages');
receiveUI({ data: { type: 'selection-status', ok: true, nodeId: source.id, name: '<img src=x onerror=bad()>', width: 1242, height: 2688, sequence: 1 } });
assert.equal(element('selection-label').textContent, '<img src=x onerror=bad()>');
assert.equal(element('btn-generate').disabled, false, 'a selected Frame can start without a report');
sent.length = 0;
function confirmGeneration() {
  const analysis = sent.findLast(m => m.type === 'analyze-subject');
  receiveUI({ data: { type: 'subject-analysis', sourceId: source.id, requestId: analysis.requestId, recommendation: 'wide' } });
  element('btn-confirm-subject').onclick(); element('btn-confirm-subject').onclick();
  const save = sent.findLast(m => m.type === 'set-subject-type');
  receiveUI({ data: { type: 'subject-type-saved', sourceId: source.id, requestId: save.requestId, subjectType: 'wide' } });
  return sent.findLast(m => m.type === 'generate');
}
element('btn-generate').onclick(); element('btn-generate').onclick();
assert.equal(sent.length, 2);
assert.equal(sent[0].requestId, sent[1].pluginMessage.requestId);
assert.equal(sent[0].type, 'analyze-subject');
assert.ok(!sent.some(m => m.type === 'generate'), 'first click never generates');
const firstRequest = confirmGeneration();
assert.equal(firstRequest.allowInputIssues, false);
assert.equal(firstRequest.backgroundAlignment, 'top', 'top alignment is the default');
receiveUI({ data: { type: 'input-report', report: badReport, sequence: 2 } });
receiveUI({ data: { type: 'generate-review' } });
assert.equal(element('input-check').classList.contains('hidden'), false);
assert.equal(element('btn-generate').disabled, false, 'input issues must not lock generation');
assert.equal(element('btn-generate').textContent, '仍然生成');
element('btn-recheck').onclick();
const recheck = sent.at(-2);
assert.equal(recheck.type, 'check-source');
receiveUI({ data: { type: 'input-report', report: badReport, requestId: recheck.requestId, sequence: 3 } });
assert.equal(element('btn-generate').disabled, false, 'unchanged issues can still be generated');
element('background-alignment-center').checked = true;
element('btn-generate').onclick();
const continueRequest = confirmGeneration();
assert.equal(continueRequest.allowInputIssues, true);
assert.equal(continueRequest.backgroundAlignment, 'center', 'radio choice reaches generation');
receiveUI({ data: { type: 'generation-stage', label: '正在加载固定文案字体：测试字体' } });
assert.equal(element('gen-label').textContent, '正在加载固定文案字体：测试字体');
assert.equal(element('gen-log').children.length, 0, 'a started step is not yet successful');
receiveUI({ data: { type: 'generation-stage', label: '正在加载固定文案字体：测试字体', status: 'success' } });
assert.equal(element('gen-log').children[0].textContent, '✓ 加载固定文案字体：测试字体');
assert.match(element('gen-label').textContent, /完成/);
const liveRunId = sent.filter(m => m.type === 'generate').at(-1).requestId;
receiveUI({data:{type:'generation-operation',event:{runId:'stale',operation:'wrong',status:'start',at:Date.now()}}});
assert.ok(!element('gen-label').textContent.includes('wrong'));
receiveUI({data:{type:'generation-operation',event:{runId:liveRunId,slot:'弹窗',operation:'导入固定图片',status:'start',at:Date.now()}}});
assert.match(element('gen-label').textContent,/导入固定图片/);
assert.ok(!htmlIds.has('btn-stop-generation'));
assert.ok(!htmlIds.has('gen-wait'));
assert.ok(!htmlIds.has('run-diagnostics'));
for (let i = 0; i < 50; i++) receiveUI({ data: { type: 'generation-stage', label: `正在加载固定文案字体：字体${i}`, status: 'success' } });
receiveUI({ data: { type: 'generate-done', stopped:true, results: [], ok: 1, degraded: 0 } });
assert.match(element('result-summary').textContent,/已停止/);
assert.equal(element('result-details').open, false, 'completed steps start collapsed');
assert.equal(element('result-details-label').textContent, '完成内容');
assert.equal(element('result-log').children[0].textContent, '✓ 固定素材处理');
assert.equal(element('result-log').children.length, 1, 'many font operations are summarized into one step');
receiveUI({ data: { type: 'generate-done', results: [{ id: 'splash-640x960', name: '开屏_640×960', status: 'failed', messages: ['字体不可用'] }], ok: 0, degraded: 0, failed: 1,
  slowestHostOperations: [{ slot: '开屏_640×960', operation: '加载固定字体', elapsedMs: 120500 }],
  imageTimings: [{ slot: '开屏_640×960', assetKey: 'image-1', phase: 'create', elapsedMs: 120400 }] } });
assert.equal(element('result-details-label').textContent, '完成内容');
assert.ok(element('result-log').children.some(line => line.textContent.includes('字体不可用')));
assert.ok(element('result-log').children.every(line => !line.textContent.includes('耗时') && !line.textContent.includes('毫秒')));
receiveUI({ data: { type: 'generate-done', results: [
  { id: 'splash-640x960', name: '开屏_640×960', status: 'success', messages: [], notes: ['标题与主体的矩形外框重叠，未判定实际遮挡'] },
  { id: 'address-710x110', name: '地址栏', status: 'degraded', messages: ['已使用内置默认车辆图'] },
], ok: 1, degraded: 1, failed: 0 } });
assert.equal(element('result-summary').textContent, '已生成 2 个 · 1 个需检查');
const referenceDetails=element('result-log').children.find(n=>n.className==='muted' && n.children.length);
assert.ok(referenceDetails);
assert.ok(!referenceDetails.open, 'geometry notes are collapsed by default');
assert.match(referenceDetails.children[0].textContent,/不计入需检查/);
assert.match(referenceDetails.children[1].textContent,/未判定实际遮挡/);
assert.ok(element('result-log').children.some(n=>n.className==='d' && n.textContent.includes('默认车辆图')), 'real degradation remains visible');
element('btn-again').onclick();
assert.equal(element('input-check').classList.contains('hidden'), true);
element('btn-generate').onclick();
const secondRequest = confirmGeneration();
assert.notEqual(secondRequest.requestId, firstRequest.requestId);
receiveUI({ data: { type: 'generate-error', reason: 'test' } });
element('btn-generate').onclick();
const busyRequest = confirmGeneration();
assert.notEqual(busyRequest.requestId, secondRequest.requestId);

// Sandbox: the UI bridge may only exist after showUI. Clean inputs generate
// once; delayed duplicates and extra clicks while busy cannot restart work.
const messages = [], events = new Map();
const ui = { postMessage: msg => messages.push(msg) };
const page = node('页面', { type: 'PAGE', children: [source], selection: [source] });
let runs = 0, finish, focused, receivedOptions, uiReady = false;
vm.runInNewContext(await bundle('src/code.ts', {
  'core/generator.ts': 'export const generateAll = (...args) => globalThis.__generateAll(...args);',
}), { __html__: '', setTimeout() {},
  mg: { showUI() { uiReady = true; }, get ui() { return uiReady ? ui : undefined; },
    document: { currentPage: page }, notify() {}, on: (type, callback) => events.set(type, callback),
    viewport: { scrollAndZoomIntoView(nodes) { focused = nodes; } } },
  __generateAll: (...args) => { runs++; receivedOptions = args[3]; return new Promise(resolve => {
    finish = () => resolve({ results: [], ctx: { warnings: [] } });
  }); },
});
assert.equal(uiReady, true, 'panel opens before accessing UI bridge');
assert.equal(typeof ui.onmessage, 'function', 'handler registered after panel initialization');
assert.equal(messages.length, 0, 'do not send messages before the panel connects');
await ui.onmessage({ type: 'ping' });
await ui.onmessage({ type: 'get-slots' });
await ui.onmessage({ type: 'check-selection' });
assert.ok(events.has('selectionchange'), 'selection listeners bind after panel connection');
assert.equal(messages.some(m => m.type === 'input-report'), false, 'startup only checks selection');
let pending = ui.onmessage(firstRequest);
await ui.onmessage({ pluginMessage: firstRequest });
assert.equal(runs, 1);
receivedOptions.runtime.record('弹窗-3张券', '导入固定图片：券花 / image-1', 'success', 120500);
finish(); await pending;
assert.equal(messages.findLast(m => m.type === 'generate-done').slowestHostOperations[0].elapsedMs, 120500);
await ui.onmessage(firstRequest); await ui.onmessage({ pluginMessage: firstRequest });
assert.equal(runs, 1);
pending = ui.onmessage(secondRequest);
assert.equal(runs, 2);
await ui.onmessage(busyRequest);
finish(); await pending;
await ui.onmessage(busyRequest);
assert.equal(runs, 2);

// Unmodified bad input can proceed after the report, while locating/rechecking
// remains read-only and keeps the parent source pinned.
const orphan = image('散落图层'); source.children.push(orphan);
await ui.onmessage({ ...firstRequest, requestId: 'review-issues' });
assert.equal(runs, 2); assert.equal(messages.at(-1).type, 'generate-review');
const beforeLocate = structuredClone(source);
await ui.onmessage({ type: 'locate-input', sourceId: source.id, nodeId: orphan.id, requestId: 'locate' });
assert.equal(page.selection[0], orphan); assert.equal(focused[0], orphan);
events.get('selectionchange')();
await new Promise(resolve=>setImmediate(resolve)); // subject settings load asynchronously
assert.equal(messages.at(-1).nodeId, source.id);
await ui.onmessage({ type: 'check-source', sourceId: source.id, requestId: 'recheck-unchanged' });
assert.equal(messages.at(-1).report.errors, 1);
assert.deepEqual(source, beforeLocate);
pending = ui.onmessage({ ...continueRequest, requestId: 'force-unchanged' });
assert.equal(runs, 3); assert.equal(receivedOptions.allowInputIssues, true);
finish(); await pending;
assert.deepEqual(source, beforeLocate, 'continuation does not repair the source');
source.children.pop();
await ui.onmessage({ type: 'check-source', sourceId: source.id, requestId: 'manual-fix' });
assert.equal(messages.at(-1).report.issues.length, 0);
await ui.onmessage({ type: 'locate-input', sourceId: source.id, nodeId: orphan.id, requestId: 'deleted-target' });
assert.equal(messages.at(-1).type, 'input-locate-error');
const other = validSource(); page.children.push(other); page.selection = [other]; events.get('selectionchange')();
await new Promise(resolve=>setImmediate(resolve)); // subject settings load asynchronously
await ui.onmessage({ ...continueRequest, requestId: 'stale-source' });
assert.equal(runs, 3); assert.equal(messages.at(-1).type, 'generate-error');
page.selection = [source, other]; events.get('selectionchange')();
await new Promise(resolve=>setImmediate(resolve)); // subject settings load asynchronously
assert.equal(messages.at(-1).ok, false);

// Real generator: the explicit continuation flag reaches past the old gate.
const generatorModule = { exports: {} }, created = [];
let failOnce = false;
vm.runInNewContext(await bundle('src/core/generator.ts', {
  'core/node-builder.ts': 'export const buildNode = (...args) => globalThis.__buildNode(...args);',
}), { module: generatorModule,
  mg: { document: { currentPage: { appendChild: n => created.push(n) } }, commitUndo() {} },
  __buildNode: async v => { if (failOnce) { failOnce = false; throw Error('test builder failure'); }
    const data = {};
    return { id: `generated-${created.length}`, name: v.name, children: [], x: 0, y: 0,
      width: v.width, height: v.height,
      setPluginData(key, value) { data[key] = value; }, getPluginData(key) { return data[key] || ''; } }; },
});
const namingSource = validSource();
await generatorModule.exports.generateAll(namingSource, ['splash-1242x2208'], () => {});
failOnce = true;
await generatorModule.exports.generateAll(namingSource, ['splash-1242x2208'], () => {});
assert.deepEqual(created.map(n => n.name), ['开屏-1242×2208', '开屏-1242×2208']);
const invalid = validSource(); invalid.height = 2208;
await assert.rejects(generatorModule.exports.generateAll(invalid, ['splash-1242x2208'], () => {}), /输入检查/);
await generatorModule.exports.generateAll(invalid, ['splash-1242x2208'], () => {}, { allowInputIssues: true });
assert.equal(created.length, 3, 'explicit continuation must bypass the generator validation gate');

// Clean recheck collapses the review and stale reports do not affect a new input.
receiveUI({ data: { type: 'generate-done', results: [], ok: 1, degraded: 0 } });
receiveUI({ data: { type: 'input-report', report: baseReport, sequence: 4 } });
assert.equal(element('input-check').classList.contains('hidden'), true);
receiveUI({ data: { type: 'selection-status', ok: true, nodeId: other.id, name: other.name, sequence: 6 } });
receiveUI({ data: { type: 'input-report', report: badReport, sequence: 5 } });
assert.equal(element('input-check').classList.contains('hidden'), true);
checked[0].checked = false;
const beforeClick = sent.length; element('btn-generate').onclick(); assert.equal(sent.length, beforeClick);
console.log('PASS: simple default UI, startup retry, on-demand inspection, unchanged-input continuation, read-only locating, recheck, source switching, dedup and actual generator override.');
