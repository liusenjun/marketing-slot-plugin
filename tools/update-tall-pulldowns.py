"""Apply the three reviewed 2026-11-22 cards without re-extracting other slots."""
import json
from pathlib import Path

# Reuse the fixed-module converter; stop before its legacy output loop.
ns = {}
exec(Path('tools/extract-tall-fixed.py').read_text().split('# Read the legacy')[0], ns)
Parser, find, name, px, coord, convert = [ns[k] for k in
    ['Parser', 'find', 'name', 'px', 'coord', 'convert']]
reference = json.loads(Path('rules/tall-pulldown-reference.json').read_text())
assert reference['documentId'] == '193185714992773'
layout = json.loads(Path('rules/tall-layout-spec.json').read_text())
fixed = json.loads(Path('rules/tall-fixed-modules.json').read_text())
observations = json.loads(Path('rules/tall-template-observations.json').read_text())
record, roles, translation_candidate = [ns['ns'][k] for k in ['record', 'roles', 'translation_candidate']]
mapping = {'233:05922': 'home-pulldown-347x416',
           '233:05962': 'home-pulldown-521x626-4',
           '233:05942': 'delivery-pulldown-346x416'}
assert {s['nodeInfo']['nodeId'] for s in reference['selections']} == set(mapping)
for selection in reference['selections']:
    info = selection['nodeInfo']
    assert info['parentId'] == reference['rootId']
    slot = mapping[info['nodeId']]
    parser = Parser(); parser.feed(selection['code'])
    frame = parser.root['children'][0]
    width, height = px(frame, 'width'), px(frame, 'height')
    assert (width, height) == (layout[slot]['width'], layout[slot]['height'])
    ns['raw'] = selection
    spec = layout[slot]
    spec.update(nodeId=info['nodeId'], cornerRadius=0)
    fixed[slot] = []
    for role in ['hero', 'title', 'subtitle', 'cta']:
        matches = [n for n in frame['children'] if name(n) == '@' + role]
        assert len(matches) == 1, (slot, role)
        n = matches[0]
        spec[role] = dict(x=round(coord(n, 'left', width), 5),
                          y=round(coord(n, 'top', height), 5),
                          w=px(n, 'width'), h=px(n, 'height'))
        if role == 'hero':
            spec['scale'] = spec[role]['h'] / 1319.67
        else:
            asset = convert(n, width, height)
            asset['transform'] = [[1, 0, 0], [0, 1, 0]]
            fixed[slot].append({'targetName': '@' + role, 'asset': asset})
    hero = find(frame, lambda n: name(n) == '@hero')
    row = next(r for r in observations['slots'] if r['slotId'] == slot)
    kh, kw = spec['scale'], spec['hero']['w'] / 1113.27
    row.update(frameId=info['nodeId'], name=info['nodeName'], hero=record(hero),
               contentNodeId=hero['attrs']['data-node-id'], roles=roles(frame),
               candidateScale={'widthRatio': kw, 'heightRatio': kh,
                               'axisDisagreementPercent': (kw / kh - 1) * 100,
                               'policy': 'retain uniform scaling; do not fit new subjects to this box'},
               candidateTransform=translation_candidate(frame, hero, kh))
observations['reviewedOverrides'] = {'source': 'rules/tall-pulldown-reference.json',
                                    'date': '2026-11-22', 'slotIds': list(mapping.values())}
for path, data in [('rules/tall-layout-spec.json', layout),
                   ('rules/tall-fixed-modules.json', fixed),
                   ('rules/tall-template-observations.json', observations)]:
    Path(path).write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n')
print('Updated three tall pulldown layouts and nine editable modules.')
