import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { installHost, node, find } from './helpers/asset-host.mjs';
async function load(entry) {
 const r=await build({entryPoints:[entry],bundle:true,write:false,platform:'node',format:'esm'});
 return import('data:text/javascript;base64,'+Buffer.from(r.outputFiles[0].text).toString('base64'));
}
const p=await load('src/core/theme-palette.ts');
const surface=await load('src/core/theme-surface.ts');
const {atmosphericLayers,sampleBackgroundPng}=await load('src/core/theme-sampling.ts');
const {parseSource}=await load('src/core/source-parser.ts');
const {generateAll}=await load('src/core/generator.ts');
const {protectSource}=await load('src/core/source-protection.ts');
assert.deepEqual(p.THEME_PALETTE.map(c=>c.hex),['#E3EFFF','#EAF4E3','#FFE8D8','#FFF3D7','#DEF4F3','#FFE8F1','#E9FCB8']);
for(const hex of ['#FFE7F1','#FEE8F1']) assert.equal(p.colorFromHex(hex),undefined);
assert.throws(()=>p.paletteColor('#FFE7F1'));
const flat=(rgb,n=40,alpha=255)=>Array.from({length:n},()=>[...rgb,alpha]).flat();
for(const c of p.THEME_PALETTE){const x=p.rgbForPalette(c.id);assert.equal(p.recommendThemeColor(flat([x.r,x.g,x.b].map(v=>Math.round(v*255)))).id,c.id);}
assert.equal(p.recommendThemeColor(flat([18,28,90])).id,'blue');
assert.equal(p.recommendThemeColor(flat([255,100,53])).id,'orange');
assert.equal(p.recommendThemeColor(flat([220,220,220])).mode,'fallback');
assert.equal(p.recommendThemeColor([...flat([227,239,255],95),...flat([255,50,20],5)]).id,'blue');
assert.equal(p.recommendThemeColor([...flat([227,239,255]),...flat([255,0,0],100,0)]).id,'blue');
assert.throws(()=>p.recommendThemeColor([NaN,0,0,255]));
assert.throws(()=>p.recommendThemeColor([0,0,0]));
const host=installHost();
const bg=node('@bg',0,0,1242,2688,{fills:[{type:'SOLID',color:{r:1,g:.2,b:.5,a:1}}]});
const wash=node('atmosphere',0,0,1242,1167,{type:'RECTANGLE',fills:[{type:'SOLID',color:{r:.6,g:.1,b:1,a:1}}]});
const local=node('local card decoration',300,500,200,200,{type:'RECTANGLE',fills:[{type:'SOLID',color:{r:1,g:0,b:0,a:1}}]});
const source=node('main input',4000,5000,1242,2688,{children:[bg,node('@decor1',0,0,1242,2305,{children:[wash,local]}),
 node('@hero',0,0,1242,2305,{children:[node('vehicle',50,950,800,700)]}),
 node('@title',0,405,1242,373,{children:[node('art',0,0,1242,373)]}),node('@logo',192,190,858,64),node('@slot-bottom-safe-area',0,2305,1242,383)]});
host.page.appendChild(source);host.page.selection=[source];const original=JSON.stringify(source);
const ctx=await parseSource(source);ctx.sourceGuard=protectSource(source);
assert.deepEqual(atmosphericLayers(ctx).map(x=>x.node.name),['atmosphere']);
let thumbnail;
const makeFrame=globalThis.mg.createFrame;
globalThis.mg.createFrame=()=>{const n=makeFrame();n.exportAsync=async options=>{thumbnail=n;assert.equal(options.constraint.value,64);return new Uint8Array([1,2,3]);};return n;};
assert.deepEqual([...await sampleBackgroundPng(ctx)],[1,2,3]);
assert.deepEqual(thumbnail.children.map(n=>n.name),['@bg','atmosphere']);
assert.ok(thumbnail.removed);assert.equal(JSON.stringify(source),original);assert.deepEqual(host.page.selection,[source]);
globalThis.mg.createFrame=()=>{const n=makeFrame();n.exportAsync=async()=>{throw Error('export failed');};return n;};
await assert.rejects(()=>sampleBackgroundPng(ctx),/export failed/);assert.equal(JSON.stringify(source),original);
assert.equal(host.page.children.length,1);globalThis.mg.createFrame=makeFrame;
globalThis.mg.createFrame=()=>{throw Error('allocation failed');};
await assert.rejects(()=>sampleBackgroundPng(ctx),/allocation failed/);
assert.deepEqual(host.page.selection,[source]);assert.equal(JSON.stringify(source),original);
globalThis.mg.createFrame=makeFrame;
let analyses=0;
const generated=await generateAll(source,Object.keys(p.CARD_BACKGROUND_ROLES),()=>{}, {allowInputIssues:true,
 resolveThemeColor:async()=>{analyses++;return {id:'blue',mode:'auto',confidence:.9,note:'test background'};}});
