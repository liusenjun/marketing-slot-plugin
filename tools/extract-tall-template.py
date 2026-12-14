"""Extract inspectable template evidence. Does not infer native transforms from CSS rotation."""
import json,re,sys,hashlib
from pathlib import Path
from html.parser import HTMLParser
class Parser(HTMLParser):
 def __init__(self):super().__init__(convert_charrefs=True);self.root={'children':[]};self.stack=[self.root]
 def handle_starttag(self,tag,attrs):
  n={'tag':tag,'attrs':dict(attrs),'children':[]};self.stack[-1]['children'].append(n)
  if tag not in ['img','br','hr','input','meta','link']:self.stack.append(n)
 def handle_startendtag(self,tag,attrs):self.handle_starttag(tag,attrs);self.handle_endtag(tag) if tag!='img' else None
 def handle_endtag(self,tag):
  for i in range(len(self.stack)-1,0,-1):
   if self.stack[i]['tag']==tag:self.stack=self.stack[:i];break
 def handle_data(self,data):self.stack[-1]['text']=self.stack[-1].get('text','')+data

def name(n):return n['attrs'].get('data-name','')
def nid(n):return n['attrs'].get('data-node-id')
def css(n):return dict(x.strip().split(':',1) for x in n['attrs'].get('style','').split(';') if ':' in x)
def px(n,k):
 v=css(n).get(k,'').strip();return float(v[:-2]) if re.fullmatch(r'-?[\d.]+px',v) else None

def record(n):
 return {'nodeId':nid(n),'name':name(n),'width':px(n,'width'),'height':px(n,'height'),'left':px(n,'left'),'top':px(n,'top'),'style':n['attrs'].get('style',''),'children':[record(c) for c in n['children'] if nid(c)],**({'text':n['text'].strip()} if n.get('text','').strip() else {})}
def find(n,p):
 if p(n):return n
 for c in n['children']:
  f=find(c,p)
  if f:return f

def path_to(n,target):
 if n is target:return [n]
 for child in n['children']:
  p=path_to(child,target)
  if p:return [n]+p

def axis_position(n,key,parent_size):
 value=css(n).get(key,'').strip()
 if re.fullmatch(r'-?[\d.]+px',value):return float(value[:-2])
 if re.fullmatch(r'-?[\d.]+%',value) and parent_size is not None:return float(value[:-1])*parent_size/100
 # Exported centered constraints preserve both the reference parent dimension
 # and coordinate. Evaluate them only when that parent dimension is known.
 m=re.fullmatch(r'calc\(100% - ([\d.]+)px \+ (-?[\d.]+)px\)',value)
 if m and parent_size is not None:return parent_size-float(m[1])+float(m[2])
 return None

def translation_candidate(frame,content,k):
 chain=path_to(frame,content)
 x=y=0.0
 for parent,n in zip(chain,chain[1:]):
  if css(n).get('transform','').strip():return {'status':'native-transform-required'}
  dx=axis_position(n,'left',px(parent,'width'));dy=axis_position(n,'top',px(parent,'height'))
  if dx is None or dy is None:return {'status':'unresolved-coordinate'}
  x+=dx;y+=dy
 return {'status':'height-normalized-candidate','targetReference':{'x':x,'y':y},'scale':k,
  'translation':{'x':x-105*k,'y':y-737*k},'formula':'outputPoint = sourcePoint * scale + translation'}

def roles(n,path=None):
 out=[];path=path or []
 for c in n['children']:
  if name(c).startswith('@') and name(c) not in ['@content','@copy-block']:
   out.append({'role':name(c),'ancestors':[{k:r.get(k) for k in ['nodeId','name','left','top','style']} for r in path],'node':record(c)})
  else:out+=roles(c,path+[record(c)])
 return out
