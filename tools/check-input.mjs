import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { image, node, role, validSource, gradient } from './helpers/input-fixtures.mjs';
const compiled = await build({ entryPoints: ['src/core/input-check.ts'], bundle: true, write: false, format: 'esm', platform: 'node' });
const { inspectSource } = await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const codes = r => r.issues.map(i => i.code);
const check = (edit, expected, severity = 'error') => {
  const s = validSource(); edit(s);
  const r = inspectSource(s);
  assert.ok(r.issues.some(i => i.code === expected && i.severity === severity), JSON.stringify(r));
  return r;
};
assert.equal(inspectSource(validSource()).canGenerate, true);
check(s => s.type = 'GROUP', 'source-type');
const wrongSize = check(s => s.height = 2208, 'source-size');
assert.equal(wrongSize.issues.length, 1, 'bad size suppresses derived layout noise');
check(s => s.children = s.children.filter(n => n.name !== '@hero'), 'missing-role');
check(s => s.children.push(node('@tittle')), 'duplicate-role');
check(s => s.children.push(node('@promo')), 'duplicate-role');
check(s => role(s, '@hero').isVisible = false, 'empty-role');
check(s => role(s, '@hero').children = [], 'empty-role');
check(s => role(s, '@bg').width = 0, 'role-size');
check(s => role(s, '@slot-bottom-safe-area').y = 2300, 'safe-geometry');
check(s => role(s, '@slot-bottom-safe-area').relativeTransform = [[2, 0, 0], [0, 1, 2305]], 'safe-geometry');
check(s => s.children.push(image('散落素材')), 'unowned-content');
check(s => s.children.push(node('@decro', { children: [image('遗漏内容')] })), 'unknown-role');
check(s => role(s, '@hero').children[0].width = NaN, 'invalid-geometry');
check(s => role(s, '@hero').children[0].relativeTransform = [[1, 0, Infinity], [0, 1, 0]], 'invalid-geometry');
check(s => role(s, '@slot-bottom-ui').children = [], 'empty-role');
const absentService = check(s => s.children = s.children.filter(n => n.name !== '@slot-bottom-ui'), 'missing-role');
assert.ok(!codes(absentService).includes('service-card'), 'no service cascade');
check(s => role(s, '@slot-bottom-ui').children = role(s, '@slot-bottom-ui').children.filter(n => !n.name.includes('navigation')), 'service-card');
check(s => role(s, '@slot-bottom-ui').children.push(node('底导')), 'service-card');
check(s => role(s, '@slot-bottom-ui').children.push(node('另一个渐变', { fills: [gradient] })), 'service-gradients');
check(s => role(s, '@slot-bottom-ui').children[1].isVisible = false, 'service-card-hidden');
const warning = check(s => role(s, '@slot-bottom-ui').children.shift(), 'service-no-gradient', 'warning');
assert.equal(warning.canGenerate, true, 'suggestions do not block');
check(s => role(s, '@decor1').children.push(node('@hero', { children: [image('第二主体')] })), 'nested-role', 'warning');
check(s => role(s, '@decor1').children.push(image('蒙版', { isMask: true })), 'decor-mask', 'warning');
check(s => role(s, '@decor1').children.push(image('画外装饰', { y: 2500 })), 'decor-outside', 'warning');
check(s => {
  const hero = role(s, '@hero'); s.children.splice(s.children.indexOf(hero), 1, node('包装', { x: 10, children: [hero] }));
}, 'wrapper-transform');
check(s => {
  const decor = role(s, '@decor1'); s.children.splice(s.children.indexOf(decor), 1, node('隐藏包装', { isVisible: false, children: [decor] }));
}, 'hidden-wrapper');
// Optional/multi/legacy structures remain valid. No pixel assumptions.
for (const edit of [
  s => s.children = s.children.filter(n => n.name !== '@decor1'),
  s => role(s, '@decor1').children = [],
  s => s.children.push(node('@decor1', { children: [image('前景')] })),
  s => role(s, '@hero').children.push(image('第二主体')),
  s => role(s, '@bg').children.push(image('背景一'), image('背景二')),
  s => role(s, '@title').name = '@tittle',
  s => role(s, '@slot-bottom-ui').name = '@promo',
  s => role(s, '@slot-bottom-safe-area').name = '@资源位固有-底部留白',
  s => role(s, '@decor1').children.push(image('合法局部越界', { x: -30, y: 10 })),
  s => s.children.push(image('隐藏参考', { isVisible: false })),
  s => role(s, '@decor1').children.push(node('贺卡组合', { children: [image('蒙版', { isMask: true }), image('内容')] })),
  s => role(s, '@decor1').children.push(node('线条', { type: 'LINE', width: 0, height: 100, strokes: [{ type: 'SOLID' }] })),
  s => { const hero = role(s, '@hero'); s.children.splice(s.children.indexOf(hero), 1, node('无变换包装', { children: [hero] })); },
]) {
  const source = validSource(); edit(source);
  const r = inspectSource(source);
  assert.equal(r.errors, 0, JSON.stringify(r));
}
const fullWidth = validSource();
role(fullWidth, '@decor1').children.push(node('矩形2393', { type: 'PEN', width: 1242, height: 1771.5, fills: [gradient] }));
assert.equal(inspectSource(fullWidth).errors, 0, 'a tall gradient vector is valid input');
// Frozen input catches accidental writes even deep in the tree.
const freeze = value => { if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); } return value; };
const source = validSource(), before = structuredClone(source);
freeze(source);
inspectSource(source); inspectSource(source);
assert.deepEqual(source, before);
console.log('PASS: input structure, aliases, duplicate roles, safe-area, service ambiguity, optional Decor, uniform-content inputs and read-only inspection.');
