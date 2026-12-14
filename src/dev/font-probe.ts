// Development-only native font diagnostics. Never imported by production.
import fixed from "../../assets/packaged/fixed-bundle.json";
declare const mg: any;
declare const __PROBE_ENDPOINT__: string;
const title = (fixed.layouts["hitch-home-350x415"] as any).children[0].children[1].children[0].children[0];
const bytes64 = (bytes: Uint8Array) => {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"; let out = "";
  for (let i=0;i<bytes.length;i+=3) { const a=bytes[i],b=bytes[i+1],c=bytes[i+2]; out+=chars[a>>2]+chars[((a&3)<<4)|((b||0)>>4)]+(i+1<bytes.length?chars[((b&15)<<2)|((c||0)>>6)]:"=")+(i+2<bytes.length?chars[c&63]:"="); }
  return out;
};
const copy = (value: any) => value === undefined ? null : JSON.parse(JSON.stringify(value));
function info(node: any) { return { id:node.id,name:node.name,width:node.width,height:node.height,
  missing:node.hasMissingFont,auto:node.textAutoResize,styles:copy(node.textStyles),render:copy(node.absoluteRenderBounds) }; }
let started=false;
mg.ui.onmessage=async(raw:any)=>{
  const msg=raw?.pluginMessage||raw;if(msg.type!=="font-probe-ready"||started)return;started=true;
  const page=mg.document.currentPage,selection=[...(page.selection||[])]; const temporary:any[]=[];
  const report:any={version:"font-probe-r28",documentId:mg.documentId,selected:selection.map((n:any)=>({id:n.id,name:n.name})),probes:[]};
  try {
    const texts:any[]=[];const walk=(node:any)=>{if(node.type==="TEXT")texts.push(node);for(const c of node.children||[])walk(c);};selection.forEach(walk);
    const actual=texts.find(n=>n.characters===title.props.characters);
    report.actual=actual?info(actual):null;report.expected=title;
    const family=title.textStyles[0].textStyle.fontName.family;
    report.available=(await mg.listAvailableFontsAsync()).filter((f:any)=>[f.fontName?.family,f.localizedFontName?.family].some((name:any)=>name?.includes("FangYuan")||name?.includes("方圆")));
    report.family=mg.variables?.getFontFamilies?.().filter((f:any)=>f.family===family);
    report.weights=mg.variables?.getFontWeights?.(family);
    report.fontLoad=await mg.loadFontAsync(title.textStyles[0].textStyle.fontName);
    page.selection=[];
    for(const mode of ["size-first-fixed","font-first-fixed","size-first-auto","font-first-auto","clone-auto"]){
      if(mode==="clone-auto"&&!actual)continue;
      const frame=mg.createFrame([]);temporary.push(frame);page.appendChild(frame);frame.width=500;frame.height=150;frame.x=120000;frame.y=120000;frame.fills=[{type:"SOLID",color:{r:1,g:1,b:1,a:1}}];frame.clipsContent=false;
      const n=mode==="clone-auto"?actual.clone():mg.createText();frame.appendChild(n);n.relativeTransform=[[1,0,10],[0,1,10]];
      if(mode!=="clone-auto"){
        n.textAutoResize="NONE";n.width=title.width;n.height=title.height;n.characters=title.props.characters;
        for(const s of title.textStyles){const {start,end,textStyle:style}=s;
          if(mode.startsWith("size")){n.setRangeFontSize(start,end,style.fontSize);n.setRangeFontName(start,end,style.fontName);}
          else{n.setRangeFontName(start,end,style.fontName);n.setRangeFontSize(start,end,style.fontSize);}
          n.setRangeLetterSpacing(start,end,style.letterSpacing);n.setRangeLineHeight(start,end,style.lineHeight);n.setRangeFills(start,end,s.fills);
        }
        n.textAlignHorizontal=title.props.textAlignHorizontal;n.textAlignVertical="TOP";
      }
      n.textAutoResize=mode.endsWith("auto")?"WIDTH_AND_HEIGHT":"NONE";
      report.probes.push({mode,...info(n),png:bytes64(await frame.exportAsync({format:"PNG",constraint:{type:"SCALE",value:1}}))});
      frame.remove();
    }
  }catch(error){report.error=String(error);}
  finally{for(const n of temporary)if(!n.removed)n.remove();page.selection=selection.filter((n:any)=>!n.removed);}
  mg.ui.postMessage({type:"font-probe-report",report});
};
mg.showUI(`<html><body style="font:14px system-ui;padding:16px;line-height:1.7"><b>字体开发诊断 · font-probe-r28</b><p id="status">正在检查选中主卡的原生字体与排版。仅创建并清理临时测试节点，不修改原稿。</p><textarea id="backup" style="display:none;width:100%;height:160px" readonly></textarea><script>
let received=false;window.addEventListener('message',async e=>{const m=e.data?.pluginMessage||e.data;if(m.type!=='font-probe-report'||received)return;received=true;try{const r=await fetch(${JSON.stringify(__PROBE_ENDPOINT__)},{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(m.report)});if(!r.ok)throw Error(r.status);document.getElementById('status').textContent='字体诊断完成，请回复“诊断完成”。'+(m.report.error||'');}catch(error){document.getElementById('status').textContent='诊断保存失败：'+error;const t=document.getElementById('backup');t.style.display='block';t.value=JSON.stringify(m.report);}});parent.postMessage({pluginMessage:{type:'font-probe-ready'}},'*');parent.postMessage({type:'font-probe-ready'},'*');</script></body></html>`,{width:430,height:240});
