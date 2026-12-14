import { captureFixedAssets } from "./capture-fixed-assets";
declare const mg: any;
declare const __CAPTURE_ENDPOINT__: string;
let started = false;
mg.ui.onmessage = async (raw: any) => {
  const msg = raw?.pluginMessage || raw;
  if (msg?.type !== "capture-ready" || started) return;
  started = true;
  try {
    const bundle = await captureFixedAssets(message => mg.ui.postMessage({ type: "progress", message }), { layouts: [["home-super-710x180","126:6015"],["delivery-bottom-710x160","126:6072"],["qingju-cross-710x170","126:6129"],["trip-xp-710x150","126:6186"],["address-710x110","126:6243"],["hitch-banner-690x180","126:6283"],["qingju-cross-710x140","126:6342"],["trip-super-1065x225","126:6568"]], exclusions: key => ["@hero", ...(["address-710x110","trip-super-1065x225"].includes(key) ? [] : ["@title"])] });
    mg.ui.postMessage({ type: "captured", bundle });
  } catch (error) {
    mg.ui.postMessage({ type: "failed", message: error instanceof Error ? error.message : String(error) });
  }
};
mg.showUI(`<html><body style="font:14px system-ui;padding:16px;line-height:1.6">
<b>固定资源开发采集 · banner-capture-r30</b><p id="status">正在读取原生固定模组，仅用于本次开发。不会修改设计稿。</p>
<textarea id="backup" style="display:none;width:100%;height:260px" readonly></textarea>
<script>
window.addEventListener('message',async e=>{
 const m=e.data?.pluginMessage||e.data;
 if(m.type==='progress'||m.type==='failed')document.getElementById('status').textContent=m.message;
 if(m.type==='captured'){
  const data=JSON.stringify(m.bundle);
  try{
   const r=await fetch(${JSON.stringify(__CAPTURE_ENDPOINT__)},{method:'POST',headers:{'Content-Type':'application/json'},body:data});
   const j=await r.json();if(!r.ok)throw Error(j.error||r.statusText);
   document.getElementById('status').textContent='采集完成，固定资源已保存到项目。开发工具已收到采集结果。';
  }catch(err){
   document.getElementById('status').textContent='资源已读出，本地保存失败：'+err.message+'。请将下方数据保存为 fixed-bundle.json。';
   const t=document.getElementById('backup');t.style.display='block';t.value=data;
  }
 }
});
parent.postMessage({pluginMessage:{type:'capture-ready'}},'*');
parent.postMessage({type:'capture-ready'},'*');
</script></body></html>`, { width: 430, height: 240 });
