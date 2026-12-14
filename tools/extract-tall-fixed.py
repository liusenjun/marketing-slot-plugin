"""Extract fixed editable copy/CTA modules from the reviewed MCP snapshot only.
No campaign image, Hero, source title art or logo is embedded.
"""
import json, re, math, sys
from pathlib import Path
ns={};exec(Path('tools/extract-tall-template.py').read_text().split('mapping=')[0],ns)
Parser,css,px,nid,find,name=[ns[k] for k in ['Parser','css','px','nid','find','name']]
rawcss=css
def css(n):return {k:v.strip() for k,v in rawcss(n).items()}

def num(s,default=0):
 m=re.match(r'-?[\d.]+',s or '');return float(m[0]) if m else default

def coord(n,k,parent):
 s=css(n).get(k,'')
 if s.endswith('px'):return num(s)
 if s.endswith('%'):return num(s)*parent/100
 m=re.fullmatch(r'calc\(100% - ([\d.]+)px \+ (-?[\d.]+)px\)',s)
 return parent-float(m[1])+float(m[2]) if m else 0

def color(s):
 if s.startswith('#'):
  h=s[1:];return dict(zip(['r','g','b','a'],[int(h[i:i+2],16)/255 for i in [0,2,4]]+[1]))
 m=re.fullmatch(r'rgba?\(([^)]+)\)',s);v=list(map(float,m[1].split(','))) if m else [0,0,0,1]
 return dict(zip(['r','g','b','a'],[a/255 for a in v[:3]]+[v[3] if len(v)>3 else 1]))

def style(s):
 family=s.get('font-family','PingFang SC');weight=num(s.get('font-weight'),400)
 variant={'Uni Sans':'Heavy Caps','MFYuanHei':'常规体','MF YuanHei':'Regular','Alimama FangYuanTi VF':'Bold-Square','Alimama ShuHeiTi':'Bold','HYQiHei':'70S' if num(s.get('font-size'))>=32 else '55S'}.get(family,'Medium' if weight==500 else 'Bold' if weight>=700 else 'Regular')
 size=num(s.get('font-size'),24)
 return {'fontName':{'family':family,'style':variant},'fontSize':size,'lineHeight':{'unit':'PIXELS','value':num(s.get('line-height'),size)},'letterSpacing':{'unit':'PIXELS','value':num(s.get('letter-spacing'))},'fontWeight':weight}

def segments(n,inherited=None):
 s={**(inherited or {}),**css(n)}
 own=n.get('text','').strip()
 result=[(own,s)] if own else []
 for c in n['children']:result+=segments(c,s)
 return result

