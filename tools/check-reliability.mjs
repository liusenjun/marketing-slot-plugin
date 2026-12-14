import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {installHost,node} from './helpers/asset-host.mjs';
const bundle=await build({stdin:{contents:`export * from './src/core/generation-runtime'; export * from './src/core/generator'; import './src/rules/index';`,resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'esm'});
let serial=0;
async function fresh(){ return import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text+`\n// ${++serial}`).toString('base64')}`); }
const {GenerationRuntime,GenerationStopped}=await fresh();
const slow=new GenerationRuntime({runId:'slow'}).scope('font');
assert.equal(await slow.wait('load',()=>new Promise(r=>setTimeout(()=>r(42),25))),42,'slow valid work succeeds');
const scope = new GenerationRuntime({runId:'rejection'}).scope('font');
await assert.rejects(scope.wait('load',async()=>{throw Error('unavailable');},'font'),/unavailable/);
let calls=0;
await assert.rejects(scope.wait('load',async()=>++calls,'font'),/unavailable/);
assert.equal(calls,0);
const cancelRun=new GenerationRuntime({runId:'cancel'});const cancelScope=cancelRun.scope('svg');let resolveSvg;
const pending=cancelScope.wait('svg',()=>new Promise(r=>resolveSvg=r),undefined,n=>n.remove());
await new Promise(r=>setTimeout(r,5));cancelRun.cancel();await assert.rejects(pending,GenerationStopped);
const lateNode=node('late',0,0,1,1);resolveSvg(lateNode);await new Promise(r=>setTimeout(r,5));assert.equal(lateNode.removed,true);
let valid=true;const changed=new GenerationRuntime({runId:'change',validate:()=>valid}).scope('font');let resolveChanged;
const changedWait=changed.wait('load',()=>new Promise(r=>resolveChanged=r));await new Promise(r=>setTimeout(r,5));valid=false;resolveChanged(true);await assert.rejects(changedWait,GenerationStopped);

function fixture(host){const source=node('source',300,700,1242,2688,{children:[
 node('@bg',0,0,1242,2688),node('@title',0,400,1100,300),node('@hero',100,800,1000,1000),node('@logo',100,100,800,60),node('@decor1',0,0,1242,2305),node('@slot-bottom-ui',0,1610,1242,695),node('@slot-bottom-safe-area',0,2305,1242,383)]});host.page.appendChild(source);host.page.selection=[source];return source;}
for(const failure of ['none','image-reject','font-reject','cancel']){
 const api=await fresh(),host=installHost(),source=fixture(host);const before=JSON.stringify(source);
 let imageCalls=0;let sawHidden=false;
 const runtime=new api.GenerationRuntime({runId:failure,
 onEvent:e=>{if(e.operation.startsWith('导入固定图片')){sawHidden=host.page.children.some(n=>n.name==='资源位临时构建区'&&n.isVisible===false);if(failure==='cancel')runtime.cancel();}}});
 const image=mg.createImage;mg.createImage=bytes=>{imageCalls++;return failure==='image-reject'?Promise.reject(Error("image rejected")):image(bytes);};
 if(failure==='font-reject')mg.loadFontAsync=async()=>{throw Error('unavailable');};
 const result=await api.generateAll(source,['splash-640x960','popup-three-coupons-884x1178'],(done)=>{
   if(done===1){const output=host.page.children.find(n=>n.getPluginData('resource-slot-id'));assert.ok(output.x>=source.x+source.width+200,'first output placed before subsequent resource');}
 },{allowInputIssues:true,runtime});
 assert.equal(JSON.stringify(source),before,'source unchanged');
 assert.ok(!host.page.children.some(n=>n.name==='资源位临时构建区'),'partial staging removed');
 assert.deepEqual(host.page.selection,[source]);
 assert.equal(result.results[0].status==='failed',false,'earlier success retained');
 if(failure==='none'){assert.equal(result.results.length,2);assert.ok(result.results.every(r=>r.status!=='failed'));assert.ok(sawHidden);}
 if(failure==='image-reject'){assert.equal(result.results[1].status,'failed');assert.equal(imageCalls,1);assert.ok(sawHidden);}
 if(failure==='font-reject')assert.equal(result.results[1].status,'failed');
 if(failure==='cancel'){assert.equal(result.stopped,true);assert.equal(result.results.length,1);assert.equal(imageCalls,0);}
}
console.log('PASS: slow success, dependency rejection, late SVG cleanup, cancel, page validation; actual generator with hidden staging, incremental placement, source preservation and partial cleanup.');