assert.equal(analyses,1);assert.equal(generated.themeColorTargets.length,13);assert.equal(generated.results.filter(r=>r.status==='failed').length,0);
const roles=host.page.children.filter(n=>n!==source);
const white=roles.filter(n=>p.CARD_BACKGROUND_ROLES[n.getPluginData('resource-slot-id')]==='white');
assert.equal(white.length,2);const whiteBefore=JSON.stringify(white);
const targetBefore=generated.themeColorTargets.map(n=>JSON.stringify(n.children));
assert.equal(surface.surfaceContext('x','batch',generated.themeColorTargets,generated.ctx.themeColor).currentHex,'#E3EFFF');
assert.equal(surface.recolorThemeSurfaces(generated.themeColorTargets,'green'),13);
assert.equal(surface.surfaceContext('x','batch',generated.themeColorTargets).mode,'manual');
assert.equal(surface.surfaceContext('x','batch',generated.themeColorTargets).currentHex,'#EAF4E3');
assert.equal(JSON.stringify(white),whiteBefore);assert.equal(JSON.stringify(source),original);
assert.deepEqual(generated.themeColorTargets.map(n=>JSON.stringify(n.children)),targetBefore);
assert.equal(surface.selectedThemeSurfaces([...roles,source]).length,13);
const one=surface.selectedThemeBatch(host.page,[generated.themeColorTargets[0]]);
assert.equal(one.scope,'batch');assert.equal(one.nodes.length,13);
assert.equal(surface.selectedThemeBatch(host.page,[white[0]]).nodes.length,13,'white card also identifies the same batch without becoming a color target');
assert.equal(surface.selectedThemeBatch(host.page,[generated.themeColorTargets[0].children[0]]).nodes.length,13,'nested selection identifies its output batch');
const second=await generateAll(source,Object.keys(p.CARD_BACKGROUND_ROLES),()=>{}, {allowInputIssues:true,
 resolveThemeColor:async()=>({id:'orange',mode:'auto',confidence:.9,note:'second batch'})});
const isolated=surface.selectedThemeBatch(host.page,[second.themeColorTargets[0]]);
assert.equal(isolated.nodes.length,13);assert.ok(isolated.nodes.every(n=>second.themeColorTargets.includes(n)));
assert.equal(surface.surfaceContext('b','batch',one.nodes).currentHex,'#EAF4E3');
const combined=surface.selectedThemeBatch(host.page,[second.themeColorTargets[0],generated.themeColorTargets[0]]);
assert.equal(combined.nodes.length,26,'explicit selection of two batches includes both in full');
assert.equal(surface.selectedThemeBatch(host.page,[source]).nodes.length,0);
for(const result of second.results){host.page.children.find(n=>n.id===result.nodeId)?.remove();}
const legacy=generated.themeColorTargets[0];legacy.fills=[{type:'SOLID',color:{r:1,g:231/255,b:241/255,a:1}}];legacy.setPluginData(surface.SURFACE_META,'');
assert.equal(surface.surfaceContext('x','selection',[legacy]).currentId,null);
assert.equal(surface.surfaceContext('x','selection',[legacy]).currentHex,'#FFE7F1');
const copy=legacy.clone();copy._width=1242;copy._height=2688;assert.equal(surface.isThemeSurface(copy),false);
const embedded=legacy.clone();source.appendChild(embedded);assert.equal(surface.selectedThemeSurfaces([embedded]).length,0);embedded.remove();
const before=generated.themeColorTargets.map(n=>JSON.stringify(n.fills));
const rejecting=generated.themeColorTargets[1];const oldFill=rejecting.fills;
Object.defineProperty(rejecting,'fills',{configurable:true,get:()=>oldFill,set:value=>{if(value[0]?.color?.b===243/255)throw Error('host rejects cyan');}});
assert.throws(()=>surface.recolorThemeSurfaces(generated.themeColorTargets,'cyan'),/host rejects cyan/);
assert.deepEqual(generated.themeColorTargets.map(n=>JSON.stringify(n.fills)),before);
assert.throws(()=>surface.recolorThemeSurfaces(generated.themeColorTargets,'#FFE7F1'),/七种/);
console.log('PASS: exact seven-color whitelist/no legacy aliases; color recommendation/background-only sampling; thirteen shared surfaces/two whites; single/nested/white output selection expands to its full batch; separate batches isolated; source/content unchanged; persistent metadata; failed writes rolled back.');
