import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { installHost, node, find, visit, near } from './helpers/asset-host.mjs';
async function load(entry) {
 const r=await build({entryPoints:[entry],bundle:true,write:false,format:'esm',platform:'node'});
 return import('data:text/javascript;base64,'+Buffer.from(r.outputFiles[0].text).toString('base64'));
}
const p=await load('src/core/popup-theme.ts');
const surface=await load('src/core/popup-surface.ts');
const batch=await load('src/core/theme-surface.ts');
const {oklab}=await load('src/core/theme-palette.ts');
const {generateAll}=await load('src/core/generator.ts');
const {parseSource}=await load('src/core/source-parser.ts');
const {atmosphericLayers,sampleBackgroundPng}=await load('src/core/theme-sampling.ts');
const pixels=(rgb,n=200,a=255)=>Array.from({length:n},()=>[...rgb,a]).flat();
const lightness=hex=>{const c=p.popupRgb(hex);return oklab(c.r,c.g,c.b).l;};
const chroma=hex=>{const c=p.popupRgb(hex),lab=oklab(c.r,c.g,c.b);return Math.hypot(lab.a,lab.b);};
const hue=hex=>{const c=p.popupRgb(hex),lab=oklab(c.r,c.g,c.b);return Math.atan2(lab.b,lab.a);};
for(const rgb of [[255,100,180],[75,30,160],[18,28,90],[250,200,25],[0,255,0],[0,220,250]]) {
 const theme=p.recommendPopupTheme(pixels(rgb));
 assert.equal(theme.mode,'auto');
 assert.ok(lightness(theme.deepHex)<lightness(theme.secondaryHex));
 assert.ok(lightness(theme.secondaryHex)<1);
 assert.equal(theme.mainHex,theme.deepHex,'editor and 10% stop describe the same actual color');
 assert.ok(lightness(theme.deepHex)>=.545&&lightness(theme.deepHex)<=.905,'automatic top uses a visible lightness appropriate to its hue');
 assert.ok(chroma(theme.deepHex)>.10,'automatic top retains substantial color');
 const top=p.popupRgb(theme.deepHex),channels=[top.r,top.g,top.b];
 assert.ok((Math.max(...channels)-Math.min(...channels))/Math.max(...channels)>.65,'representative hues are saturated, not washed out');
 const originalHex='#'+rgb.map(v=>v.toString(16).padStart(2,'0')).join('');
 assert.ok(Math.acos(Math.min(1,Math.cos(hue(theme.deepHex)-hue(originalHex))))<.04,'vivid color retains source hue');
 assert.ok(chroma(theme.secondaryHex)/chroma(theme.deepHex)>=.38&&chroma(theme.secondaryHex)/chroma(theme.deepHex)<=.61);
 for(const hex of [theme.mainHex,theme.deepHex,theme.secondaryHex])assert.match(hex,/^#[A-F0-9]{6}$/);
 const paint=p.popupGradient(theme);
 assert.deepEqual(paint.gradientStops.map(s=>s.position),[.1,.5,1]);
 assert.deepEqual(paint.gradientStops.at(-1).color,{r:1,g:1,b:1,a:1});
 for(const point of paint.gradientHandlePositions)near(point.x,.5);
 near(paint.gradientHandlePositions[0].y,0);near(paint.gradientHandlePositions[1].y,1);
}
for(const rgb of [[255,255,255],[120,120,120],[0,0,0]])assert.equal(p.recommendPopupTheme(pixels(rgb)).mode,'fallback');
assert.equal(p.recommendPopupTheme(pixels([255,0,0],200,0)).mode,'fallback');
const blue=p.recommendPopupTheme(pixels([20,50,200]));
const transparent=p.recommendPopupTheme([...pixels([20,50,200]),...pixels([255,0,0],1000,0)]);
assert.equal(blue.mainHex,transparent.mainHex);
const background=pixels([240,190,210]),decor=pixels([80,35,180]);
const base=p.recommendPopupTheme(background),priority=p.recommendPopupTheme(background,decor);
near(priority.atmosphereWeight,.7);
assert.equal(priority.mainHex,p.recommendPopupTheme(decor).mainHex,'eligible Decor gets the leading vote against another background hue');
assert.notEqual(priority.mainHex,base.mainHex);
assert.match(priority.note,/Decor/);
assert.equal(p.recommendPopupTheme(background,pixels([80,35,180],20)).mainHex,priority.mainHex,'thumbnail density does not change source weight');
for(const ignored of [pixels([255,255,255]),pixels([0,0,0]),pixels([255,0,0],200,0),[...pixels([80,35,180],1),...pixels([0,0,0],199,0)]]) {
 const result=p.recommendPopupTheme(background,ignored);
 assert.equal(result.mainHex,base.mainHex);assert.equal(result.atmosphereWeight,0);
}
const weak=p.recommendPopupTheme(background,pixels([80,35,180],200,16));
assert.ok(weak.atmosphereWeight<priority.atmosphereWeight,'alpha reduces the Decor priority budget');
const tiny=p.recommendPopupTheme(background,[...pixels([80,35,180],4),...pixels([0,0,0],196,0)]);
assert.ok(tiny.atmosphereWeight<.35);assert.equal(tiny.mainHex,base.mainHex);
assert.equal(p.recommendPopupTheme([],decor).mainHex,p.recommendPopupTheme(decor).mainHex,'Decor works if the background is unavailable');
const ambiguous=p.recommendPopupTheme([...pixels([10,50,230]),...pixels([240,30,120])]);
assert.ok(ambiguous.confidence<.18);assert.equal(ambiguous.candidates.length,2);
const rare=p.recommendPopupTheme([...pixels([255,255,255],990),...pixels([255,100,180],10)]);
assert.equal(rare.lowColorCoverage,true);assert.equal(rare.mode,'auto');
const plentiful=p.recommendPopupTheme(pixels([255,100,180]));
assert.equal(rare.deepHex,plentiful.deepHex,'low coverage reduces confidence, not vividness');
assert.ok(rare.confidence<plentiful.confidence);
for(const hex of ['#FF7A20','#7F30E5','#000000','#FFFFFF','#BBBBBB','#FEFFFB']) {
 const manual=p.manualPopupTheme(hex);assert.equal(manual.deepHex,hex);assert.equal(manual.mainHex,hex);
 assert.ok(lightness(manual.secondaryHex)>=lightness(manual.deepHex)-.002);
}
const pale='#E4C9D8';assert.ok(chroma(p.derivePopupTheme(pale).deepHex)>chroma(pale)*2,'pale themes are enriched without a dark-grey top');
const yellow=p.derivePopupTheme('#FAC819');
assert.ok(p.popupRgb(yellow.deepHex).r>.9&&p.popupRgb(yellow.deepHex).g>.7,'yellow retains a bright color instead of ochre');
for(let i=0;i<36;i++) {
 const segment=i/6,c=180,x=c*(1-Math.abs(segment%2-1));
 const rgb=segment<1?[c,x,0]:segment<2?[x,c,0]:segment<3?[0,c,x]:segment<4?[0,x,c]:segment<5?[x,0,c]:[c,0,x];
 const hex='#'+rgb.map(v=>Math.round(v+40).toString(16).padStart(2,'0')).join('');
 const theme=p.derivePopupTheme(hex);
 assert.equal(theme.mainHex,theme.deepHex);
 assert.ok(lightness(theme.deepHex)>.54&&lightness(theme.secondaryHex)>lightness(theme.deepHex));
 assert.ok(Math.acos(Math.min(1,Math.cos(hue(theme.deepHex)-hue(hex))))<.06,'continuous hue sweep preserves theme identity');
}
assert.throws(()=>p.recommendPopupTheme([1,2,3]));assert.throws(()=>p.recommendPopupTheme([NaN,0,0,255]));
assert.throws(()=>p.manualPopupTheme('red'));assert.equal(p.manualPopupTheme('#bB11aa').mainHex,'#BB11AA');
const host=installHost();
const image=(name,x=0,y=0,w=100,h=100)=>node(name,x,y,w,h,{type:'RECTANGLE',fills:[{type:'IMAGE',imageRef:name}]});
const atmosphere=node('large vector wash',0,0,1242,1600,{type:'PEN',fills:[{type:'GRADIENT_LINEAR',gradientStops:[
 {position:0,color:{r:.8,g:.2,b:.6,a:1}},{position:1,color:{r:1,g:1,b:1,a:0}}]}]});
const source=node('source',6000,4000,1242,2688,{children:[
 node('@bg',0,0,1242,2688,{children:[image('input background',0,0,1242,2688)]}),
 node('@decor1',0,0,1242,2305,{children:[atmosphere,image('local decoration',100,500),
  node('small gradient decoration',100,500,200,200,{type:'RECTANGLE',fills:[{type:'GRADIENT_LINEAR',gradientStops:atmosphere.fills[0].gradientStops}]})]}),
 node('@hero',0,0,1242,2305,{children:[image('vehicle',20,800,900,900)]}),
 node('@decor2',0,0,1242,2305,{children:[image('front decoration',1100,900)]}),
 node('@title',0,405,1242,373,{children:[image('title',0,0,1242,373)]}),
 node('@logo',192,190,858,64,{children:[image('brand',0,0,858,64)]}),
 node('@slot-bottom-safe-area',0,2305,1242,383),
]});
host.page.appendChild(source);host.page.selection=[source];const original=JSON.stringify(source);
const ctx=await parseSource(source);
assert.equal(atmosphericLayers(ctx).length,0,'old seven-color sampling behavior unchanged');
assert.deepEqual(atmosphericLayers(ctx,true).map(x=>x.node.name),['large vector wash']);
const makeFrame=globalThis.mg.createFrame;let sampled;
globalThis.mg.createFrame=()=>{const f=makeFrame();f.exportAsync=async()=>{sampled=f;return new Uint8Array([1]);};return f;};
await sampleBackgroundPng(ctx,{includeColorVectors:true});
assert.deepEqual(sampled.children.map(n=>n.name),['@bg','large vector wash']);
assert.ok(sampled.removed);assert.equal(JSON.stringify(source),original);
await sampleBackgroundPng(ctx,{includeColorVectors:true,layers:'background'});
assert.deepEqual(sampled.children.map(n=>n.name),['@bg']);
await sampleBackgroundPng(ctx,{includeColorVectors:true,layers:'atmosphere'});
assert.deepEqual(sampled.children.map(n=>n.name),['large vector wash'],'large gradients are isolated without small decorations or background');
assert.ok(sampled.removed);assert.equal(JSON.stringify(source),original);
const noBg={...ctx,groupNodes:{...ctx.groupNodes}};delete noBg.groupNodes['@bg'];
await sampleBackgroundPng(noBg,{includeColorVectors:true});assert.deepEqual(sampled.children.map(n=>n.name),['large vector wash']);
globalThis.mg.createFrame=makeFrame;
let analyses=0;
const auto=p.recommendPopupTheme(pixels([210,40,150]));
const options={allowInputIssues:true,resolvePopupTheme:async()=>{analyses++;return auto;}};
const first=await generateAll(source,p.POPUP_IDS,()=>{},options);
assert.equal(analyses,1);assert.equal(first.popupThemeTargets.length,2);assert.equal(first.themeColorTargets.length,0);
assert.ok(first.results.every(r=>r.status!=='failed'),JSON.stringify(first.results));
const assets=JSON.parse(readFileSync('assets/packaged/fixed-bundle.json','utf8'));
for(const root of first.popupThemeTargets) {
 assert.ok(surface.isPopupSurface(root));
 const mask=surface.popupMask(root), template=assets.layouts[root.getPluginData('resource-slot-id')];
 function seek(n,name){if(n.name===name)return n;for(const child of n.children||[]){const x=seek(child,name);if(x)return x;}}
 const originalMask=seek(template,'@资源位固有-下层蒙版');
 near(mask.width,originalMask.width);near(mask.height,originalMask.height);
 assert.deepEqual(mask.relativeTransform,originalMask.transform);assert.equal(mask.isMask,true);
 assert.equal(mask.isMaskVisible,originalMask.props.isMaskVisible);
 assert.deepEqual(mask.fills[0].gradientStops.map(s=>s.position),[.1,.5,1]);
 const images=[];visit(root,n=>{for(const f of n.fills||[])if(f.type==='IMAGE')images.push(f.imageRef);});
 assert.ok(!images.includes('input background'));
 assert.ok(images.includes('vehicle')&&images.includes('title')&&images.includes('front decoration'));
 assert.equal(find(root,'@bg'),undefined);
 assert.deepEqual(find(root,'主题视觉').children.map(n=>n.name),['@decor1','@title','@hero','@decor2']);
}
const getShapes=root=>{
 const mask=surface.themeGradientSurface(root);
 function snapshot(n){const own={...n};delete own.children;if(n===root)delete own.pluginData;if(n===mask)delete own._fills;
  return {...own,children:(n.children||[]).map(snapshot)};}
 return JSON.stringify(snapshot(root));
};
const shapes=first.popupThemeTargets.map(getShapes);
const legacyNode=first.popupThemeTargets[0],meta=legacyNode.getPluginData(surface.POPUP_THEME_META);
legacyNode.setPluginData(surface.POPUP_THEME_META,JSON.stringify({...JSON.parse(meta),mainHex:'#F0CCDD'}));
assert.equal(surface.popupSurfaceContext('legacy','selection',[legacyNode]).mainHex,auto.deepHex,'legacy output editor shows its actual first stop');
legacyNode.setPluginData(surface.POPUP_THEME_META,meta);
assert.equal(surface.recolorPopupSurfaces(first.popupThemeTargets,'#00AA77'),2);
const current=surface.popupSurfaceContext('x','batch',first.popupThemeTargets);
assert.equal(current.mainHex,'#00AA77');assert.equal(current.mode,'manual');
for(const root of first.popupThemeTargets)assert.deepEqual(surface.popupMask(root).fills[0].gradientStops[0].color,p.popupRgb('#00AA77'),'manual choice is exactly the 10% color');
assert.deepEqual(first.popupThemeTargets.map(getShapes),shapes);
assert.equal(JSON.stringify(source),original);
const selected=batch.selectedThemeBatch(host.page,[first.popupThemeTargets[0]],surface.isPopupSurface);
assert.equal(selected.nodes.length,2);assert.equal(selected.scope,'batch');
const next=await generateAll(source,p.POPUP_IDS,()=>{},options);
assert.equal(analyses,2,'every new generation analyzes again');
assert.equal(next.ctx.popupTheme.mode,'auto');assert.equal(next.ctx.popupTheme.mainHex,auto.mainHex);
assert.notEqual(next.ctx.popupTheme.mainHex,current.mainHex,'last manual choice is not a generation preference');
assert.equal(batch.selectedThemeBatch(host.page,[next.popupThemeTargets[0]],surface.isPopupSurface).nodes.length,2);
const before=first.popupThemeTargets.map(n=>JSON.stringify([surface.popupMask(n).fills,n.getPluginData(surface.POPUP_THEME_META)]));
const rejecting=surface.popupMask(first.popupThemeTargets[1]);let fills=rejecting.fills,throwOnce=true;
Object.defineProperty(rejecting,'fills',{configurable:true,get:()=>fills,set:value=>{if(throwOnce){throwOnce=false;throw Error('reject fill');}fills=structuredClone(value);}});
assert.throws(()=>surface.recolorPopupSurfaces(first.popupThemeTargets,'#8833CC'),/reject fill/);
assert.deepEqual(first.popupThemeTargets.map(n=>JSON.stringify([surface.popupMask(n).fills,n.getPluginData(surface.POPUP_THEME_META)])),before);
assert.throws(()=>surface.recolorPopupSurfaces(next.popupThemeTargets,'#BAD'),/六位/);
assert.equal(JSON.stringify(source),original);
assert.deepEqual(host.page.selection,[source]);
let landscapeAnalyses=0;
const landscapeIds=['wechat-share-left-right-420x336','h5-header-left-right-750x587'];
const landscapeRun=await generateAll(source,landscapeIds,()=>{},
 {allowInputIssues:true,resolvePopupTheme:async()=>{landscapeAnalyses++;return auto;}});
assert.equal(landscapeAnalyses,1,'both landscape slots share one popup-theme analysis');
assert.equal(landscapeRun.popupThemeTargets.length,2,'landscape backgrounds join the gradient editor');
assert.ok(landscapeRun.results.every(r=>r.status!=='failed'),JSON.stringify(landscapeRun.results));
for(const result of landscapeRun.results){
 const root=host.page.children.find(n=>n.id===result.nodeId),bg=find(root,'@bg');
 assert.equal(bg.type,'FRAME');assert.equal(bg.children.length,1);
 const gradientLayer=bg.children[0];
 assert.equal(gradientLayer.name,'主题渐变');assert.equal(gradientLayer.type,'RECTANGLE');
 near(gradientLayer.width,bg.width);near(gradientLayer.height,bg.height);
 assert.deepEqual(gradientLayer.fills[0].gradientStops,p.popupGradient(auto).gradientStops);
}
// Mixed batches must update both native popup masks and landscape backgrounds.
const mixed=await generateAll(source,[...p.POPUP_IDS,...landscapeIds],()=>{},options);
assert.equal(mixed.popupThemeTargets.length,4);
const mixedRoots=mixed.popupThemeTargets;
const oldLandscapes=mixedRoots.filter(n=>landscapeIds.includes(n.getPluginData('resource-slot-id')));
for(const root of oldLandscapes) root.setPluginData(surface.POPUP_THEME_META,''); // r83 output
const reopened=await load('src/core/popup-surface.ts');
const recovered=batch.selectedThemeBatch(host.page,[find(oldLandscapes[0],'主题渐变')],reopened.isPopupSurface);
assert.equal(recovered.nodes.length,4,'reopening from an old landscape child recovers all four batch targets');
const oldBatch=landscapeRun.popupThemeTargets.map(n=>JSON.stringify(surface.themeGradientSurface(n).fills));
const mixedShapes=mixedRoots.map(getShapes);
assert.equal(reopened.recolorPopupSurfaces(recovered.nodes,'#2255CC'),4);
for(const root of mixedRoots) {
 assert.deepEqual(surface.themeGradientSurface(root).fills,[p.popupGradient(p.manualPopupTheme('#2255CC'))]);
 assert.ok(root.getPluginData(surface.POPUP_THEME_META));
}
assert.equal(reopened.popupSurfaceContext('reopened','batch',recovered.nodes).mainHex,'#2255CC');
assert.deepEqual(mixedRoots.map(getShapes),mixedShapes,'only designated gradient paint and output metadata change');
assert.deepEqual(landscapeRun.popupThemeTargets.map(n=>JSON.stringify(surface.themeGradientSurface(n).fills)),oldBatch,
 'other generation batches remain unchanged');
// If the final H5 write fails, earlier popup and WeChat writes must roll back.
const mixedBefore=mixedRoots.map(n=>JSON.stringify([surface.themeGradientSurface(n).fills,n.getPluginData(surface.POPUP_THEME_META)]));
const h5Paint=surface.themeGradientSurface(oldLandscapes.find(n=>n.getPluginData('resource-slot-id')===landscapeIds[1]));
let h5Fills=h5Paint.fills, rejectH5=true;
Object.defineProperty(h5Paint,'fills',{configurable:true,get:()=>h5Fills,set:value=>{
 if(rejectH5){rejectH5=false;throw Error('reject H5 gradient');}h5Fills=structuredClone(value);
}});
assert.throws(()=>reopened.recolorPopupSurfaces(mixedRoots,'#8833CC'),/reject H5/);
assert.deepEqual(mixedRoots.map(n=>JSON.stringify([surface.themeGradientSurface(n).fills,n.getPluginData(surface.POPUP_THEME_META)])),mixedBefore);
const sourceCopy=oldLandscapes[0].clone();source.appendChild(sourceCopy);
assert.equal(surface.isPopupSurface(sourceCopy),false,'generated copies inside an input cannot be recolored');
sourceCopy.remove();
assert.equal(surface.recolorPopupSurfaces(landscapeRun.popupThemeTargets,'#00AA77'),2,'landscape-only batches are editable');
assert.equal(JSON.stringify(source),original);
console.log('PASS: four-slot gradient updates, legacy landscape recovery after reopening, isolated batches, source protection and atomic rollback including H5.');
assert.equal(JSON.stringify(source),original);
console.log('PASS: continuous theme hue/deep-light-white stops, ambiguity/low color/neutral fallbacks, vector atmosphere sampling excludes Hero, popup background omission, native mask geometry, two-output batch edit/rollback, source intact and fresh sampling after manual changes.');
