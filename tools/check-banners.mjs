import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {readFileSync} from 'node:fs';
import {installHost,node,find,visit,near,multiply} from './helpers/asset-host.mjs';
async function load(entry){const result=await build({entryPoints:[entry],bundle:true,write:false,platform:'node',format:'esm'});return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);}
const {bannerRules,topBannerRule}=await load('src/rules/banners.ts');
const {buildNode}=await load('src/core/node-builder.ts');
const {compositionBounds,transformedBox}=await load('src/core/decoration-layout.ts');
const {selectedThemeBatch,recolorThemeSurfaces,GENERATION_BATCH_META}=await load('src/core/theme-surface.ts');
const host=installHost(); host.enableNativeSideEffects();
globalThis.atob=undefined;
const white={type:'SOLID',color:{r:1,g:1,b:1,a:1}};
const image=(name,x,y,w,h)=>node(name,x,y,w,h,{type:'RECTANGLE',fills:[{type:'IMAGE',imageRef:'input-only:'+name}]});
const number=node('discount',5,6,45,25,{type:'TEXT',characters:'5折',fontRanges:[{start:0,end:2,font:{family:'Uni Sans',style:'Heavy Caps'}}],sizeRanges:[{start:0,end:2,size:25}],rangedFills:[{start:0,end:2,fills:[{type:'GRADIENT_LINEAR',gradientStops:[{position:0,color:{r:1,g:0,b:1,a:1}}]}]}]});
const title=node('@title',0,405,1242,373,{children:[
 node('masked lettering',60,0,800,330,{children:[image('glyph mask',0,0,800,330),node('glyph ink',0,0,800,330,{type:'RECTANGLE',fills:[white]})]}),
 node('discount badge',900,20,80,60,{children:[node('white heart',0,0,80,60,{type:'PEN',fills:[white]}),node('badge text',5,5,60,40,{children:[number]})]})]});
