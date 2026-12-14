import assert from 'node:assert/strict';
import vm from 'node:vm';
import { build } from 'esbuild';
import { node, installHost } from './helpers/asset-host.mjs';
async function code(entry) { return (await build({entryPoints:[entry],bundle:true,write:false,platform:'node',format:'cjs'})).outputFiles[0].text; }
async function load(entry) { const module={exports:{}};vm.runInNewContext(await code(entry),{module,mg:globalThis.mg});return module.exports; }
const host=installHost(), page=host.page;
const categories=await load('src/core/slot-categories.ts');
const {registeredRules}=await load('src/rules/index.ts');
const layout=await load('src/core/batch-layout.ts');
assert.deepEqual(Object.keys(categories.SLOT_CATEGORIES).sort(),Array.from(registeredRules,r=>r.id).sort());
assert.deepEqual(Array.from(categories.categoryGroups(registeredRules,'style'),g=>g.members.length),[2,5,10,2,3]);
assert.deepEqual(Array.from(categories.categoryGroups(registeredRules,'business'),g=>g.members.length),[2,6,9,5]);
const batchKey='marketing-generation-batch';
const outputs=registeredRules.map((r,i)=>{
 const n=node(`设计师改名-${i}`,10+i,20+i,r.width,r.height,{children:[node('手改文字',3,7,40,20,{type:'TEXT',characters:'我的新文案'})]});
 n.setPluginData(batchKey,'batch-A');n.setPluginData('resource-slot-id',r.id);page.appendChild(n);return n;
});
const source=node('源开屏',0,0,1242,2688);page.appendChild(source);
const other=node('其他批次',-100,-200,710,180);other.setPluginData(batchKey,'batch-B');other.setPluginData('resource-slot-id','home-super-710x180');page.appendChild(other);
outputs[0]._width+=300; // designer resize
outputs[1].relativeTransform=[[0,-1,20],[1,0,30]]; // rotated resource
outputs[3].children[0].fills=[{type:'SOLID',color:{r:.1,g:.3,b:.8,a:1}}];
const snapshot=n=>JSON.stringify({id:n.id,name:n.name,w:n.width,h:n.height,linear:n.relativeTransform.map(row=>row.slice(0,2)),children:n.children,fills:n.fills});
const originals=outputs.map(snapshot), sourceBefore=JSON.stringify(source), otherBefore=JSON.stringify(other);
function assertHorizontal(nodes, expectedTop, headingGap=100) {
 const bounds=Array.from(nodes,n=>{
  const t=n.relativeTransform;
  const points=[[0,0],[n.width,0],[0,n.height],[n.width,n.height]].map(([x,y])=>({x:t[0][0]*x+t[0][1]*y+t[0][2],y:t[1][0]*x+t[1][1]*y+t[1][2]}));
  return {left:Math.min(...points.map(p=>p.x)),right:Math.max(...points.map(p=>p.x)),top:Math.min(...points.map(p=>p.y))};
 }).sort((a,b)=>a.left-b.left);
 assert.ok(bounds.every(b=>Math.abs(b.top-expectedTop)<1e-6),'all current visual bounds share a top edge, including resized/rotated outputs');
 for(let i=1;i<bounds.length;i++) assert.ok(bounds[i].left-bounds[i-1].right>=80-1e-6,'horizontal frames never overlap');
 const headings=page.children.filter(n=>n.getPluginData(layout.LAYOUT_HEADER_META));
 assert.ok(headings.every(n=>n.y===expectedTop-headingGap),'all category headings share one row');
 assert.equal(new Set(headings.map(n=>n.x)).size,headings.length);
 assert.ok(bounds.at(-1).right-bounds[0].left>4000,'wide batches do not wrap');
}
await layout.arrangeBatch(page,'batch-A','style',{x:2000,y:100});
const styleHeadings=page.children.filter(n=>n.getPluginData(layout.LAYOUT_HEADER_META));
assert.equal(styleHeadings.length,0,'style layout creates no category text');
for(const group of categories.categoryGroups(Array.from(outputs,n=>({id:layout.outputSlotId(n),node:n})),'style')) {
 const plan=layout.planBatchLayout(group.members.map(item=>item.node),'style',{x:0,y:0});
 assert.equal(plan.headings.length,0);
 assert.equal(plan.placements.length,group.members.length);
 // Generation/reorder use the same within-category positions, including banner rows.
 if(group.id==='banner') {
  for(const count of [group.members.length,group.members.length-1]) {
   const grid=layout.planBatchLayout(group.members.slice(0,count).map(item=>item.node),'style',{x:0,y:0}).placements;
   const ys=[...new Set(grid.map(p=>p.y))].sort((a,b)=>a-b);
   assert.equal(ys.length,Math.ceil(count/2));
   for(let i=0;i<ys.length;i++) {
    const row=grid.filter(p=>p.y===ys[i]);
    assert.equal(row.length,i===ys.length-1&&count%2?1:2);
    assert.equal(row[0].x,0);
    if(i>0) {
     const previous=grid.filter(p=>p.y===ys[i-1]);
     assert.equal(ys[i]-ys[i-1],Math.max(...previous.map(p=>p.node.height))+120);
    }
   }
  }
 }
 const baseX=group.members[0].node.x-plan.placements[0].x;
 const baseY=group.members[0].node.y-plan.placements[0].y;
 for(let i=0;i<group.members.length;i++) {
  assert.ok(Math.abs(group.members[i].node.x-plan.placements[i].x-baseX)<1e-6);
  assert.ok(Math.abs(group.members[i].node.y-plan.placements[i].y-baseY)<1e-6);
 }
}
assert.deepEqual(outputs.map(snapshot),originals,'contents, identity, resized geometry and rotation survive');
assert.equal(JSON.stringify(source),sourceBefore);assert.equal(JSON.stringify(other),otherBefore);
assert.equal(page.children.filter(n=>n.getPluginData(layout.LAYOUT_HEADER_META)).length,0);
for(let i=0;i<5;i++){
 const old=node(`分类 · 旧标题 ${i}`,2000,100,300,40,{type:'TEXT'});
 old.setPluginData(batchKey,'batch-A');old.setPluginData(layout.LAYOUT_HEADER_META,'1');page.appendChild(old);
}
await layout.arrangeBatch(page,'batch-A','style');
assert.equal(page.children.filter(n=>n.getPluginData(layout.LAYOUT_HEADER_META)).length,0,'style reorder removes legacy category text');
const allPositions=outputs.map(n=>[n.x,n.y]);
await layout.arrangeBatch(page,'batch-A','business');
assertHorizontal(outputs,540,440);
const businessBars=page.children.filter(n=>n.getPluginData(layout.LAYOUT_HEADER_META));
assert.equal(businessBars.length,4);
for(const bar of businessBars){
 assert.equal(bar.type,'FRAME');assert.equal(bar.height,360);
 assert.deepEqual(bar.fills[0].color,{r:1,g:100/255,b:54/255,a:1});
 assert.equal(bar.children.length,1);assert.equal(bar.children[0].characters,bar.name.replace('业务 · ',''));
 assert.equal(bar.children[0].x,(bar.width-bar.children[0].width)/2);
 assert.equal(bar.children[0].y,(bar.height-bar.children[0].height)/2);
}
const businessPlan=layout.planBatchLayout(registeredRules.map(r=>{
 const n=node(r.name,0,0,r.width,r.height);n.setPluginData('resource-slot-id',r.id);return n;
}),'business',{x:0,y:0});
for(let i=1;i<businessPlan.placements.length;i++) {
 const a=businessPlan.placements[i-1],b=businessPlan.placements[i];
 const same=categories.SLOT_CATEGORIES[layout.outputSlotId(a.node)].business===categories.SLOT_CATEGORIES[layout.outputSlotId(b.node)].business;
 assert.equal(b.x-a.x-a.node.width,same?80:400,'business gaps distinguish within-group and between-group');
}
for(const heading of businessPlan.headings){
 const group=categories.categoryGroups(registeredRules,'business').find(g=>g.name===heading.name);
 const placed=businessPlan.placements.filter(p=>group.members.some(m=>m.id===layout.outputSlotId(p.node)));
 assert.equal(heading.width,placed.at(-1).x+placed.at(-1).node.width-placed[0].x);
 assert.equal(heading.height,360);
}
assert.notDeepEqual(outputs.map(n=>[n.x,n.y]),allPositions);
assert.deepEqual(outputs.map(snapshot),originals);
assert.equal(page.children.filter(n=>n.getPluginData(layout.LAYOUT_HEADER_META)).length,4,'old headings replaced, never duplicated');
const businessPositions=outputs.map(n=>[n.x,n.y]);
await layout.arrangeBatch(page,'batch-A','business');
assert.deepEqual(outputs.map(n=>[n.x,n.y]),businessPositions,'same mode has no position drift');
await layout.arrangeBatch(page,'batch-A','style');
await layout.arrangeBatch(page,'batch-A','business');
assert.deepEqual(outputs.map(n=>[n.x,n.y]),businessPositions,'switching between styles and businesses preserves the batch anchor');
assert.deepEqual(Array.from(layout.selectedLayoutBatches([outputs[0].children[0]])),['batch-A']);
assert.deepEqual(Array.from(layout.selectedLayoutBatches([outputs[0],other])).sort(),['batch-A','batch-B']);
const excluded=outputs[2].clone();source.appendChild(excluded);
assert.equal(layout.batchNodes(page,'batch-A').length,22,'never collect copies inside source');
assert.equal(layout.selectedLayoutBatches([excluded]).length,0);
excluded.remove();
// Deleted members and renamed layers are handled from durable metadata.
outputs[4].remove();await layout.arrangeBatch(page,'batch-A','style');
assert.equal(layout.batchNodes(page,'batch-A').length,21);
const container=node('用户容器',0,0,3000,3000);page.appendChild(container);container.appendChild(outputs[5]);
const beforeNested=outputs.filter(n=>!n.removed).map(n=>[n.x,n.y]);
await assert.rejects(layout.arrangeBatch(page,'batch-A','business'),/容器/);
assert.deepEqual(outputs.filter(n=>!n.removed).map(n=>[n.x,n.y]),beforeNested);
page.appendChild(outputs[5]);
// Font failure leaves original outputs and headings untouched.
const oldLoad=mg.loadFontAsync;mg.loadFontAsync=async()=>false;
const beforeFailure=page.children.map(n=>JSON.stringify(n));
await assert.rejects(layout.arrangeBatch(page,'batch-A','business'),/字体/);
assert.deepEqual(page.children.map(n=>JSON.stringify(n)),beforeFailure);mg.loadFontAsync=oldLoad;
// A failed host position write rolls back all moved roots and removes staged headings.
const victim=outputs[7], savedX=victim.x;let fail=true;
Object.defineProperty(victim,'x',{configurable:true,get(){return this._transform[0][2]},set(x){if(fail){fail=false;throw Error('host-write');}this._transform[0][2]=x;}});
const rollbackBefore=page.children.map(n=>JSON.stringify(n));
await assert.rejects(layout.arrangeBatch(page,'batch-A','business'),/host-write/);
assert.deepEqual(page.children.map(n=>JSON.stringify(n)),rollbackBefore);assert.equal(victim.x,savedX);
// Native message handler: reopen selects batch from child; dedup; cross-page guard.
const messages=[],events=new Map(),ui={postMessage:m=>messages.push(m)};let undo=0;
const mgControl={...mg,ui,showUI(){},on:(name,f)=>events.set(name,f),commitUndo(){undo++}};
vm.runInNewContext(await code('src/code.ts'),{mg:mgControl,__html__:'',setTimeout,clearTimeout});
page.selection=[outputs[0].children[0]];
await ui.onmessage({type:'ping'});await ui.onmessage({type:'check-selection'});
const context=messages.findLast(m=>m.type==='layout-context').context;
assert.equal(context.count,21);
const request={type:'reorder-outputs',categoryMode:'business',contextToken:context.token,requestId:'reorder-once'};
await ui.onmessage(request);await ui.onmessage({pluginMessage:request});assert.equal(undo,1);
assert.equal(messages.findLast(m=>m.type==='layout-updated').count,21);
page.selection=[outputs[0],other];events.get('selectionchange')();
assert.equal(messages.findLast(m=>m.type==='layout-context').context,null);
await ui.onmessage({...request,requestId:'stale'});assert.match(messages.at(-1).reason,/目标已变化/);assert.equal(undo,1);
page.selection=[outputs[0]];events.get('selectionchange')();
const beforePage=messages.findLast(m=>m.type==='layout-context').context;
mgControl.document.currentPage=node('另一个页面',0,0,0,0,{type:'PAGE',selection:[]});
await ui.onmessage({...request,contextToken:beforePage.token,requestId:'other-page'});assert.match(messages.at(-1).reason,/目标已变化/);assert.equal(undo,1);
console.log('PASS: 22 exact mappings; dual grouping; whole-batch reorder preserves edited content, IDs, size and rotation; deleted roots; source/other batch exclusion; heading replacement; font/write rollback; reopening, dedup, ambiguous selection and cross-page protection.');

// Reordering reuses persisted batch color without sampling the input again.
mg.document.currentPage=page;
outputs.forEach(n=>{if(!n.removed)n.setPluginData(layout.BUSINESS_THEME_META,'#7030BB');});
await layout.arrangeBatch(page,'batch-A','business');
let themedBars=page.children.filter(n=>n.getPluginData(layout.LAYOUT_HEADER_META)&&n.getPluginData(batchKey)==='batch-A');
assert.ok(themedBars.length>0);
for(const bar of themedBars){
 assert.deepEqual(bar.fills[0].color,{r:112/255,g:48/255,b:187/255,a:1});
 assert.deepEqual(bar.children[0].rangedFills[0].fills[0].color,{r:1,g:1,b:1,a:1});
}
await layout.arrangeBatch(page,'batch-A','style');
await layout.arrangeBatch(page,'batch-A','business');
themedBars=page.children.filter(n=>n.getPluginData(layout.LAYOUT_HEADER_META)&&n.getPluginData(batchKey)==='batch-A');
assert.ok(themedBars.every(n=>n.fills[0].color.b===187/255));
console.log('PASS: business bar color reuses stored 10% theme through style/business reorder; titles stay white.');
