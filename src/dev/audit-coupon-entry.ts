import {captureFixedAssets} from './capture-fixed-assets';
import {instantiateAsset} from '../core/packaged-assets';
import {protectSource} from '../core/source-protection';
declare const mg:any;declare const __AUDIT_ENDPOINT__:string;
function b64(bytes:Uint8Array){const a='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';let s='';for(let i=0;i<bytes.length;i+=3){const x=bytes[i],y=bytes[i+1]||0,z=bytes[i+2]||0;s+=a[x>>2]+a[(x&3)<<4|y>>4]+(i+1<bytes.length?a[(y&15)<<2|z>>6]:'=')+(i+2<bytes.length?a[z&63]:'=');}return s;}
let busy=false;
mg.ui.onmessage=async(raw:any)=>{const m=raw?.pluginMessage||raw;if(m.type!=='audit'||busy)return;busy=true;const previews:Record<string,string>={},outputs:any[]=[];let nativeBundle:any;const selection=[...mg.document.currentPage.selection];
 try{
  nativeBundle=await captureFixedAssets(message=>mg.ui.postMessage({type:'progress',message}),{layouts:m.job.items.map((item:any)=>[item.id,item.nodeId]),exclusions:()=>['@title','@hero']});
  for(const item of m.job.items){
   // Re-capture the original mask paint before the SVG exporter whitens it.
   item.asset=nativeBundle.layouts[item.id];const source=mg.getNodeById(item.nodeId),guard=protectSource(source);const before=JSON.stringify({t:source.relativeTransform,children:source.children.map((n:any)=>n.id)});
   let output:any;
   try{output=await instantiateAsset(item.asset,{diagnostics:[],sourceGuard:guard} as any);output.x=source.x+2500;output.y=source.y;
    const report:any={id:item.id,parts:[]};
    for(let i=0;i<source.children.length;i++){const from=source.children[i],to=output.children[i];if(['@title','@hero','bg'].includes(from.name)||from.isMask)continue;
     mg.ui.postMessage({type:'progress',message:'核对 '+item.id+' / '+from.name});
     const prefix=item.id+'-'+i;
     previews[prefix+'-reference']=b64(await from.exportAsync({format:'PNG',constraint:{type:'SCALE',value:1}}));
     previews[prefix+'-rebuilt']=b64(await to.exportAsync({format:'PNG',constraint:{type:'SCALE',value:1}}));
     report.parts.push({name:from.name,prefix,source:[from.width,from.height,from.relativeTransform],output:[to.width,to.height,to.relativeTransform]});
    }
    guard.restore();report.sourceUnchanged=before===JSON.stringify({t:source.relativeTransform,children:source.children.map((n:any)=>n.id)});outputs.push(report);
   }finally{output?.remove();guard.restore();}
  }
  mg.ui.postMessage({type:'report',data:{version:m.job.version,outputs,previews,nativeBundle}});
 }catch(e){mg.ui.postMessage({type:'report',data:{version:m.job.version,error:String(e),outputs,previews,nativeBundle}});}finally{mg.document.currentPage.selection=selection.filter(n=>!n.removed);busy=false;}
};
mg.showUI(`<html><body style="font:14px system-ui;padding:20px;line-height:1.8"><b>固定弹窗 · 原生重建验收</b><p id="status">正在等待本地验收任务…</p><script>
const url=${JSON.stringify(__AUDIT_ENDPOINT__)};let last='',busy=false;
setInterval(async()=>{if(busy)return;try{const j=await(await fetch(url)).json();if(j.version===last)return;last=j.version;busy=true;parent.postMessage({pluginMessage:{type:'audit',job:j}},'*');parent.postMessage({type:'audit',job:j},'*');}catch(e){document.getElementById('status').textContent=String(e);}},1500);
addEventListener('message',async e=>{const m=e.data?.pluginMessage||e.data;if(m.type==='progress')document.getElementById('status').textContent=m.message;if(m.type==='report'){try{await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(m.data)});document.getElementById('status').textContent=m.data.error||'本轮截图已返回 Codex。请保留窗口，继续进行自动对照。';}finally{busy=false;}}});</script></body></html>`,{width:460,height:230});
