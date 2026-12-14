"""Learn title scale/translation from matching artwork, never the outer frame.
Only two uniquely named, unrotated decorative vector marks shared by all 13
art-title variants are used. Their measured size/position pairs are retained.
"""
import json, statistics, re, sys
from pathlib import Path
ns = {}
exec(Path('tools/extract-tall-template.py').read_text().split('mapping=')[0], ns)
Parser, find, name, nid, px, css, path_to, axis_position = [ns[k] for k in
    ['Parser', 'find', 'name', 'nid', 'px', 'css', 'path_to', 'axis_position']]
path = sys.argv[1] if len(sys.argv) > 1 else 'tmp/tall-normalization/learning-source.json'
raw = json.loads(Path(path).read_text())
assert str(raw['nodeInfo']['documentId']) == '193185714992773'
p = Parser(); p.feed(raw['code']); root = p.root['children'][0]
source = find(root, lambda n: nid(n) == '228:07753')
source_title = find(source, lambda n: nid(n) == '228:07824')
content = find(source_title, lambda n: nid(n) == '228:07825')
def position(frame, node):
    x = y = 0
    chain = path_to(frame, node)
    for parent, child in zip(chain, chain[1:]):
        assert not css(child).get('transform', '').strip(), nid(child)
        dx = axis_position(child, 'left', px(parent, 'width'))
        dy = axis_position(child, 'top', px(parent, 'height'))
        assert dx is not None and dy is not None, nid(child)
        x += dx; y += dy
    return dict(x=x, y=y)
def landmark(frame, title, label):
    def all_nodes(n):
        yield n
        for c in n['children']: yield from all_nodes(c)
    matches = [n for n in all_nodes(title) if name(n) == label]
    assert len(matches) == 1
    n = matches[0]
    img = find(n, lambda c: c['attrs'].get('src', '').endswith('.svg'))
    svg = raw['svg'][img['attrs']['src'].split('/')[-1]]
    return {'nodeId': nid(n), 'name': label, **position(frame, n),
            'w': float(re.search(r'<svg[^>]*\bwidth="([\d.]+)', svg)[1]),
            'h': float(re.search(r'<svg[^>]*\bheight="([\d.]+)', svg)[1])}
labels = ['路径 834', '路径 836']
marks = [landmark(source, source_title, label) for label in labels]
anchor = position(source, content)
ids = ['top-banner-1125x840','h5-header-left-right-750x587',
       'splash-1242x2208','splash-640x960','wechat-share-left-right-420x336',
       'popup-three-coupons-884x1178','ride-post-trip-popup-884x1178',
       'home-super-710x180','delivery-bottom-710x160','qingju-cross-710x170',
       'trip-xp-710x150','hitch-banner-690x180','qingju-cross-710x140']
observations = json.loads(Path('rules/tall-template-observations.json').read_text())
out = {'source': {'frameId': nid(source), 'titleId': nid(source_title),
                  'anchor': anchor, 'contentSize': {'w': px(content,'width'), 'h': px(content,'height')}},
       'method': 'Median corresponding vector-height ratio; mean corresponding-point translation. One uniform scale; no per-theme fit. CSS-rounded evidence; local title rearrangements are not reproduced.',
       'slots': {}}
for slot in observations['slots']:
    key = slot['slotId']
    if key not in ids: continue
    frame = find(root, lambda n: nid(n) == slot['frameId'])
    title = find(frame, lambda n: name(n) == '@title')
    target = [landmark(frame, title, label) for label in labels]
    k = statistics.median(b['h']/a['h'] for a,b in zip(marks,target))
    delta = {axis: statistics.mean(b[axis]-k*a[axis] for a,b in zip(marks,target)) for axis in ['x','y']}
    out['slots'][key] = {'scale': k, 'targetAnchor': {axis: k*anchor[axis]+delta[axis] for axis in ['x','y']},
        'evidence': [{'source': a,'target': b} for a,b in zip(marks,target)],
        'maxAnchorResidual': max(abs(k*a[axis]+delta[axis]-b[axis]) for a,b in zip(marks,target) for axis in ['x','y'])}
assert len(out['slots']) == 13
Path('rules/tall-title-transforms.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
for key,s in out['slots'].items(): print(key,round(s['scale'],6),s['targetAnchor'],'residual',round(s['maxAnchorResidual'],3))
