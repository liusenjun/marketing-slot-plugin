let nextId = 0;
export const solid = { type: 'SOLID', color: { r: 1, g: 1, b: 1, a: 1 } };
export const gradient = { type: 'GRADIENT_LINEAR', gradientStops: [
  { position: 0, color: { r: 1, g: 1, b: 1, a: 0 } },
  { position: .28, color: { r: 1, g: 1, b: 1, a: 1 } },
  { position: 1, color: { r: 1, g: 1, b: 1, a: 1 } },
] };
export function node(name, options = {}) {
  return { id: `test-${++nextId}`, name, type: 'FRAME', x: 0, y: 0,
    width: 100, height: 100, fills: [], children: [], ...options };
}
export const image = (name, options = {}) => node(name, {
  type: 'RECTANGLE', fills: [{ type: 'IMAGE', imageRef: name }], ...options,
});
export function validSource() {
  return node('测试源稿', { width: 1242, height: 2688, children: [
    node('@bg', { width: 1242, height: 2688, fills: [solid] }),
    node('@decor1', { width: 1242, height: 2305, children: [image('装饰', { x: 100, y: 400 })] }),
    node('@hero', { width: 1143, height: 795, x: 52, y: 1185, children: [image('主体')] }),
    node('@title', { width: 900, height: 400, y: 405, children: [node('标题', { type: 'TEXT', characters: '测试标题' })] }),
    node('@logo', { width: 500, height: 80, x: 192, y: 190, children: [image('品牌')] }),
    node('@slot-bottom-ui', { width: 1242, height: 695, y: 1610, children: [
      node('过渡', { type: 'RECTANGLE', width: 1242, height: 695, fills: [gradient] }),
      node('@slot-bottom-navigation', { width: 1060, height: 287, x: 91, y: 363, children: [image('服务卡内容')] }),
    ] }),
    node('@slot-bottom-safe-area', { type: 'RECTANGLE', width: 1242, height: 383, y: 2305, fills: [solid] }),
  ] });
}
export const role = (source, name) => source.children.find(n => n.name === name);
