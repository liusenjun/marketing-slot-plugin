"""Install lossless native coupon snapshots. Never infer masks/fonts from HTML."""
import json,copy
from pathlib import Path
reference=json.loads(Path('rules/tall-coupon-native-reference.json').read_text())
layouts=copy.deepcopy(reference['layouts'])
spec=json.loads(Path('rules/tall-coupon-popups.json').read_text())
for slot in spec['slots']:
 root=layouts[slot['id']]
 root['name']=slot['name']
 for role in ['@title','@hero','bg']:
  n=next(n for n in root['children'] if n['name']==role)
  slot['roles'][role].update(x=n['transform'][0][2],y=n['transform'][1][2],w=n['width'],h=n['height'])
 slot['order']=[n['name'] for n in root['children']]
 # Text box geometry, native font styles and multiline sizing are captured.
 # Preserve their exact boxes on rebuild; do not infer width from characters.
spec['measurement']='Native MasterGo Plugin API: exact transforms, dimensions and appearance; 2026-11-22'
Path('rules/tall-coupon-popups.json').write_text(json.dumps(spec,ensure_ascii=False,indent=2)+'\n')
p=Path('assets/packaged/fixed-bundle.json');bundle=json.loads(p.read_text());bundle['layouts'].update(layouts);bundle['version']='fixed-assets-tall-coupon-native-r93';p.write_text(json.dumps(bundle,ensure_ascii=False,separators=(',',':'))+'\n')
print('Installed all three native fixed layouts, including masks, exact fonts and SVG render transforms.')