find(title,'glyph mask')._isMask=true;
const hero=node('@hero',0,0,1242,2304,{children:[image('vehicle A',52,1185,700,795),image('vehicle B',700,1300,495,400)]});
const bg=node('@bg',0,0,1242,2688,{children:[image('new background',0,0,1242,2688)]});
const decor=node('@decor',0,0,1242,2305,{children:[image('new decoration',900,20,200,100)]});
const ctx={sourceNodeId:'input-only',sourceArea:{x:0,y:0,w:1242,h:2305},groupNodes:{'@hero':hero,'@title':title,'@bg':bg,'@decor':decor},groupTransforms:{'@hero':[[1,0,0],[0,1,0]],'@decor':[[1,0,0],[0,1,0]]},groupOrder:['@bg','@hero','@decor','@title'],decorKeys:['@decor'],backgroundAlignment:'top',groups:{},warnings:[],diagnostics:[],themeColor:{id:'blue',mode:'manual',confidence:1,note:''}};
const before=JSON.stringify(ctx.groupNodes);
assert.equal(bannerRules.length,8);
const outputs=[];
for(const rule of bannerRules){
 if(rule.color) assert.equal(rule.color,'#FF6435');
 const out=await buildNode(rule.build(ctx),ctx);host.page.appendChild(out);outputs.push(out);
 near(out.width,rule.width);near(out.height,rule.height);
 out.setPluginData(GENERATION_BATCH_META,'r30-batch');
 const viewport=find(out,'@hero');const composition=find(viewport,'主体组合');
 const world=viewport.absoluteTransform;
 near(world[0][0],-1);near(world[1][1],1);near(world[0][1],0);near(world[1][0],0);
 const a=find(composition,'vehicle A'),b=find(composition,'vehicle B');
 const scale=a.width/700;near(a.height/795,scale);near(b.width/495,scale);near(b.height/400,scale);
 const aw=transformedBox(a,a.absoluteTransform),bw=transformedBox(b,b.absoluteTransform);
 assert.ok(aw.x+aw.w>bw.x+bw.w,'mirror entire composition once; A now extends to the right of B');
 assert.equal(composition.children.length,2);
 assert.equal(find(out,'@cta').name,'@cta');
 if(rule.id==='home-super-710x180'){near(out.cornerRadius,24);near(find(out,'@cta').x,564);near(find(out,'@cta').y,24);}
 if(rule.id==='delivery-bottom-710x160')near(find(out,'@cta').y,17);
 if(rule.id==='qingju-cross-710x170')near(find(out,'@cta').x,568);
 const button=find(out,'蒙版备份');if(button){near(button.fills[0].color.g,100/255);near(button.fills[0].color.b,53/255);}
 if(['delivery-bottom-710x160','hitch-banner-690x180','qingju-cross-710x140','trip-super-1065x225'].includes(rule.id)){
  const shadow=button.effects.find(e=>e.type==='DROP_SHADOW'&&e.isVisible);
  const large=['delivery-bottom-710x160','hitch-banner-690x180'].includes(rule.id);
  near(shadow.offset.y,large?5:4.484126567840576);near(shadow.radius,large?14:12.555554389953613);
  near(shadow.color.r,1);near(shadow.color.g,.3960784375667572);near(shadow.color.b,.003921568859368563);near(shadow.color.a,.17462457716464996);
 }
 if(rule.id==='qingju-cross-710x170'){
  const shadow=button.effects.find(e=>e.type==='DROP_SHADOW'&&e.isVisible);near(shadow.offset.y,4.444444179534912);near(shadow.radius,12.444443702697754);
 }
 if(rule.id==='trip-super-1065x225'){
  const title=find(out,'@title'),header=find(title,'送心意 就是快');
  assert.equal(header.textAutoResize,'WIDTH_AND_HEIGHT');assert.equal(header.characters,'送心意 就是快');
  near(header.x,22.332931518554688);near(header.y,36.317752838134766);
  for(const sibling of title.children.filter(n=>n.type==='TEXT'&&n!==header))assert.equal(sibling.textAutoResize,'NONE','only the failing single-line header changes sizing policy');
  near(title.width,707.2760620117188);near(title.height,198.3193817138672);
 }

 if(rule.color){
  const art=find(out,'@title');const ink=find(art,'glyph ink').fills[0].color;
  near(ink.r,1);near(ink.g,parseInt(rule.color.slice(3,5),16)/255);
  assert.deepEqual(find(art,'white heart').fills,[white]);
  assert.equal(find(art,'glyph mask').fills[0].type,'IMAGE');
  const spans=find(art,'discount').rangedFills;assert.equal(spans.at(-1).fills[0].gradientStops[0].color.g,100/255);
  assert.ok(art.relativeTransform[0][0]>0,'title must not be mirrored');
 } else {
  assert.ok(find(out,'@title').children.some(n=>n.type==='TEXT'),'fixed copy remains editable');
  if(rule.id==='address-710x110'){const label=find(out,'七夕送心意就是快 发单5折起');assert.deepEqual(label.rangedFills[0].fills.map(p=>p.color),[{r:0,g:0,b:0,a:1}]);for(const span of label.rangedFills.slice(1))assert.deepEqual(span.fills.map(p=>p.color),[{r:1,g:100/255,b:53/255,a:1}]);}
 }
}
const top=await buildNode(topBannerRule.build(ctx),ctx);host.page.appendChild(top);
const topHero=find(top,'@hero');assert.ok(topHero.absoluteTransform[0][0]>0);
const topTitle=find(top,'@title');
assert.deepEqual(find(topTitle,'glyph ink').fills,find(title,'glyph ink').fills,'top title keeps input glyph color');
assert.deepEqual(find(topTitle,'discount').rangedFills,find(title,'discount').rangedFills,'top title keeps input gradient');
assert.deepEqual(find(topTitle,'white heart').fills,find(title,'white heart').fills,'top title keeps input contrast');
assert.ok(find(top,'new background'));assert.ok(find(top,'new decoration'));assert.equal(find(top,'@cta'),undefined);
assert.ok(top.children.indexOf(find(top,'@decor'))>top.children.indexOf(topHero),'source Decor/Hero overlap order retained');
assert.equal(JSON.stringify(ctx.groupNodes),before,'source geometry, paint and text must remain unchanged');
const beforeForeground=outputs.map(o=>JSON.stringify(find(o,'@cta')));
const scope=selectedThemeBatch(host.page,[find(outputs[0],'vehicle A')]);assert.equal(scope.nodes.length,8);assert.equal(scope.scope,'batch');
assert.equal(recolorThemeSurfaces(scope.nodes,'green'),8);
assert.deepEqual(outputs.map(o=>JSON.stringify(find(o,'@cta'))),beforeForeground);
assert.ok(!scope.nodes.includes(top));
for(const [w,h] of [[2400,400],[400,1900]]){
 const varied={...ctx,groupNodes:{...ctx.groupNodes,'@hero':node('@hero',0,0,1242,2304,{children:[image('different theme',-100,500,w,h)]})}};
 const out=await buildNode(bannerRules[0].build(varied),varied);const pic=find(out,'different theme');near(pic.width/w,pic.height/h);
}
const bundle=JSON.parse(readFileSync('assets/packaged/fixed-bundle.json','utf8'));
for(const rule of bannerRules){let texts=0;const walk=n=>{if(n.name==='@hero')assert.equal((n.children||[]).length,0);if(n.type==='TEXT')texts++;(n.children||[]).forEach(walk);};walk(bundle.layouts[rule.id]);if(!rule.color)assert.ok(texts>0);}
console.log('PASS: eight mirrored full-composition banners, fixed native copy/CTA, recolored mask lettering and discount text, white heart preserved, source unchanged, top banner new background/Decor and original orientation, batch recoloring and varied subject ratios.');
