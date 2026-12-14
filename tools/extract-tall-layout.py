import json,re
from pathlib import Path
import sys
source=sys.argv[1] if len(sys.argv)>1 else 'tmp/tall-normalization/learning-source.json'
raw=json.load(open(source))
def flat(n):
 yield n
 for c in n.get('children',[]):yield from flat(c)
def path(n,id):
 if n['nodeId']==id:return [n]
 for c in n.get('children',[]):
  p=path(c,id)
  if p:return [n]+p
def coord(s,key,parent):
 m=re.search(r'(?:^|; )'+key+r': (-?[\d.]+)(px|%)',s)
 if m:return float(m[1])*(parent/100 if m[2]=='%' else 1)
 m=re.search(key+r': calc\(100% - ([\d.]+)px \+ (-?[\d.]+)px\)',s)
 return parent-float(m[1])+float(m[2]) if m else 0
# Obtain full record per frame from the exact HTML parser, without invoking extraction again.
import runpy,sys
sys.argv=['extract',source]
ns=runpy.run_path('tools/extract-tall-template.py')
r=json.load(open('rules/tall-template-observations.json'))
record=ns['record'];frames={ns['nid'](f):record(f) for f in ns['root']['children']}
def box(frame,n):
 ch=path(frame,n['nodeId']);x=y=0
 for a,b in zip(ch,ch[1:]):
  x+=coord(b['style'],'left',a.get('width') or 0);y+=coord(b['style'],'top',a.get('height') or 0)
 return dict(x=round(x,5),y=round(y,5),w=n.get('width'),h=n.get('height'))
spec={}
for row in r['slots']:
 id=row['slotId'];f=frames[row['frameId']];nsall=list(flat(f));find=lambda name:next((n for n in nsall if n['name']==name),None)
 d={'nodeId':row['frameId'],'width':row['size']['width'],'height':row['size']['height'],'mode':row['heroMode']}
 h=next((n for n in nsall if n['nodeId']==row['contentNodeId']),None)
 if h:
  hb=box(f,h);mirror='rotate(180deg)' in h['style']
  if mirror:hb['x']=round(hb['x']-hb['w'],5)
  d['hero']=hb;d['mirror']=mirror
  if row['candidateScale']:d['scale']=row['candidateScale']['heightRatio']
 for role in ['@title','@subtitle','@logo','@cta','@slot-bottom-ui','@visual-area','@slot-coupon-stack']:
  n=find(role)
  if n:
   b=box(f,n)
   if b['w'] is None or b['h'] is None:
    # SVG wrapper sizes are available in the exact MCP source, not guessed.
    htmlNode=ns['find'](ns['root'],lambda candidate:ns['nid'](candidate)==n['nodeId'])
    icon=ns['find'](htmlNode,lambda candidate: candidate['attrs'].get('src','').endswith('.svg')) if htmlNode else None
    if icon:
     svg=raw['svg'].get(icon['attrs']['src'].rsplit('/',1)[-1],'')
     for k,attr in [('w','width'),('h','height')]:
      mm=re.search(r'<svg[^>]*\b'+attr+r'="([\d.]+)"',svg)
      if mm:b[k]=float(mm[1])
   if b['w'] is not None and b['h'] is not None:d[role[1:]]=b
 spec[id]=d
for key in ['title','cta']:
 spec['ride-main-a1-1065x162'].pop(key,None)
spec['hitch-xp-710x150'].pop('title',None)
# Final user decision: reuse input two+four-wheel artwork; no per-slot materials.
for entry in spec.values():
 if entry['mode']=='simplified-subject':
  entry['referenceMode']=entry['mode'];entry['mode']='vehicles-only'
 elif entry['mode']=='alternate-vehicle':
  entry['referenceMode']=entry['mode'];entry['mode']='whole-subject';entry['scale']=entry['hero']['h']/1319.67
Path('rules/tall-layout-spec.json').write_text(json.dumps(spec,ensure_ascii=False,indent=2)+'\n')
