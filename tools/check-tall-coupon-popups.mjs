import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { installHost, node, near, find } from './helpers/asset-host.mjs';
import { validSource } from './helpers/input-fixtures.mjs';
async function load(entry) {
 const b=await build({entryPoints:[entry],bundle:true,write:false,platform:'node',format:'esm'});
 return import(`data:text/javascript;base64,${Buffer.from(b.outputFiles[0].text).toString('base64')}`);
}
const {getAllRules,runRule}=await load('src/core/rule-engine.ts');
const {buildNode}=await load('src/core/node-builder.ts');
const {parseSource}=await load('src/core/source-parser.ts');
const {themeGradientSurface,recolorPopupSurfaces,markPopupTheme,isPopupSurface}=await load('src/core/popup-surface.ts');
const {manualPopupTheme}=await load('src/core/popup-theme.ts');
const {SLOT_CATEGORIES}=await load('src/core/slot-categories.ts');
const snapshot=n=>JSON.stringify(n,(k,v)=>k==='parent'?undefined:v);
const host=installHost(),source=validSource();host.enableNativeSideEffects();host.page.appendChild(source);
const rules=getAllRules('tall').filter(r=>r.id.startsWith('delivery-coupon-popup-'));
assert.equal(rules.length,3);assert.equal(getAllRules('wide').length,25);
const reference=JSON.parse(readFileSync('rules/tall-coupon-native-reference.json','utf8'));
const targets=rules.map(r=>{const n=reference.layouts[r.id],h=n.children.find(c=>c.name==='@hero');return[n.width,n.height,h.transform[0][2],h.transform[1][2],h.width,h.height];});
const ctx=await parseSource(source);ctx.popupTheme=manualPopupTheme('#8822CC');
// Wide and narrow replacement artworks must fit the same learned frames.
for(const subjectType of ['wide','tall']) for(const [i,rule] of getAllRules(subjectType).filter(r=>r.id.startsWith('delivery-coupon-popup-')).entries()) for(const [w,h] of [[300,900],[900,200]]) {
 ctx.subjectType=subjectType;
 const art=node('new campaign',0,0,w,h,{type:'RECTANGLE'});
 const title=node('new campaign title',0,0,600,180,{type:'RECTANGLE'});
 ctx.groupNodes['@hero']=node('@hero',0,0,1242,2305,{children:[art]});
 ctx.groupNodes['@title']=node('@title',0,0,1242,397,{children:[title]});
 const before=snapshot(source),v=runRule(rule,ctx),out=await buildNode(v,ctx),t=targets[i];
 near(out.width,t[0]);near(out.height,t[1]);
 const hero=find(out,'@hero');[hero.x,hero.y,hero.width,hero.height].forEach((a,j)=>near(a,t[j+2],.001));
 const transform=v.assetBindings.find(b=>b.targetName==='@hero').content.contentTransform;
 near(transform.scale,Math.min(t[4]/w,t[5]/h));
 assert.equal(out.children.filter(n=>/^券/.test(n.name)).length,i+1);
 assert.equal(out.children[0].isMask,true);assert.equal(out.children[1].name,'bg');assert.equal(out.children[2].name,'@hero');assert.equal(out.children.at(-1).name,'@title');
 assert.deepEqual(SLOT_CATEGORIES[rule.id],{style:'popup',business:'delivery'});
 const expectedMasks=[];const collect=n=>{if(n.svgMaskAppearance)expectedMasks.push(n);for(const c of n.children||[])collect(c);};collect(reference.layouts[rule.id]);
 const actualMasks=[];const collectBuilt=n=>{if(n.name==='形状结合备份 3')actualMasks.push(n);for(const c of n.children||[])collectBuilt(c);};collectBuilt(out);
 assert.equal(actualMasks.length,expectedMasks.length);
 expectedMasks.forEach((mask,index)=>{const imported=actualMasks[index].children[0];for(const property of ['fills','strokes','strokeWeight','effects'])assert.deepEqual(imported[property],mask.svgMaskAppearance[property],`native visible mask ${property}`);});
 const surface=themeGradientSurface(out);assert.equal(surface.fills[0].type,'GRADIENT_LINEAR');
 const button=JSON.stringify(find(out,'按钮')),border=JSON.stringify(find(out,'bg').strokes);
 markPopupTheme(out,ctx.popupTheme);assert(isPopupSurface(out));
 assert.equal(recolorPopupSurfaces([out],'#0088AA'),1);
 assert.equal(JSON.stringify(find(out,'按钮')),button);assert.equal(JSON.stringify(find(out,'bg').strokes),border);
 assert.equal(snapshot(source),before);
}
const bundle=JSON.parse(readFileSync('assets/packaged/fixed-bundle.json','utf8'));
for(const r of rules) {
 const a=bundle.layouts[r.id],native=reference.layouts[r.id];
 assert.deepEqual(a.children,native.children,'complete native fixed tree must survive packaging');
 const visit=n=>{if(n.props.isMask && n.svg){assert(n.svgMaskAppearance?.fills.length);assert(n.svgMaskAppearance?.strokes.length,'mask visible border preserved');}if(n.type==='TEXT') {assert(n.width>0&&n.height>0);assert(n.textStyles.length);assert.equal(n.textSizing,undefined);}for(const c of n.children||[])visit(c);};visit(a);
 assert.equal(a.children.find(n=>n.name==='@hero').children,undefined,'reference person is not packaged');
 assert.equal(a.children.find(n=>n.name==='@title').children,undefined,'reference campaign title is not packaged');
}
console.log('PASS: 3 shared coupon popups in both wide/tall; independent frame sizes/order/coupon counts; both artwork ratios; theme recolor isolates bg; source and wide registry preserved.');
