import assert from 'node:assert/strict';
import vm from 'node:vm';
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { installHost } from './helpers/asset-host.mjs';
import { validSource } from './helpers/input-fixtures.mjs';
const result=await build({entryPoints:['src/code.ts'],bundle:true,write:false,platform:'node',format:'cjs',plugins:[{name:'generation-spy',setup(b){
 b.onLoad({filter:/core\/generator\.ts$/},()=>({contents:'export const generateAll=(...args)=>globalThis.__generate(...args);',loader:'ts'}));
}}]});
const html=readFileSync('src/ui.html','utf8'),uiCode=readFileSync('src/ui.ts','utf8');
assert.ok(!html.includes('hero-binding'));assert.ok(!uiCode.includes('begin-hero-binding'));
const code=result.outputFiles[0].text,host=installHost(),page=host.page,source=validSource();page.appendChild(source);page.selection=[source];
const storage=new Map(),messages=[],events=new Map();let runs=0,lastOptions;
const storageKey=`resource-slot-subject-v1:${globalThis.mg.document.id}:${page.id}:${source.id}`;
// r86 bindings to deleted materials must be ignored without blocking generation.
storage.set(storageKey,{subjectType:'tall',heroes:{'address-710x110':'deleted-material'}});
const mg={...globalThis.mg,ui:{postMessage:m=>messages.push(m)},showUI(){},on:(event,fn)=>events.set(event,fn),
 clientStorage:{getAsync:async key=>structuredClone(storage.get(key)),setAsync:async(key,value)=>storage.set(key,structuredClone(value))}};
const launch=()=>vm.runInNewContext(code,{mg,__html__:'',setTimeout,clearTimeout,__generate:async(s,ids,progress,options)=>{
 assert.equal(s,source);runs++;lastOptions=options;
 return {results:[],ctx:{warnings:[],diagnostics:[]},themeColorTargets:[],popupThemeTargets:[]};
}});
launch();let serial=0;
const send=async data=>{await mg.ui.onmessage({...data,requestId:`m${++serial}`});await new Promise(r=>setImmediate(r));};
const latest=type=>messages.findLast(m=>m.type===type);
const snapshot=n=>JSON.stringify(n,(key,value)=>key==='parent'?undefined:value),before=snapshot(source);
await send({type:'ping'});await send({type:'check-selection'});
assert.equal(latest('selection-status').nodeId,source.id);assert.equal(latest('slots-list').subjectType,'tall');
assert.ok(!messages.some(m=>m.type==='hero-bindings'));
const savedBefore=JSON.stringify([...storage]);
await send({type:'analyze-subject',sourceId:source.id});
assert.equal(latest('subject-analysis').recommendation,'full','new analysis does not reuse saved tall choice');
assert.equal(latest('subject-analysis').sourceId,source.id);
assert.equal(latest('subject-analysis').requestId,`m${serial}`);
assert.equal(runs,0,'analysis does not generate');
assert.equal(JSON.stringify([...storage]),savedBefore,'analysis does not save a choice');
assert.equal(snapshot(source),before,'analysis is read-only');
await send({type:'analyze-subject',sourceId:'stale-source'});
assert.equal(latest('subject-analysis-error').sourceId,'stale-source');
assert.equal(latest('subject-analysis-error').requestId,`m${serial}`);

const ids=latest('slots-list').slots.map(s=>s.id);
await send({type:'generate',sourceId:source.id,subjectType:'tall',selectedIds:ids,allowInputIssues:true});
assert.equal(runs,1);assert.equal(lastOptions.subjectType,'tall');assert.ok(!('slotHeroNodes' in lastOptions));
await send({type:'set-subject-type',sourceId:source.id,subjectType:'wide'});
assert.deepEqual(Object.keys(storage.get(storageKey)),['subjectType']);
assert.equal(latest('subject-type-saved').subjectType,'wide');
assert.equal(latest('subject-type-saved').requestId,`m${serial}`);
assert.equal(latest('subject-type-saved').sourceId,source.id);

launch();await send({type:'ping'});await send({type:'check-selection'});
assert.equal(latest('slots-list').subjectType,'wide','type selection persists across restart');
await send({type:'set-subject-type',sourceId:source.id,subjectType:'full'});
assert.equal(latest('slots-list').subjectType,'wide');assert.match(latest('subject-type-error').reason,/已学习/);
await send({type:'generate',sourceId:source.id,subjectType:'wide',selectedIds:latest('slots-list').slots.map(s=>s.id),allowInputIssues:true});assert.equal(runs,2);
assert.equal(snapshot(source),before);
console.log('PASS: removed binding UI/protocol; old binding records ignored; manual type selection and restart persistence; wide flow unchanged.');
