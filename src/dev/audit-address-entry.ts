import { generateAll } from "../core/generator";
import { bannerRules, topBannerRule } from "../rules/banners";
import { selectedThemeBatch, recolorThemeSurfaces, surfaceContext } from "../core/theme-surface";
declare const mg: any;
declare const __AUDIT_ENDPOINT__: string;
let started = false;
function snapshot(n: any): any {
  return { id: n.id, name: n.name, parent: n.parent?.id, width: n.width, height: n.height,
    transform: n.relativeTransform, fills: n.fills, characters: n.characters,
    children: (n.children || []).map(snapshot) };
}
mg.ui.onmessage = async (raw: any) => {
 const msg=raw?.pluginMessage||raw;if(msg?.type!=="start-audit"||started)return;started=true;
 const page=mg.document.currentPage, selection=[...page.selection];
 try {
  const original=mg.getNodeById("126:5263");if(!original)throw Error("参考开屏不存在");
  const before=JSON.stringify(snapshot(original));
  const bottom=Math.max(0,...page.children.map((n:any)=>{const b=n.absoluteBoundingBox;return b?b.y+b.height:n.y+n.height;}));
  const source=mg.getNodeById("141:80484");if(!source)throw Error("验收副本不存在");
  const ids=["address-710x110"];
  const result=await generateAll(source,ids,(_done,_total,r)=>mg.ui.postMessage({type:"progress",message:r.name+"："+r.status}),{
    allowInputIssues:true,resolveThemeColor:async()=>({id:"pink",mode:"manual",confidence:1,note:"原生验收使用浅粉"})});
  const old=mg.getNodeById("141:81422"), next=mg.getNodeById(result.results[0]?.nodeId);
  if(old && next && result.results[0].status === "success"){next.relativeTransform=old.relativeTransform;next.setPluginData("marketing-generation-batch",old.getPluginData("marketing-generation-batch"));old.remove();}
  const targets=result.themeColorTargets;
  const batch=targets.length?selectedThemeBatch(page,[targets[0]]):{nodes:[],scope:"selection" as const};
  const childBefore=JSON.stringify(targets.map((n:any)=>n.children.map(snapshot)));
  const changed=targets.length?recolorThemeSurfaces(batch.nodes,"blue"):0;
  const blue=targets.length?surfaceContext("audit","batch",targets).currentHex:null;
  if(targets.length)recolorThemeSurfaces(batch.nodes,"pink");
  const report={build:"multi-slot-r30",originalId:original.id,sourceId:source.id,originalUnchanged:before===JSON.stringify(snapshot(original)),
    results:result.results,batchCount:batch.nodes.length,changed,blue,childrenUnchanged:childBefore===JSON.stringify(targets.map((n:any)=>n.children.map(snapshot))),
    diagnostics:result.ctx.diagnostics};
  mg.ui.postMessage({type:"report",report});
 }catch(error){mg.ui.postMessage({type:"report",report:{error:String(error)}});}
 finally{page.selection=selection;}
};
mg.showUI(`<html><body style="font:14px system-ui;padding:16px"><b>r30 原生生成验收</b><p id="status">正在以源稿副本生成九张新资源位…</p><script>
window.addEventListener('message',async e=>{const m=e.data?.pluginMessage||e.data;if(m.type==='progress')document.getElementById('status').textContent=m.message;if(m.type==='report'){try{const r=await fetch(${JSON.stringify(__AUDIT_ENDPOINT__)},{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(m.report)});if(!r.ok)throw Error('保存失败');document.getElementById('status').textContent=m.report.error||'验收数据已返回。生成结果位于画布底部的 r30地址栏修正验收源稿副本右侧。';}catch(error){document.getElementById('status').textContent=String(error);}}});
parent.postMessage({pluginMessage:{type:'start-audit'}},'*');parent.postMessage({type:'start-audit'},'*');
</script></body></html>`,{width:430,height:220});
