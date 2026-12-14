import assert from 'node:assert/strict';
import vm from 'node:vm';
import {build} from 'esbuild';
import {readFileSync} from 'node:fs';
import {node,installHost} from './helpers/asset-host.mjs';
import {validSource} from './helpers/input-fixtures.mjs';
async function bundle(entry,replacements={}) {
 const r=await build({entryPoints:[entry],bundle:true,write:false,platform:'node',format:'cjs',plugins:[{name:'test',setup(b){
 for(const [file,contents] of Object.entries(replacements))b.onLoad({filter:new RegExp(file.replaceAll('.','\\.')+'$')},()=>({contents,loader:'ts'}));
 }}]});return r.outputFiles[0].text;
}
const html=readFileSync('src/ui.html','utf8'), ids=new Set([...html.matchAll(/id="([^"]+)"/g)].map(x=>x[1]));
assert.match(html,/#state-ready\s*\{\s*margin-bottom:\s*16px;/,'input controls and first result panel have a gap');
assert.ok(html.indexOf('id="popup-theme-panel"') < html.indexOf('id="theme-color-panel"'),'popup color editor appears first');
function el(hidden=false){const classes=new Set(hidden?['hidden']:[]);return {children:[],dataset:{},style:{},className:'',value:'',
 classList:{add:x=>classes.add(x),remove:x=>classes.delete(x),contains:x=>classes.has(x),toggle(x,v){if(v??!classes.has(x))classes.add(x);else classes.delete(x);}},
 appendChild(n){this.children.push(n);},setAttribute(k,v){(this.attributes ||= {})[k]=v;},get textContent(){return this._text||'';},set textContent(t){this._text=t;this.children=[];},
 set innerHTML(_){throw Error('unsafe HTML');},querySelector(){return null;}};}
const elements=new Map();function E(id){assert.ok(ids.has(id),id);if(!elements.has(id))elements.set(id,el(['input-check','connection-note','theme-color-panel'].includes(id)));return elements.get(id);}
function flatten(n){return [n,...n.children.flatMap(flatten)];}
const uiSent=[], timers=[];let receive;
vm.runInNewContext(await bundle('src/ui.ts',{'ui/background-pixels.ts':'export async function decodeBackgroundPixels(bytes){return [18,28,90,255];}'}),{
 document:{getElementById:E,createElement:()=>el(),querySelectorAll:()=>flatten(E('slots')).filter(x=>x.type==='checkbox'&&x.checked)},
 window:{addEventListener:(_,f)=>receive=f},parent:{postMessage:m=>uiSent.push(m)},setTimeout: callback=>timers.push(callback),
});
const registryModule={exports:{}};vm.runInNewContext(await bundle('src/rules/index.ts'),{module:registryModule});
const slots=registryModule.exports.registeredRules.map(({id,name,group,backgroundRole})=>({id,name,group,backgroundRole}));
await receive({data:{type:'slots-list',slots}});
assert.ok(E('layout-panel').classList.contains('hidden'),'no reorder panel before any result');
assert.equal(E('theme-color-choices').children.length,7);
const choices=E('theme-color-choices').children.map(o=>o.children[0]);
const choice=id=>choices.find(o=>o.attributes['aria-label'].startsWith(id));
assert.ok(!choices.some(o=>o.attributes['aria-label'].includes('#FFE7F1')));
assert.deepEqual(E('theme-color-choices').children.map(o=>o.children[1].textContent),['#E3EFFF','#EAF4E3','#FFE8D8','#FFF3D7','#DEF4F3','#FFE8F1','#E9FCB8']);
assert.equal(choice('浅蓝').style.backgroundColor,'#E3EFFF');
assert.equal(choice('浅绿').style.backgroundColor,'#EAF4E3');
assert.ok(!html.includes('<select id="theme-color-select"'));
const group=E('slots').children.find(x=>x.className==='slot-group');assert.ok(group);
assert.match(group.children[0].children[1].textContent,/开屏（2\/2）/);
assert.equal(group.children[1].classList.contains('hidden'),true,'categories start collapsed');
group.children[0].children[1].onclick();
assert.equal(group.children[1].classList.contains('hidden'),false,'category opens on demand');
assert.deepEqual(E('slots').children.map(g=>flatten(g).filter(n=>n.className==='slot').length),[2,5,10,5,3]);
const selected=()=>flatten(E('slots')).filter(x=>x.dataset.id&&x.checked).map(x=>x.dataset.id).sort();
const slot=id=>flatten(E('slots')).find(x=>x.dataset.id===id);
assert.equal(selected().length,24,'startup selects all slots except the top banner');
assert.equal(slot('top-banner-1125x840').checked,false);
const couponIds=['delivery-coupon-popup-1','delivery-coupon-popup-2','delivery-coupon-popup-3'];
assert(couponIds.every(id=>slot(id).checked),'all three new popup slots start selected');
const popupGroup=E('slots').children[3], popupToggle=popupGroup.children[0].children[1];
popupToggle.onclick();
const [basicPopup, breakoutPopup]=popupGroup.children[1].children;
assert.equal(basicPopup.children[0].children[1].textContent,'基础弹窗（2/2）');
assert.equal(breakoutPopup.children[0].children[1].textContent,'破型弹窗（3/3）');
assert.deepEqual(flatten(breakoutPopup).filter(n=>n.dataset.id).map(n=>n.dataset.id),couponIds);
const basicIds=flatten(basicPopup).filter(n=>n.dataset.id).map(n=>n.dataset.id);
assert.deepEqual([...basicIds].sort(),['popup-three-coupons-884x1178','ride-post-trip-popup-884x1178']);
const basicCheck=basicPopup.children[0].children[0];
basicCheck.checked=false;basicCheck.onchange();
assert(basicIds.every(id=>!slot(id).checked));
assert(couponIds.every(id=>slot(id).checked),'subgroup selection leaves its sibling alone');
assert.equal(popupGroup.children[0].children[0].indeterminate,true);
assert.match(popupToggle.textContent,/弹窗（3\/5）/);
assert.equal(basicPopup.children[0].children[1].textContent,'基础弹窗（0/2）');
basicCheck.checked=true;basicCheck.onchange();
slot(couponIds[0]).checked=false;slot(couponIds[0]).onchange();
assert.equal(breakoutPopup.children[0].children[0].indeterminate,true);
assert.equal(breakoutPopup.children[0].children[1].textContent,'破型弹窗（2/3）');
popupGroup.children[0].children[0].checked=false;popupGroup.children[0].children[0].onchange();
assert([...basicIds,...couponIds].every(id=>!slot(id).checked),'parent checkbox affects both subgroups');
popupGroup.children[0].children[0].checked=true;popupGroup.children[0].children[0].onchange();
assert.equal(selected().length,24,'subgroups do not count as resource slots');

slot(couponIds[0]).checked=false;slot(couponIds[0]).onchange();
await receive({data:{type:'slots-list',subjectType:'tall',slots}});
assert.equal(slot(couponIds[0]).checked,false,'switching modes preserves an explicit deselection');
assert(couponIds.slice(1).every(id=>slot(id).checked));
await receive({data:{type:'slots-list',subjectType:'wide',slots}});
slot(couponIds[0]).checked=true;slot(couponIds[0]).onchange();
slot('home-super-710x180').checked=false;slot('home-super-710x180').onchange();
const retained=selected(); E('tab-business').onclick();
assert.deepEqual(selected(),retained,'switching tabs retains exact selected IDs');
assert.deepEqual(E('slots').children.map(g=>g.children[1].children.length),[2,6,12,5]);
const rideGroup=E('slots').children[1], rideCheck=rideGroup.children[0].children[0];
assert.equal(rideCheck.indeterminate,true);
rideCheck.checked=false; rideCheck.onchange();
assert.equal(selected().length,18,'group deselect counts only resource items');
E('select-none').onclick({preventDefault(){}});E('tab-style').onclick();
assert.equal(selected().length,0,'empty selection survives tab change');
E('select-all').onclick({preventDefault(){}});assert.equal(selected().length,25);
assert.equal(slot('top-banner-1125x840').checked,true,'manual select-all still includes the top banner');
E('tab-business').onclick();
await receive({data:{type:'selection-status',ok:true,nodeId:'source',name:'source',width:1242,height:2688,sequence:1}});
assert.equal(E('subject-type-wide').checked,false,'no preselection before analysis');
assert.equal(E('subject-type-full').disabled,true);
assert.ok(E('state-subject').classList.contains('hidden'));
assert.ok(html.indexOf('id="subject-type"') > html.indexOf('id="state-subject"'));
const last=type=>uiSent.findLast(m=>m.type===type);
const analyzed=async(recommendation)=>{
 const request=last('analyze-subject');
 await receive({data:{type:'subject-analysis',sourceId:request.sourceId,requestId:request.requestId,recommendation}});
};
const beforeStep=selected();
E('btn-generate').onclick();E('btn-generate').onclick();
assert.equal(uiSent.filter(m=>m.type==='analyze-subject').length,1,'double click starts one analysis');
assert.ok(E('state-ready').classList.contains('hidden'));
assert.ok(!E('state-subject').classList.contains('hidden'));
assert.equal(E('btn-confirm-subject').disabled,true);
assert.equal(E('subject-type-wide').checked,false);
const abandoned=last('analyze-subject');
E('btn-back-subject').onclick();
await analyzed('wide');
assert.ok(E('state-subject').classList.contains('hidden'),'late analysis cannot reopen the step');
assert.deepEqual(selected(),beforeStep,'back retains the exact resource selection');
E('btn-generate').onclick();
await receive({data:{type:'subject-analysis',sourceId:'source',requestId:abandoned.requestId,recommendation:'wide'}});
assert.equal(E('subject-type-wide').checked,false,'old request cannot change a new analysis');
await analyzed('full');
assert.equal(E('subject-type-full').checked,false);
assert.equal(E('subject-type-full').disabled,true);
assert.equal(E('subject-type-tall').checked,true,'full silently defaults to available tall template');
assert.equal(E('btn-confirm-subject').disabled,false);
assert.equal(E('subject-intro').textContent,'已为你推荐构图类型，可根据画面调整。');
assert.ok(!last('generate') && !last('set-subject-type'),'recommendation waits for explicit confirmation');
E('subject-type-wide').checked=true;E('subject-type-wide').onchange();
assert.equal(E('subject-type-tall').checked,false,'user may override hidden fallback');
E('btn-back-subject').onclick();E('btn-generate').onclick();
await analyzed('tall');
assert.equal(E('subject-type-tall').checked,true,'actual recommendation wins over saved wide type');
assert.equal(E('subject-type-tall').disabled,false);
assert.equal(E('subject-intro').textContent,'已为你推荐构图类型，可根据画面调整。');
E('subject-type-wide').checked=true;E('subject-type-wide').onchange();
assert.equal(E('subject-type-tall').checked,false);
assert.ok(!last('set-subject-type'),'changing the radio is a local draft');
E('btn-confirm-subject').onclick();E('btn-confirm-subject').onclick();
assert.equal(uiSent.filter(m=>m.type==='set-subject-type').length,1);
assert.ok(!last('generate'),'generation waits for save acknowledgement');
assert.equal(E('btn-back-subject').disabled,true);
const failedSave=last('set-subject-type');
await receive({data:{type:'subject-type-error',requestId:failedSave.requestId,sourceId:'source',reason:'保存失败'}});
assert.equal(E('subject-type-wide').checked,true,'failed confirmation retains user choice');
assert.equal(E('subject-message').textContent,'保存失败');
assert.equal(E('btn-confirm-subject').disabled,false);
E('btn-confirm-subject').onclick();const saved=last('set-subject-type');
await receive({data:{type:'slots-list',subjectType:'wide',slots}});
assert.deepEqual(selected(),beforeStep,'refreshing registry preserves selection');
await receive({data:{type:'subject-type-saved',sourceId:'source',requestId:saved.requestId,subjectType:'wide'}});
await receive({data:{type:'subject-type-saved',sourceId:'source',requestId:saved.requestId,subjectType:'wide'}});
assert.equal(uiSent.filter(m=>m.type==='generate').length,1,'acknowledgement generates exactly once');
assert.equal(last('generate').categoryMode,'business');
await receive({data:{type:'generate-review'}});
const layout={token:'layout-test',batchId:'batch-test',count:22,mode:'style',note:'本批次'};
await receive({data:{type:'layout-context',context:layout}});
assert.ok(!E('layout-panel').classList.contains('hidden'),'source with a resolved batch keeps result controls on input page');
assert.ok(!E('state-ready').classList.contains('hidden'),'source keeps generation controls visible');
await receive({data:{type:'selection-status',ok:false,selectionKind:'output',reason:'已选中生成结果',sequence:2}});
assert.ok(!E('layout-panel').classList.contains('hidden'),'selected output batch enables reorder panel');
assert.ok(E('state-ready').classList.contains('hidden'),'output hides source and slot selection');
assert.ok(E('state-result').classList.contains('hidden'),'output shows only adjustment panels');
assert.equal(E('btn-layout-business').disabled,false);
const generateCount=uiSent.filter(m=>m.type==='generate').length;
E('btn-layout-business').onclick();E('btn-layout-business').onclick();
assert.equal(uiSent.filter(m=>m.type==='reorder-outputs').length,1);
assert.equal(uiSent.findLast(m=>m.type==='reorder-outputs').contextToken,'layout-test');
assert.equal(uiSent.filter(m=>m.type==='generate').length,generateCount,'reorder never regenerates');
assert.ok(E('btn-layout-style').disabled);
await receive({data:{type:'layout-updated',context:{...layout,mode:'business'},count:22}});
assert.match(E('layout-scope').textContent,/业务/);assert.equal(E('btn-layout-style').disabled,false);
assert.match(E('layout-message').textContent,/已重排 22 个/);
E('btn-layout-style').onclick();await receive({data:{type:'layout-error',contextToken:'layout-test',reason:'test error'}});
assert.equal(E('btn-layout-style').disabled,false);
await receive({data:{type:'layout-context',context:null}});
assert.ok(E('layout-panel').classList.contains('hidden'),'lost batch hides reorder panel');
await receive({data:{type:'selection-status',ok:true,nodeId:'source',name:'source',width:1242,height:2688,sequence:3}});
assert.ok(!E('state-ready').classList.contains('hidden'),'returning to source restores generation controls');
await receive({data:{type:'generate-done',results:[],ok:22,degraded:0,failed:0,layoutContext:layout}});
assert.ok(!E('layout-panel').classList.contains('hidden'),'completed generation reveals reorder controls');
E('btn-again').onclick();
assert.ok(!E('layout-panel').classList.contains('hidden'),'returning to generate keeps controls for the selected source batch');

// The intermediate step suppresses result tools and handles unavailable analysis.
E('btn-generate').onclick();
assert.ok(E('layout-panel').classList.contains('hidden'));
let request=last('analyze-subject');
await receive({data:{type:'subject-analysis-error',sourceId:'source',requestId:request.requestId,reason:'missing hero'}});
assert.equal(E('subject-type-wide').checked,false);
assert.equal(E('subject-type-tall').disabled,false,'manual choice is available after failure');
E('btn-back-subject').onclick();E('btn-generate').onclick();
request=last('analyze-subject');
timers.at(-1)();
assert.equal(E('subject-type-wide').disabled,false,'timeout permits manual choice');
await analyzed('tall');
assert.equal(E('subject-type-tall').checked,false,'late recommendation cannot override manual fallback');
E('btn-back-subject').onclick();E('btn-generate').onclick();
request=last('analyze-subject');
await receive({data:{type:'selection-status',ok:true,nodeId:'other-source',name:'other',sequence:4}});
await receive({data:{type:'subject-analysis',sourceId:'source',requestId:request.requestId,recommendation:'wide'}});
assert.ok(E('state-subject').classList.contains('hidden'),'changing source cancels confirmation');
assert.equal(E('subject-type-wide').checked,false);
await receive({data:{type:'selection-status',ok:true,nodeId:'source',name:'source',sequence:5}});
E('btn-generate').onclick();await analyzed('wide');
E('btn-confirm-subject').onclick();const timedSave=last('set-subject-type');
const runsBeforeTimeout=uiSent.filter(m=>m.type==='generate').length;
timers.at(-1)();
assert.equal(E('btn-confirm-subject').disabled,false,'save timeout permits retry');
await receive({data:{type:'subject-type-saved',sourceId:'source',requestId:timedSave.requestId,subjectType:'wide'}});
assert.equal(uiSent.filter(m=>m.type==='generate').length,runsBeforeTimeout,'late save cannot generate after timeout');
E('btn-confirm-subject').onclick();const staleSave=last('set-subject-type');
await receive({data:{type:'selection-status',ok:true,nodeId:'other-source',name:'other',sequence:6}});
await receive({data:{type:'subject-type-saved',sourceId:'source',requestId:staleSave.requestId,subjectType:'wide'}});
assert.equal(uiSent.filter(m=>m.type==='generate').length,runsBeforeTimeout,'source change invalidates pending confirmation');
await receive({data:{type:'selection-status',ok:true,nodeId:'source',name:'source',sequence:7}});




await receive({data:{type:'analyze-theme-background',analysisId:'request1',bytes:[1]}});
assert.ok(uiSent.some(m=>m.type==='theme-background-sampled'&&m.analysisId==='request1'));
const auto={token:'batch1',scope:'batch',count:5,currentId:'blue',currentHex:'#E3EFFF',mode:'auto',note:'test'};
await receive({data:{type:'generate-done',results:[],ok:7,failed:0,degraded:0,surfaceContext:auto}});
assert.ok(!E('theme-color-panel').classList.contains('hidden'));assert.match(E('theme-color-current').textContent,/#E3EFFF.*自动推荐/);
assert.equal(E('theme-color-scope').textContent,'本批次 5 个资源位 · 白底不变');
assert.equal(E('theme-color-note').classList.contains('hidden'),true,'routine recommendation needs no extra explanation');
assert.equal(choice('浅蓝').attributes['aria-pressed'],'true');assert.ok(E('btn-apply-theme-color').disabled);
choice('浅绿').onclick();assert.ok(!E('btn-apply-theme-color').disabled);
assert.equal(choice('浅绿').attributes['aria-pressed'],'true');
assert.equal(choice('浅蓝').attributes['aria-pressed'],'false');
E('btn-apply-theme-color').onclick();assert.ok(E('btn-apply-theme-color').disabled);
assert.match(E('theme-color-current').textContent,/#E3EFFF/,'shown applied color cannot change before acknowledgement');
const apply=uiSent.findLast(m=>m.type==='apply-theme-color');assert.equal(apply.contextToken,'batch1');assert.equal(apply.themeColorId,'green');
await receive({data:{type:'theme-color-updated',context:{...auto,currentId:'green',currentHex:'#EAF4E3',mode:'manual'},count:5}});
assert.match(E('theme-color-current').textContent,/#EAF4E3.*手动选择/);assert.match(E('theme-color-message').textContent,/5/);
await receive({data:{type:'theme-color-context',context:{...auto,token:'older',scope:'selection',currentId:null,currentHex:'#FFE7F1',mode:'mixed'}}});
assert.match(E('theme-color-current').textContent,/#FFE7F1.*非规范色/);assert.ok(choices.every(o=>o.attributes['aria-pressed']==='false'));assert.ok(E('btn-apply-theme-color').disabled);
await receive({data:{type:'theme-color-updated',context:auto,count:5}});assert.match(E('theme-color-current').textContent,/#FFE7F1/,'stale acknowledgement must not overwrite another selection');

// Popup editor accepts a continuous theme color without changing the seven
// fixed card colors. It displays acknowledged colors and resets on a new batch.
const mathModule={exports:{}};
vm.runInNewContext(await bundle('src/core/popup-theme.ts'),{module:mathModule});
const popupMath=mathModule.exports;
const popupAuto={...popupMath.manualPopupTheme('#7030BB'),mode:'auto',note:'自动取色',candidates:['#7030BB','#2266CC']};
const popupContext={token:'popup-ui',scope:'batch',count:2,...popupAuto};
await receive({data:{type:'generate-done',results:[],ok:2,degraded:0,failed:0,popupThemeContext:popupContext}});
assert.ok(!E('popup-theme-panel').classList.contains('hidden'));
assert.ok(!html.includes('id="popup-theme-current"'),'duplicate applied-color display is removed');
assert.equal(E('popup-theme-scope').textContent,'本批次 2 个资源位 · 自动取色');
assert.equal(E('popup-theme-deep-level').textContent,'10% #7030BB');
assert.equal(E('popup-theme-secondary-level').textContent.startsWith('50% #'),true);
assert.equal(E('popup-theme-note').textContent,'主题色不够明确，建议确认。');
assert.ok(!html.includes('id="popup-theme-candidates"'),'duplicate candidate color row is removed');
E('popup-theme-hex').value='#FF7A20';E('popup-theme-hex').oninput();
assert.ok(!E('btn-apply-popup-theme').disabled);
assert.match(E('popup-theme-preview').style.background,/#FFFFFF 100%/);
assert.match(E('popup-theme-preview').style.background,/#FF7A20 10%/,'manual preview uses selected color directly at 10%');
assert.equal(E('popup-theme-hex').value,'#FF7A20');
E('btn-apply-popup-theme').onclick();
const popupApply=uiSent.findLast(m=>m.type==='apply-popup-theme');
assert.equal(popupApply.themeMainHex,'#FF7A20');assert.equal(popupApply.contextToken,'popup-ui');
assert.ok(E('btn-apply-popup-theme').disabled);
await receive({data:{type:'popup-theme-updated',count:2,context:{...popupContext,token:'stale'}}});
assert.equal(E('popup-theme-hex').value,'#FF7A20');
await receive({data:{type:'popup-theme-updated',count:2,context:{...popupContext,...popupMath.manualPopupTheme('#FF7A20')}}});
assert.match(E('popup-theme-scope').textContent,/手动修改/);
assert.equal(E('popup-theme-hex').value,'#FF7A20');
await receive({data:{type:'generate-done',results:[],ok:2,degraded:0,failed:0,popupThemeContext:{...popupContext,token:'new-popup-batch'}}});
assert.equal(E('popup-theme-hex').value,'#7030BB','new batch must not reuse last manual color');
assert.equal(E('theme-color-choices').children.length,7);

// Real sandbox handler: decoding response, batch editing, deduplication,
// reopening/reselecting outputs and stale page/context protection.
const host=installHost(), page=host.page, source=validSource();page.appendChild(source);page.selection=[source];
const messages=[],events=new Map();let generated=0,undo=0;
const targets=slots.filter(s=>s.backgroundRole).map(s=>{const n=node(s.name,100,200,347,416,{children:[node('manual layout',10,20,30,40)]});n.setPluginData('packaged-layout-key',s.id);n.fills=[{type:'SOLID',color:{r:1,g:1,b:1,a:1}}];page.appendChild(n);return n;});
targets.forEach(n=>n.setPluginData('marketing-generation-batch','batch-ui-test'));
const snapshot=value=>JSON.stringify(value,(key,value)=>key==='parent'?undefined:value);
const sourceBefore=snapshot(source), shapeBefore=targets.map(n=>snapshot(n.children));
const colors=targets.filter(n=>!['pulldown-small-347x200','hitch-xp-710x150'].includes(n.getPluginData('packaged-layout-key')));
const ui={postMessage:m=>messages.push(m)};const mg={...globalThis.mg,ui,showUI(){},on:(event,f)=>events.set(event,f),commitUndo(){undo++;}};
vm.runInNewContext(await bundle('src/code.ts',{
 'core/generator.ts':'export const generateAll=(...args)=>globalThis.__generate(...args);',
 'core/theme-sampling.ts':'export async function sampleBackgroundPng(_,options){return new Uint8Array([options?.layers==="atmosphere"?2:1]);} export function atmosphericLayers(ctx){return ctx.decorKeys?.length?[{}]:[];}',
}),{mg,__html__:'',setTimeout,clearTimeout,
 __generate:async(_,__,___,options)=>{generated++;const ctx={warnings:[],diagnostics:[]};ctx.themeColor=await options.resolveThemeColor(ctx);
 colors.forEach(n=>{n.fills=[{type:'SOLID',color:{r:227/255,g:239/255,b:1,a:1}}];});return {results:[],ctx,themeColorTargets:colors};}});
await ui.onmessage({type:'ping'});
const pending=ui.onmessage({type:'generate',requestId:'generation',sourceId:source.id,selectedIds:slots.map(s=>s.id),allowInputIssues:true});
await new Promise(resolve=>setImmediate(resolve));
const analysis=messages.findLast(m=>m.type==='analyze-theme-background');assert.ok(analysis);
await ui.onmessage({type:'theme-background-sampled',requestId:'wrong',analysisId:'other',pixels:[18,28,90,255]});
await ui.onmessage({type:'theme-background-sampled',requestId:'pixel-response',analysisId:analysis.analysisId,pixels:[18,28,90,255]});
await pending;
let context=messages.findLast(m=>m.type==='generate-done').surfaceContext;
assert.equal(context.count,13);assert.equal(context.currentHex,'#E3EFFF');
await ui.onmessage({type:'apply-theme-color',requestId:'green',contextToken:context.token,themeColorId:'green'});
await ui.onmessage({pluginMessage:{type:'apply-theme-color',requestId:'green',contextToken:context.token,themeColorId:'green'}});
assert.equal(undo,1);assert.equal(generated,1);assert.equal(messages.findLast(m=>m.type==='theme-color-updated').count,13);
assert.equal(snapshot(source),sourceBefore);assert.deepEqual(targets.map(n=>snapshot(n.children)),shapeBefore);
assert.ok(targets.filter(n=>!colors.includes(n)).every(n=>n.fills[0].color.r===1&&n.fills[0].color.g===1));
await ui.onmessage({type:'apply-theme-color',requestId:'invalid',contextToken:context.token,themeColorId:'#FFE7F1'});
assert.equal(messages.at(-1).type,'theme-color-error');assert.equal(undo,1);
page.selection=[targets[0]];events.get('selectionchange')();
context=messages.findLast(m=>m.type==='theme-color-context').context;assert.equal(context.scope,'batch');assert.equal(context.count,13);
await ui.onmessage({type:'apply-theme-color',requestId:'selection-edit',contextToken:context.token,themeColorId:'cyan'});
assert.equal(messages.at(-1).context.currentHex,'#DEF4F3');assert.equal(generated,1);
assert.ok(colors.every(n=>Math.round(n.fills[0].color.b*255)===243));
const before=JSON.stringify(colors.map(n=>n.fills));mg.document.id='another-document';
await ui.onmessage({type:'apply-theme-color',requestId:'stale',contextToken:context.token,themeColorId:'orange'});
assert.equal(messages.at(-1).type,'theme-color-error');assert.equal(JSON.stringify(colors.map(n=>n.fills)),before);
console.log('PASS: seven inline color swatches/grouped UI, applied-color/legacy labels, acknowledgement and stale-message handling; real sandbox pixel response; selecting one output recolors the entire batch without regeneration; white/source/layout unchanged; dual-message dedup; cross-document rejection.');

// Full popup sandbox route: image response -> two shared gradients -> manual
// recolor -> fresh generation. No source preference or card recoloring.
const ph=installHost(),ps=validSource();ph.page.appendChild(ps);ph.page.selection=[ps];
const pmessages=[],pevents=new Map();let pruns=0,pundo=0;
const pui={postMessage:m=>pmessages.push(m)};
const pmg={...globalThis.mg,ui:pui,showUI(){},on:(event,f)=>pevents.set(event,f),commitUndo(){pundo++;}};
const psBefore=snapshot(ps),batches=[];
vm.runInNewContext(await bundle('src/code.ts',{
 'core/generator.ts':'export const generateAll=(...args)=>globalThis.__generatePopup(...args);',
 'core/theme-sampling.ts':'export async function sampleBackgroundPng(_,options){return new Uint8Array([options?.layers==="atmosphere"?2:1]);} export function atmosphericLayers(ctx){return ctx.decorKeys?.length?[{}]:[];}',
}),{mg:pmg,__html__:'',setTimeout,clearTimeout,
 __generatePopup:async(_,__,___,options)=>{
  pruns++;const ctx={warnings:[],diagnostics:[],decorKeys:['@decor']};ctx.popupTheme=await options.resolvePopupTheme(ctx);
  const outputs=slots.filter(s=>popupMath.POPUP_IDS.includes(s.id)&&!popupMath.COUPON_POPUP_IDS.includes(s.id)).map(({id})=>{
   const mask=node('@资源位固有-下层蒙版',0,0,794,1001,{type:'PEN',isMask:true,fills:[popupMath.popupGradient(ctx.popupTheme)]});
   const result=node(id,0,0,884,1178,{children:[node('@visual-area',45,108,794,1001,{children:[mask]})]});
   result.setPluginData('packaged-layout-key',id);
   result.setPluginData('marketing-popup-theme',JSON.stringify({version:1,...ctx.popupTheme}));
   result.setPluginData('marketing-generation-batch','popup-batch-'+pruns);
   ph.page.appendChild(result);return result;
  });batches.push(outputs);
  return {results:[],ctx,themeColorTargets:[],popupThemeTargets:outputs};
 }});
await pui.onmessage({type:'ping'});
async function popupGeneration(id,failedLayer=''){
 ph.page.selection=[ps];pevents.get('selectionchange')();
 const start=pmessages.length;
 const pending=pui.onmessage({type:'generate',requestId:id,sourceId:ps.id,selectedIds:slots.filter(s=>popupMath.POPUP_IDS.includes(s.id)&&!popupMath.COUPON_POPUP_IDS.includes(s.id)).map(s=>s.id),allowInputIssues:true});
 await new Promise(resolve=>setImmediate(resolve));
 const readings=pmessages.slice(start).filter(m=>m.type==='analyze-theme-background');
 assert.equal(readings.length,2,'background and Decor are sampled independently');
 for(const [index,analysis] of [...readings].reverse().entries()) {
  const failed=(analysis.bytes[0]===2?'atmosphere':'background')===failedLayer;
  await pui.onmessage({type:'theme-background-sampled',requestId:id+'-pixels-'+index,analysisId:analysis.analysisId,
   ...(failed?{reason:'simulated decoding error'}:{pixels:analysis.bytes[0]===2?[40,80,220,255]:[240,190,210,255]})});
 }
 await pending;return pmessages.findLast(m=>m.type==='generate-done').popupThemeContext;
}
let pc=await popupGeneration('popup-first');
assert.equal(pc.count,2);assert.equal(pc.mode,'auto');assert.match(pc.note,/Decor/);
assert.equal(pc.mainHex,popupMath.recommendPopupTheme([40,80,220,255]).mainHex,'reply order cannot swap source roles');
assert.equal(pmessages.findLast(m=>m.type==='generate-done').surfaceContext,null);
await pui.onmessage({type:'apply-popup-theme',requestId:'popup-orange',contextToken:pc.token,themeMainHex:'#FF7A20'});
await pui.onmessage({pluginMessage:{type:'apply-popup-theme',requestId:'popup-orange',contextToken:pc.token,themeMainHex:'#FF7A20'}});
assert.equal(pundo,1);assert.equal(pruns,1);
assert.equal(pmessages.at(-1).context.mainHex,'#FF7A20');
const firstToken=pc.token;pc=await popupGeneration('popup-second');
assert.equal(pc.mode,'auto');assert.notEqual(pc.mainHex,'#FF7A20');assert.equal(pruns,2);
ph.page.selection=[batches[1][0]];pevents.get('selectionchange')();
pc=pmessages.findLast(m=>m.type==='popup-theme-context').context;
assert.equal(pc.scope,'batch');assert.equal(pc.count,2);
await pui.onmessage({type:'apply-popup-theme',requestId:'popup-stale',contextToken:firstToken,themeMainHex:'#00AA55'});
assert.equal(pmessages.at(-1).type,'popup-theme-error');assert.equal(pundo,1);
await pui.onmessage({type:'apply-popup-theme',requestId:'popup-green',contextToken:pc.token,themeMainHex:'#00AA55'});
assert.equal(pmessages.at(-1).context.mainHex,'#00AA55');assert.equal(pundo,2);
assert.equal(JSON.parse(batches[0][0].getPluginData('marketing-popup-theme')).mainHex,'#FF7A20','another batch stays unchanged');
assert.equal(snapshot(ps),psBefore);
const bgOnly=await popupGeneration('popup-without-decor-pixels','atmosphere');
assert.equal(bgOnly.mode,'auto');assert.equal(bgOnly.mainHex,popupMath.recommendPopupTheme([240,190,210,255]).mainHex);
assert.match(bgOnly.note,/Decor取样未完成/);
pc=await popupGeneration('popup-without-background-pixels','background');
assert.equal(pc.mode,'auto');assert.equal(pc.mainHex,popupMath.recommendPopupTheme([40,80,220,255]).mainHex);
pmg.document.id='different';
await pui.onmessage({type:'apply-popup-theme',requestId:'popup-cross-document',contextToken:pc.token,themeMainHex:'#AA00BB'});
assert.equal(pmessages.at(-1).type,'popup-theme-error');assert.equal(pundo,2);
console.log('PASS: popup continuous-color editor, preview/apply acknowledgement, ambiguity note without duplicate candidate row; actual sandbox automatic sampling, two popup batch updates, fresh next generation, stale/cross-document rejection, source and other batches unchanged.');
