import assert from 'node:assert/strict';
import vm from 'node:vm';
import {build} from 'esbuild';
import {installHost,node} from './helpers/asset-host.mjs';
async function bundle(entry){return (await build({entryPoints:[entry],bundle:true,write:false,platform:'node',format:'cjs'})).outputFiles[0].text;}
function load(code){const module={exports:{}};vm.runInNewContext(code,{module});return module.exports;}
const {rememberSourceBatch}=load(await bundle('src/core/source-batches.ts'));
const popup=load(await bundle('src/core/popup-theme.ts'));
const host=installHost(),page=host.page,source=node('input',0,0,1242,2688),unused=node('unused',0,0,1242,2688);
// Official MasterGo PageNode has no plugin-data API; frames do.
page.setPluginData = undefined; page.getPluginData = undefined;
page.appendChild(source);page.appendChild(unused);const original=JSON.stringify(source);
function outputs(id){const color=node('card',0,0,710,180);color.fills=[{type:'SOLID',color:{r:1,g:1,b:1,a:1}}];color.setPluginData('resource-slot-id','home-super-710x180');
 const theme=popup.manualPopupTheme('#FF7A20');
 const modal=node('popup',0,0,884,1178,{children:[node('@visual-area',0,0,794,1001,{children:[node('@资源位固有-下层蒙版',0,0,794,1001,{fills:[popup.popupGradient(theme)]})]})]});
 modal.setPluginData('resource-slot-id','popup-three-coupons-884x1178');modal.setPluginData('marketing-popup-theme',JSON.stringify({version:1,...theme}));
 for(const n of [color,modal]){n.setPluginData('marketing-generation-batch',id);page.appendChild(n);}return [color,modal];}
const old=outputs('old');rememberSourceBatch(page,source,'old');const latest=outputs('latest');rememberSourceBatch(page,source,'latest');
const code=await bundle('src/code.ts');
async function open(sandboxCode=code, generate){const messages=[],events=new Map(),ui={postMessage:m=>messages.push(m)};
 vm.runInNewContext(sandboxCode,{__generate:generate,mg:{...globalThis.mg,ui,showUI(){},on:(name,fn)=>events.set(name,fn)},__html__:'',setTimeout,clearTimeout});
 await ui.onmessage({type:'ping'});
 const select=selection=>{page.selection=selection;events.get('selectionchange')();return Object.fromEntries(['layout','theme-color','popup-theme'].map(k=>[k,messages.findLast(m=>m.type===k+'-context')?.context]));};
 return {select,ui,messages};}
let session=await open();let ctx=session.select([source]);assert.equal(ctx.layout.batchId,'latest');assert.equal(ctx['theme-color'].count,1);assert.equal(ctx['popup-theme'].count,1);
await session.ui.onmessage({type:'check-selection'});assert.equal(session.messages.findLast(m=>m.type==='layout-context').context.batchId,'latest','again selection recheck preserves latest');
ctx=session.select([]);assert.ok(Object.values(ctx).every(v=>v===null),'empty selection clears all three');
ctx=session.select([unused]);assert.ok(Object.values(ctx).every(v=>v===null),'unused source has no result tools');
ctx=session.select([old[0]]);assert.equal(ctx.layout.batchId,'old');
assert.equal(session.messages.findLast(m=>m.type==='selection-status').selectionKind,'output');
const latestBefore=JSON.stringify(latest);
await session.ui.onmessage({type:'apply-theme-color',contextToken:ctx['theme-color'].token,themeColorId:'green'});
assert.equal(session.messages.at(-1).type,'theme-color-updated');assert.equal(JSON.stringify(latest),latestBefore,'editing old batch leaves latest alone');
assert.equal(JSON.stringify(source),original,'source is never modified');
ctx=session.select([source]);assert.equal(ctx.layout.batchId,'latest');
session=await open();ctx=session.select([source]);assert.equal(ctx.layout.batchId,'latest','persisted index works after reopen');
assert.equal(session.messages.findLast(m=>m.type==='selection-status').ok,true);
ctx=session.select([old[0],latest[0]]);assert.ok(Object.values(ctx).every(v=>v===null),'mixed batches do not target either silently');
latest.forEach(n=>n.remove());ctx=session.select([source]);assert.ok(Object.values(ctx).every(v=>v===null),'deleted latest does not silently switch to older batch');
ctx=session.select([old[0]]);assert.equal(ctx.layout.batchId,'old','older result remains explicitly editable');
console.log('PASS: source latest batch, again, empty/unused selection, old batch isolation, reopen, mixed batches, deleted latest, source untouched.');

// Completion binds the result directly, then a delayed native selection event
// must resolve the same batch instead of clearing all three modules.
const completionCode=(await build({entryPoints:['src/code.ts'],bundle:true,write:false,platform:'node',format:'cjs',plugins:[{name:'generation-fixture',setup(b){b.onLoad({filter:/core\/generator\.ts$/},()=>({contents:'export const generateAll = (...args) => globalThis.__generate(...args);',loader:'ts'}));}}]})).outputFiles[0].text;
const completion=await open(completionCode,async()=>{
 const result=outputs('completed');rememberSourceBatch(page,source,'completed');
 return {results:[],ctx:{warnings:[],diagnostics:[]},themeColorTargets:[result[0]],popupThemeTargets:[result[1]],batchId:'completed'};
});
page.selection=[source];
await completion.ui.onmessage({type:'generate',sourceId:source.id,selectedIds:['home-super-710x180','popup-three-coupons-884x1178'],allowInputIssues:true});
const done=completion.messages.findLast(m=>m.type==='generate-done');
assert.equal(done.layoutContext.batchId,'completed');assert.equal(done.surfaceContext.count,1);assert.equal(done.popupThemeContext.count,1);
const refreshed=completion.select([source]);
assert.equal(refreshed.layout.batchId,'completed');assert.equal(refreshed['theme-color'].count,1);assert.equal(refreshed['popup-theme'].count,1);
console.log('PASS: completion followed by native selection refresh retains all applicable result panels without page plugin-data methods.');
