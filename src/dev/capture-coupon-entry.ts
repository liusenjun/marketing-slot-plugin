import { captureFixedAssets } from './capture-fixed-assets';
declare const mg: any;
declare const __CAPTURE_ENDPOINT__: string;
const targets = [['delivery-coupon-popup-1','233:09810'],['delivery-coupon-popup-2','233:09467'],['delivery-coupon-popup-3','233:09961']] as const;
function b64(bytes: Uint8Array) {
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';let out='';
 for(let i=0;i<bytes.length;i+=3){const a=bytes[i],b=bytes[i+1]||0,c=bytes[i+2]||0;out+=alphabet[a>>2]+alphabet[((a&3)<<4)|(b>>4)]+(i+1<bytes.length?alphabet[((b&15)<<2)|(c>>6)]:'=')+(i+2<bytes.length?alphabet[c&63]:'=');}return out;
}
let started=false;
mg.ui.onmessage=async(raw:any)=>{
 const message=raw?.pluginMessage||raw;if(message.type!=='capture-ready'||started)return;started=true;
 try{
  const bundle=await captureFixedAssets(message=>mg.ui.postMessage({type:'progress',message}),{layouts:targets,exclusions:()=>['@title','@hero']});
  const previews:Record<string,string>={};
  for(const [,id] of targets){
   const root=mg.getNodeById(id);
   for(const n of [root,...root.children.filter((n:any)=>!['@title','@hero','bg'].includes(n.name))]){
    mg.ui.postMessage({type:'progress',message:'正在导出对照图：'+n.name});
    previews[n.id]=b64(await n.exportAsync({format:'PNG',constraint:{type:'SCALE',value:1}}));
   }
  }
  mg.ui.postMessage({type:'report',data:{bundle,previews}});
 }catch(e){mg.ui.postMessage({type:'report',data:{error:String(e)}});}
};
mg.showUI(`<html><body style="font:14px system-ui;padding:20px;line-height:1.8"><b>三个弹窗 · 原生固定资源采集</b><p id="status">正在读取原稿的路径、蒙版、文字和截图，不修改画布。</p><script>
addEventListener('message',async e=>{const m=e.data?.pluginMessage||e.data;if(m.type==='progress')document.getElementById('status').textContent=m.message;if(m.type==='report'){try{const r=await fetch(${JSON.stringify(__CAPTURE_ENDPOINT__)},{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(m.data)});const j=await r.json();if(!j.ok)throw Error(j.error);document.getElementById('status').textContent='原生采集完成，数据已保存。请保持当前文档打开，Codex 将继续修复。';}catch(e){document.getElementById('status').textContent='采集异常：'+e.message;}}});
parent.postMessage({pluginMessage:{type:'capture-ready'}},'*');parent.postMessage({type:'capture-ready'},'*');
</script></body></html>`,{width:460,height:230});