mapping={
'228:07444':'top-banner-1125x840','228:07483':'trip-super-1065x225','228:07512':'qingju-cross-710x140','228:07554':'hitch-xp-710x150','228:07570':'hitch-home-350x415','228:07590':'ride-main-a1-1065x162','228:07643':'hitch-banner-690x180','228:07682':'address-710x110','228:07701':'h5-header-left-right-750x587','228:07852':'splash-1242x2208','228:07949':'splash-640x960','228:08046':'wechat-share-left-right-420x336','228:08108':'popup-three-coupons-884x1178','228:08262':'ride-post-trip-popup-884x1178','228:08416':'home-pulldown-347x416','228:08443':'home-pulldown-521x626-4','228:08470':'delivery-pulldown-346x416','228:08497':'home-super-710x180','228:08535':'delivery-bottom-710x160','228:08574':'qingju-cross-710x170','228:09024':'trip-xp-710x150','228:08991':'pulldown-small-347x200'}
raw=Path(sys.argv[1]);data=json.loads(raw.read_text());assert str(data['nodeInfo']['documentId'])=='193185714992773' and data['nodeInfo']['targetNodeId']=='228:07443'
p=Parser();p.feed(data['code']);root=p.root['children'][0];source=find(root,lambda n:nid(n)=='228:07753');subject=find(root,lambda n:nid(n)=='228:07763');assert source and subject
sw,sh=px(subject,'width'),px(subject,'height');rows=[]
for frame in root['children']:
 if nid(frame)=='228:07753':continue
 assert nid(frame) in mapping, 'Unmapped frame '+str(nid(frame))
 hero=find(frame,lambda n:name(n)=='@hero');content=hero
 if hero and len(hero['children'])==1 and nid(hero) in ['228:07860','228:07957']:content=hero['children'][0]
 mode='whole-subject'
 if nid(frame) in ['228:07554','228:07682','228:08991']:mode='simplified-subject'
 if nid(frame) in ['228:08262','228:07483']:mode='alternate-vehicle'
 if not hero:mode='no-hero'
 h=px(content,'height') if content else None;w=px(content,'width') if content else None
 rows.append({'slotId':mapping[nid(frame)],'frameId':nid(frame),'name':name(frame),'size':{'width':px(frame,'width'),'height':px(frame,'height')},'heroMode':mode,'hero':record(hero) if hero else None,'contentNodeId':nid(content) if content else None,'candidateScale':({'widthRatio':w/sw,'heightRatio':h/sh,'axisDisagreementPercent':(w/sw/(h/sh)-1)*100,'policy':'observation-only; retain uniform scaling; do not fit new subjects to this box'} if mode=='whole-subject' and w and h else None),'roles':roles(frame)})
assert len(rows)==22 and len({r['slotId'] for r in rows})==22
for row in rows:
 if not row['candidateScale']:continue
 frame=find(root,lambda n:nid(n)==row['frameId'])
 content=find(frame,lambda n:nid(n)==row['contentNodeId'])
 row['candidateTransform']=translation_candidate(frame,content,row['candidateScale']['heightRatio'])
out={'status':'extracted-not-runtime-rules','documentId':str(data['nodeInfo']['documentId']),'pageId':data['nodeInfo']['documentPageId'],'rootId':nid(root),'htmlSha256':hashlib.sha256(data['code'].encode()).hexdigest(),'sourceFrame':record(source),'sourceSubject':record(subject),'subjectPolicy':{'full':'Use the source @hero intact.','simplified':'User supplies separate simplified artwork.','fourWheel':'User supplies separate four-wheel artwork; never split raster images automatically.','missingArtwork':'Pending input UI contract; do not substitute silently.'},'dimensionPolicy':{'h5Height':'template-specific','topBannerHeight':840,'largePulldownHeight':624},'limitations':['CSS rotate(180deg) does not reliably encode native horizontal mirroring; do not treat it as an upside-down rotation.','Positions are parent-local; retain ancestor transforms.','Popup A is delivery; popup B is ride, confirmed by user.','User requires separately specified simplified artwork; never silently remove vehicles or fabricate a variant.'], 'slots':rows}
Path('rules/tall-template-observations.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
for r in rows:
 c=r['candidateScale'];print(r['slotId'],r['size'],r['heroMode'],('kH %.8f kW %.8f deviation %.3f%%'%(c['heightRatio'],c['widthRatio'],c['axisDisagreementPercent'])) if c else '')