def convert(n,pw,ph):
 s=css(n);w=px(n,'width');h=px(n,'height');x=coord(n,'left',pw);y=coord(n,'top',ph)
 t=[[1,0,x],[0,1,y]]
 asset={'type':'FRAME','name':name(n) or '固定图形','width':w or pw,'height':h or ph,'transform':t,'props':{'fills':[],'clipsContent':s.get('overflow')=='hidden'}}
 if n['tag'] in ['span','p'] or n.get('text','').strip():
  spans=segments(n);chars=''.join(a for a,_ in spans);offset=0;ranges=[]
  for txt,sc in spans:
   ranges.append({'start':offset,'end':offset+len(txt),'textStyle':style(sc),'fills':[{'type':'SOLID','color':color(sc.get('color','#000000'))}]});offset+=len(txt)
  asset.update(type='TEXT',textSizing='native-single-line',textStyles=ranges)
  asset['props'].update(characters=chars,textAlignHorizontal='LEFT')
  asset['width']=w or max(1,sum(len(txt)*style(sc)['fontSize'] for txt,sc in spans));asset['height']=h or max(style(sc)['lineHeight']['value'] for _,sc in spans)
  return asset
 # Exported fixed vector icons remain editable vector imports; never accept raster art.
 if len(n['children'])==1 and n['children'][0]['tag']=='img':
  src=n['children'][0]['attrs']['src'];assert src.endswith('.svg'),src
  svg=raw['svg'][src.rsplit('/',1)[-1]]
  asset.update(type='SVG',svg=svg,width=float(re.search(r'<svg[^>]*\bwidth="([\d.]+)"',svg)[1]),height=float(re.search(r'<svg[^>]*\bheight="([\d.]+)"',svg)[1]))
  asset["svgPlacement"]={"width":asset["width"],"height":asset["height"],"transform":[[1,0,0],[0,1,0]]}
  return asset
 bg=s.get('background','')
 if bg.startswith('#'):asset['props']['fills']=[{'type':'SOLID','color':color(bg)}]
 elif bg.startswith('linear-gradient'):
  stops=[{'position':float(pos)/100,'color':color(c)} for c,pos in re.findall(r'(#[0-9a-fA-F]{6}) ([\d.]+)%',bg)]
  assert len(stops)==2,bg
  asset['props']['fills']=[{'type':'GRADIENT_LINEAR','gradientStops':stops,'gradientHandlePositions':[{'x':0,'y':.5},{'x':1,'y':.5}],'transform':[[1,0,0],[0,1,0]]}]
 if 'border-radius' in s:asset['props']['cornerRadius']=num(s['border-radius'])
 if 'box-shadow' in s:
  m=re.match(r'([\d.]+)px ([\d.]+)px ([\d.]+)px ([\d.]+)px (.*)',s['box-shadow'])
  assert m,s['box-shadow']
  asset['props']['effects']=[{'type':'DROP_SHADOW','offset':{'x':float(m[1]),'y':float(m[2])},'radius':float(m[3]),'spread':float(m[4]),'color':color(m[5]),'isVisible':True,'blendMode':'NORMAL'}]
 asset['children']=[convert(c,asset['width'],asset['height']) for c in n['children']]
 return asset
# Read the legacy full-template snapshot only when performing a full extraction.
raw=json.loads(Path(sys.argv[1] if len(sys.argv)>1 else 'tmp/tall-normalization/learning-source.json').read_text())
assert str(raw['nodeInfo']['documentId'])=='193185714992773' and raw['nodeInfo']['targetNodeId']=='228:07443'
p=Parser();p.feed(raw['code']);root=p.root["children"][0]
mapping={
 'home-pulldown-347x416':{'@title':'228:08417','@subtitle':'228:08426','@cta':'228:08434'},
 'home-pulldown-521x626-4':{'@title':'228:08444','@subtitle':'228:08453','@cta':'228:08461'},
 'delivery-pulldown-346x416':{'@title':'228:08471','@subtitle':'228:08480','@cta':'228:08488'},
 'hitch-xp-710x150':{'七夕送心意就是快 发单5折起':'228:07560'},
 'hitch-home-350x415':{'@copy':'228:07572'},
 'address-710x110':{'@title':'228:07689'},
 'trip-super-1065x225':{'@title':'228:07498'},
}
# Resolve card IDs by role within each measured frame, avoiding child-number assumptions.
for slot,fid in [('home-pulldown-521x626-4','228:08443'),('delivery-pulldown-346x416','228:08470')]:
 frame=find(root,lambda n:nid(n)==fid)
 mapping[slot]={r:nid(find(frame,lambda n:name(n)==r)) for r in ['@title','@subtitle','@cta']}
out={}
for slot,roles in mapping.items():
 out[slot]=[]
 for target,id in roles.items():
  n=find(root,lambda n:nid(n)==id);assert n,id
  a=convert(n,px(n,'width') or (417 if slot=='hitch-xp-710x150' else 373),px(n,'height') or 64)
  a['transform']=[[1,0,0],[0,1,0]]
  # Preserve old matcher names for fixed-region replacement; internal text uses new semantics.
  a['name']=target
  out[slot].append({'targetName':target,'asset':a})
Path('rules/tall-fixed-modules.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
print('Extracted',sum(map(len,out.values())),'editable fixed regions; no raster artwork.')
