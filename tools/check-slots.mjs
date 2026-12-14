import assert from "node:assert/strict";
import { build } from "esbuild";

async function load(entry) {
  const b = await build({ entryPoints: [entry], bundle: true, write: false, platform: "node", format: "esm" });
  return import(`data:text/javascript;base64,${Buffer.from(b.outputFiles[0].text).toString("base64")}`);
}
const { registeredRules } = await load("src/rules/index.ts");
const { parseSource } = await load("src/core/source-parser.ts");
const { runRule } = await load("src/core/rule-engine.ts");
const { buildNode } = await load("src/core/node-builder.ts");
const { transformedBox, compositionBounds } = await load("src/core/decoration-layout.ts");
const { manualPopupTheme, popupGradient } = await load("src/core/popup-theme.ts");
const existingRules = registeredRules.filter(r => r.id === "splash-1242x2208" || r.id === "splash-640x960" || r.id === "wechat-share-left-right-420x336" || r.id === "h5-header-left-right-750x587");
const near = (a, b, tolerance = 1e-5) => assert.ok(Math.abs(a - b) < tolerance, `${a} != ${b}`);

class Node {
  constructor(data = {}) {
    Object.defineProperty(this, "parent", { value: null, writable: true, enumerable: false });
    this.type = "FRAME"; this.name = ""; this.id = "";
    this._width = 100; this._height = 100; this._transform = [[1, 0, 0], [0, 1, 0]];
    this.children = []; this.fills = []; this.strokes = []; this.effects = [];
    Object.assign(this, data);
    for (const child of this.children) child.parent = this;
  }
  get width() { return this._width; }
  set width(v) { if (this.children.length && v !== this._width) throw Error("populated group resized"); this._width = v; }
  get height() { return this._height; }
  set height(v) { if (this.children.length && v !== this._height) throw Error("populated group resized"); this._height = v; }
  get x() { return this._transform[0][2]; } set x(v) { this._transform[0][2] = v; }
  get y() { return this._transform[1][2]; } set y(v) { this._transform[1][2] = v; }
  get relativeTransform() { return this._transform; }
  set relativeTransform(v) { this._transform = structuredClone(v); }
  get fills() { return this._fills; }
  set fills(paints) {
    for (const paint of paints) {
      if (paint.type === "GRADIENT_LINEAR") {
        assert.equal(paint.transform?.length, 2, "native gradients require their transform, not just handles");
        assert.ok(paint.transform.every(row => row.length === 3 && row.every(Number.isFinite)));
        // @mastergo/plugin-typings 2.19.4: this optional tuple has TWO points.
        // Three points were the r10/r12 host rejection, despite loose mocks passing.
        if (paint.gradientHandlePositions) assert.equal(paint.gradientHandlePositions.length, 2);
      }
    }
    this._fills = paints;
  }
  clone() { return new Node({ ...structuredClone({ ...this, children: [] }), children: this.children.map(n => n.clone()) }); }
  appendChild(n) {
    if (n.parent) n.parent.children.splice(n.parent.children.indexOf(n), 1);
    this.children.push(n); n.parent = this;
  }
  remove() {
    if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = null; this.removed = true;
  }
  rescale(k) {
    if (this.fixedNative) throw Error("fixed modules must never be rescaled");
    this._width *= k; this._height *= k;
    if (this.fontSize) this.fontSize *= k;
    for (const n of this.children) { n.x *= k; n.y *= k; n.rescale(k); }
  }
  setPluginData(key, value) { (this.pluginData ||= {})[key] = value; }
  setRangeFontName(_start, _end, font) { this.fontName = font; }
  setRangeFontSize(_start, _end, size) { this.fontSize = size; }
  setRangeLineHeight(_start, _end, value) { this.lineHeight = value; }
  setRangeLetterSpacing(_start, _end, value) { this.letterSpacing = value; }
  setRangeFills(_start, _end, fills) { this.fills = fills; }
  setRangeTextDecoration() {}
  setRangeTextCase() {}
  setRangeListStyle() {}
}
let count = 0;
const node = (name, x, y, w, h, extra = {}) => new Node({ name, id: String(++count),
  _width: w, _height: h, _transform: [[1, 0, x], [0, 1, y]], ...extra });
const image = (name, x, y, w, h) => node(name, x, y, w, h,
  { type: "RECTANGLE", fills: [{ type: "IMAGE", imageRef: name }] });
const colors = [{ r: 1, g: .8, b: .9, a: 0 }, { r: 1, g: .6, b: .8, a: 1 }, { r: 1, g: .3, b: .7, a: 1 }];
const gradient = { type: "GRADIENT_LINEAR", transform: [[0, 1, 0], [-1, 0, 1]],
  gradientHandlePositions: [{ x: .5, y: 0 }, { x: .5, y: 1 }],
  gradientStops: colors.map((color, i) => ({ position: [0, .28, 1][i], color })) };
const fixedButton = node("编组 6", 206, 222, 197, 58, {
  fixedNative: true, fills: [gradient], cornerRadius: 33.63,
  paddingLeft: 41, paddingRight: 41, paddingTop: 13.12, layoutMode: "VERTICAL",
  effects: [{ type: "INNER_SHADOW", radius: .82, offset: { x: 0, y: 1.64 } }],
  children: [
    node("容器 25903", 41, 13.12, 115, 29.52, { children: [
      node("领券下单", 0, 0, 115, 29.52, { type: "TEXT", characters: "领券下单",
        fontName: { family: "MFYuanHei", style: "常规体" }, fontSize: 29.52,
        letterSpacing: { unit: "PIXELS", value: 2.95 } }),
    ] }),
    node("original highlight path", 6, 7, 185, 21, { type: "PEN", penPaths: "unmodified bezier highlight" }),
  ],
});
const fixedRoot = node("@cta", 0, 0, 420, 336, { id: "126:5253", fixedNative: true, clipsContent: true,
  effects: [{ type: "DROP_SHADOW", radius: 8, offset: { x: 3, y: 7 }, spread: 0 }], children: [fixedButton] });
const fixedTemplate = node("微信分享-左右结构__420x336", 4185, 844, 420, 336,
  { id: "126:5195", children: [fixedRoot] });
const fixedPack = node("规则3-实验", 0, 0, 15374, 4053, { id: "126:5133", children: [fixedTemplate] });
const fixedBefore = JSON.stringify(fixedRoot);
const fontRequests = [];
globalThis.mg = {
  createFrame: () => new Node(), createRectangle: () => new Node({ type: "RECTANGLE" }),
  createText: () => new Node({ type: "TEXT" }),
  createPen: () => new Node({ type: "PEN" }),
  createNodeFromSvgAsync: async svg => new Node({ type: "FRAME", svg,
    _width: Number(svg.match(/<svg[^>]*\bwidth="([\d.]+)"/)?.[1]),
    _height: Number(svg.match(/<svg[^>]*\bheight="([\d.]+)"/)?.[1]) }),
  loadFontAsync: async font => { fontRequests.push(font); },
  getNodeById: () => { throw Error("production must not look up template nodes"); },
  document: { currentPage: node("page", 0, 0, 0, 0, { children: [] }) },
};
assert.equal(existingRules.length, 4);
assert.equal(new Set(registeredRules.map(r => r.id)).size, registeredRules.length);
const sourceHero = node("@hero", 0, 0, 1242, 2305, { children: [
  image("vehicle one", 40, 950, 700, 800),
  node("vehicle two", 720, 1200, 350, 400, { children: [
    image("masked image", 0, 0, 350, 400),
    node("mask", 0, 0, 350, 400, { isMask: true }),
    node("rotated label", 15, 30, 200, 80, { type: "TEXT", fontSize: 60,
      _transform: [[.8, -.6, 15], [.6, .8, 30]] }),
  ] }),
] });
const nav = node("@slot-bottom-navigation", 91, 345, 1060, 280, { children: [
  node("service text", 40, 30, 300, 50, { type: "TEXT", fontSize: 38 }),
  image("icon", 60, 80, 113, 112),
] });
const ui = node("@slot-bottom-ui", 0, 1609, 1242, 695, { children: [
  node("底部白色过度", 0, 0, 1242, 695, { type: "RECTANGLE", fills: [gradient] }),
  nav, image("手", 701, 480, 154.86, 134),
] });
const input = node("source", 0, 0, 1242, 2688, { children: [
  node("@bg", 0, 0, 1242, 2688, { children: [image("background A", 0, 0, 1242, 2305), image("background B", 80, 80, 600, 800)] }),
  node("@decor1", 0, 0, 1242, 2305, { children: [image("behind", -30, 600, 150, 180)] }),
  sourceHero,
  node("@decor2", 0, 0, 1242, 2305, { children: [image("above", 1000, 1400, 190, 250)] }),
  node("@logo", 192, 190, 858, 64, { children: [image("brand", 0, 0, 858, 64)] }),
  ui, node("@slot-bottom-safe-area", 0, 2305, 1242, 383),
  node("@title", 0, 405, 1242, 373, { children: [image("artwork", 40, 20, 1100, 330)] }),
] });
const before = JSON.stringify(input);
// Tight Hero frames preserve world geometry despite negative origins, rotated
// direct children, hidden outliers, sibling masks and nested text.
for (const scale of [.3, 1.7]) {
  const compactSource = node("@hero", 0, 0, 1242, 2305, { children: [
    image("masked art", -40, 700, 300, 200),
    node("mask", -40, 700, 300, 200, { isMask: true }),
    node("rotated subtree", 400, 800, 200, 100, {
      _transform: [[.8, -.6, 400], [.6, .8, 800]],
      children: [node("label", 12, 10, 80, 30, { type: "TEXT", fontSize: 32 })],
    }),
    node("hidden outlier", -900, -900, 2000, 2000, { isVisible: false }),
  ] });
  const snapshot = JSON.stringify(compactSource);
  compactSource.clone = () => { throw Error("Hero source frame must not be cloned"); };
  const ctx = await parseSource(input);
  ctx.groupNodes["@hero"] = compactSource;
  const out = await buildNode({ type: "CLONE_GROUP", name: "@hero", groupKey: "@hero",
    width: 640, height: 763, contentTransform: { scale, x: 23, y: -11 } }, ctx);
  const content = out.children[0];
  // Visible transformed union is (-40,700) .. (560,1000).
  near(content.width, 600 * scale); near(content.height, 300 * scale);
  near(content.x, 23 - 40 * scale); near(content.y, -11 + 700 * scale);
  assert.equal(content.clipsContent, false);
  assert.deepEqual(content.children.map(n => n.name), compactSource.children.map(n => n.name));
  for (let i = 0; i < compactSource.children.length; i++) {
    const a = content.children[i], b = compactSource.children[i];
    near(content.x + a.x, 23 + b.x * scale);
    near(content.y + a.y, -11 + b.y * scale);
    near(a.width, b.width * scale); near(a.height, b.height * scale);
    assert.deepEqual(a.relativeTransform.map(row => row.slice(0, 2)), b.relativeTransform.map(row => row.slice(0, 2)));
  }
  assert.equal(content.children[1].isMask, true);
  assert.equal(content.children[3].isVisible, false);
  near(content.children[2].children[0].fontSize, 32 * scale);
  assert.equal(JSON.stringify(compactSource), snapshot);
}
// Different source positions and brand widths must produce tight, centered
// Logo containers, with intact nested text/masks and no extra wrapper.
for (const [width, height, sourceX] of [[858, 64, 192], [420, 80, 17], [1000, 110, 220]]) {
  const variant = input.clone();
  const oldLogo = variant.children.find(n => n.name === "@logo");
  oldLogo.remove();
  const brand = node("@logo", sourceX, 190, width, height, { children: [
    node("brand artwork", 8, 2, width - 16, height - 4, { children: [
      image("brand mask", 0, 0, 20, 20),
      node("brand text", 24, 3, 100, 30, { type: "TEXT", fontSize: 24 }),
    ] }),
  ] });
  brand.children[0].children[0].isMask = true;
  variant.appendChild(brand);
  const snapshot = JSON.stringify(variant);
  const ctx = await parseSource(variant);
  const result = await buildNode(runRule(existingRules.find(r => r.width === 640), ctx), ctx);
  const logo = result.children.find(n => n.name === "@logo");
  const scale = 640 / 1242;
  near(logo.width, width * scale); near(logo.height, height * scale);
  near(logo.x + logo.width / 2, 320); near(logo.y, 62.75);
  assert.equal(logo.children[0].name, "brand artwork");
  near(logo.children[0].x, 8 * scale);
  near(logo.children[0].children[1].fontSize, 24 * scale);
  assert.equal(logo.children[0].children[0].isMask, true);
  assert.equal(JSON.stringify(variant), snapshot, "source Logo remains untouched");
}
// 640 uses a learned scale independent of the subject's aspect/size, rather
// than fitting every theme into the reference artwork's dimensions.
for (const [w, h, x, y] of [[1143, 795, 52, 1185], [1242, 1519.25, 0, 708.83],
  [1800, 600, -100, 900], [400, 1900, 70, -50]]) {
  const variant = input.clone();
  const heroSource = variant.children.find(n => n.name === "@hero");
  heroSource.children = [image("subject bounds", x, y, w, h)];
  const snapshot = JSON.stringify(variant);
  const ctx = await parseSource(variant);
  const virtual = runRule(existingRules.find(r => r.width === 640), ctx);
  const output = await buildNode(virtual, ctx);
  const content = output.children.find(n => n.name === "@hero").children[0];
  const expectedScale = 351.09 / 795;
  near(content.width / w, expectedScale); near(content.height / h, expectedScale);
  near(content.x, 73.01 + (x - 52) * expectedScale);
  near(content.y, 362.74 + (y - 1185) * expectedScale);
  near(content.children[0].width / w, expectedScale);
  near(content.children[0].height / h, expectedScale);
  near(content.children[0].x, 0); near(content.children[0].y, 0);
  if (h === 1519.25) {
    assert.ok(content.width > 492.99 && content.height > 351.09,
      "winter subject must not shrink again to fit the reference artwork size");
  }
  assert.equal(JSON.stringify(variant), snapshot);
}
const alternativeCtx = await parseSource(input);
alternativeCtx.groupOrder = ["@bg", "@decor1", "@title", "@hero", "@decor2", "@logo",
  "@slot-bottom-ui", "@slot-bottom-safe-area"];
for (const rule of existingRules) {
  const layers = runRule(rule, alternativeCtx).children.map(n => n.name);
  const titleIndex = layers.indexOf("@title"), heroIndex = layers.indexOf("@hero");
  assert.ok(rule.width === 420 ? titleIndex < heroIndex : heroIndex < titleIndex,
    "each target keeps its own Title/Hero order when the source order changes");
  assert.ok(layers.indexOf("@decor1") < heroIndex && layers.indexOf("@decor2") > heroIndex);
  if (rule.width === 1242 || rule.width === 640) {
    assert.ok(titleIndex < layers.indexOf("@logo") &&
      layers.indexOf("@logo") < layers.indexOf("@slot-bottom-ui") &&
      layers.indexOf("@slot-bottom-ui") < layers.indexOf("@slot-bottom-safe-area"));
  }
}
for (const r of existingRules.slice(1)) {
  for (const alignment of ["top", "center"]) {
    const ctx = await parseSource(input, { backgroundAlignment: alignment });
    ctx.popupTheme = manualPopupTheme("#7838CC");
    const v = runRule(r, ctx);
    const output = await buildNode(v, ctx);
    near(output.width, r.width); near(output.height, r.height);
    const expectedLayers = r.width === 640
      ? ["@bg", "@decor1", "@hero", "@decor2", "@title", "@logo", "@slot-bottom-ui", "@slot-bottom-safe-area"]
      : r.width === 420
        ? ["@bg", "@decor1", "@title", "@hero", "@decor2", "@slot-bottom-transition", "@cta"]
        : ["@bg", "@decor1", "@hero", "@decor2", "@title", "@slot-bottom-transition"];
    assert.deepEqual(output.children.map(c => c.name), expectedLayers,
      "fixed layers follow each target template; Decor keeps its source relationship to Hero");
    const heroV = v.children.find(c => c.groupKey === "@hero");
    const heroOut = output.children.find(c => c.name === "@hero").children[0];
    const k = heroV.contentTransform.scale;
    const extent = compositionBounds(sourceHero);
    near(heroOut.width, extent.w * k); near(heroOut.height, extent.h * k);
    assert.equal(heroOut.clipsContent, false);
    for (let i = 0; i < 2; i++) {
      near(heroOut.children[i].width / sourceHero.children[i].width, k);
      near(heroOut.children[i].height / sourceHero.children[i].height, k);
      near(heroOut.x + heroOut.children[i].x, heroV.contentTransform.x + sourceHero.children[i].x * k);
      near(heroOut.y + heroOut.children[i].y, heroV.contentTransform.y + sourceHero.children[i].y * k);
    }
    const group = heroOut.children[1];
    near(group.children[2].fontSize, 60 * k); assert.equal(group.children[1].isMask, true);
    near(group.children[2].relativeTransform[0][0], .8);
    // Title is one uniform content transform, never a nonuniform group resize.
    const titleViewport = output.children.find(c => c.name === "@title");
    const title = titleViewport.children[0];
    near(title.width / 1242, title.height / 373);
    assert.ok(titleViewport.height < output.height / 2, "Title selection bounds must use its own zone, not the canvas");
    near(titleViewport.y, r.width === 640 ? 141 : r.width === 420 ? 39 : 53);
    // Changing the outer viewport must not move or scale the artwork again.
    near(titleViewport.x + title.x + title.children[0].x,
      (r.width - title.width) / 2 + 40 * title.width / 1242);
    near(titleViewport.y + title.y + title.children[0].y,
      (r.width === 640 ? 141 : r.width === 420 ? 39 : 53) + 20 * title.height / 373);
    const background = output.children.find(c => c.name === "@bg");
    if (r.width === 640) {
      const backdrop = background.children[0];
      assert.equal(backdrop.children.length, 2);
      assert.equal(backdrop.children[0].fills[0].imageRef, "background A");
      near(backdrop.width / 1242, backdrop.height / 2688);
      if (alignment === "top") near(backdrop.y, 0);
      else near(backdrop.y, (background.height - backdrop.height) / 2);
    } else {
      assert.equal(background.type, "FRAME");
      assert.equal(background.children.length, 1, "landscape output omits the source background");
      near(background.width, r.width); near(background.height, r.height);
      const gradientLayer = background.children[0];
      assert.equal(gradientLayer.type, "RECTANGLE"); assert.equal(gradientLayer.name, "主题渐变");
      near(gradientLayer.x, 0); near(gradientLayer.y, 0);
      near(gradientLayer.width, r.width); near(gradientLayer.height, r.height);
      assert.deepEqual(gradientLayer.fills[0].gradientStops, popupGradient(ctx.popupTheme).gradientStops);
      for (const [i, point] of gradientLayer.fills[0].gradientHandlePositions.entries()) {
        near(point.x, .5); near(point.y, i);
      }
    }
    if (r.width === 640) {
      const service = output.children.find(c => c.name === "@slot-bottom-ui");
      near(service.y + service.height, 763);
      near(service.children[1].width / nav.width, service.children[1].height / nav.height);
      near(service.children[1].children[0].fontSize / 38, service.children[1].width / nav.width);
      near(service.height - service.children[1].y - service.children[1].height, 21);
      near(service.children[2].width / 154.86, service.children[2].height / 134);
      const safe = output.children.find(c => c.name === "@slot-bottom-safe-area");
      near(safe.y, 763); near(safe.height, 197);
    } else {
      assert.ok(!output.children.some(c => ["@logo", "@slot-bottom-ui", "@slot-bottom-safe-area"].includes(c.name)));
      assert.ok(!output.children.some(c => c.name === "@subtitle"));
      const transition = output.children.find(c => c.name === "@slot-bottom-transition");
      assert.deepEqual(transition.fills[0].gradientStops.map(s => s.color), colors);
      near(transition.fills[0].gradientHandlePositions[0].y, 0);
      near(transition.fills[0].gradientHandlePositions[1].y, 1);
      const paint = transition.fills[0];
      for (const [i, point] of paint.gradientHandlePositions.slice(0, 2).entries()) {
        near(paint.transform[0][0] * point.x + paint.transform[0][1] * point.y + paint.transform[0][2], i);
        near(paint.transform[1][0] * point.x + paint.transform[1][1] * point.y + paint.transform[1][2], .5);
      }
      if (r.width === 420) {
        const cta = output.children.find(c => c.name === "@cta");
        near(cta.x, 206); near(cta.y, 222);
        near(cta.width, 197); near(cta.height, 58); assert.equal(cta.clipsContent, false);
        const native = cta.children[0];
        near(native.width, 197); near(native.height, 58);
        near(native.x, 0); near(native.y, 0);
        near(native.cornerRadius, 33.62715530395508, .02);
        assert.equal(native.children[0].children[0].characters, "领券下单");
        assert.equal(native.children[1].type, "FRAME");
        assert.ok(native.children[1].children[0].svg.includes("<svg"));
        assert.ok(fontRequests.some(f => f.family === "MFYuanHei" && f.style === "常规体"), "fixed CTA uses its captured exact font");
        assert.ok(ctx.diagnostics.some(s => s.includes("固定模组")));
      } else assert.ok(!output.children.some(c => c.name === "@cta"));
    }
  }
}
assert.equal(JSON.stringify(input), before, "no source mutation");
assert.equal(JSON.stringify(fixedRoot), fixedBefore, "fixed module source remains unchanged");

// Exercise the real team font family/style pair returned by MasterGo MCP.
globalThis.mg.loadFontAsync = async font => {
  if (font.family === "MFYuanHei" && font.style !== "常规体") throw Error("unknown font style");
};
const fontCtx = await parseSource(input);
const editable = await buildNode({ type: "TEXT", name: "editable label", characters: "文字",
  width: 100, height: 40, textStyle: { family: "MFYuanHei", style: "常规体", size: 30,
    color: { r: 1, g: 1, b: 1, a: 1 } } }, fontCtx);
assert.deepEqual(editable.fontName, { family: "MFYuanHei", style: "常规体" });

// Template edits/deletion cannot change the packaged fixed module.
fixedButton.cornerRadius = 40;
const frozenModule = await buildNode({ type: "FIXED_MODULE", name: "@cta", fixedModuleKey: "wechat-claim-order" }, fontCtx);
near(frozenModule.children[0].cornerRadius, 33.62715530395508, .02);
fixedTemplate.children = [];
const independentModule = await buildNode({ type: "FIXED_MODULE", name: "@cta", fixedModuleKey: "wechat-claim-order" }, fontCtx);
near(independentModule.width, 197); near(independentModule.height, 58);
assert.equal(independentModule.pluginData["packaged-module-key"], "wechat-claim-order");
await assert.rejects(() => buildNode({ type: "FIXED_MODULE", name: "@cta", fixedModuleKey: "missing" }, fontCtx), /内置固定模组缺失/);
fixedButton.cornerRadius = 33.63;

// A host silently rejecting a gradient must fail explicitly, not report a
// successfully generated grey transition that obscures the entire Hero.
const createRectangle = globalThis.mg.createRectangle;
globalThis.mg.createRectangle = () => {
  const n = new Node({ type: "RECTANGLE" });
  Object.defineProperty(n, "fills", { get: () => [{ type: "SOLID", color: colors[1] }], set() {} });
  return n;
};
await assert.rejects(() => buildNode({ type: "RECTANGLE", name: "rejected transition", width: 420, height: 102,
  fills: [{ kind: "linear", angle: 180, stops: gradient.gradientStops }] }, fontCtx), /渐变未被宿主接受/);
globalThis.mg.createRectangle = createRectangle;

// A different aspect ratio and a rotated Hero child must still fit the whole
// declared composition, retaining one scalar and one set of sibling offsets.
for (const [w, h] of [[2400, 600], [400, 1900]]) {
  const changed = input.clone();
  changed.children.find(n => n.name === "@hero").children = [image("different theme", -180, 650, w, h)];
  for (const r of existingRules.slice(1)) {
    const ctx = await parseSource(changed);
    const hero = runRule(r, ctx).children.find(n => n.groupKey === "@hero");
    const out = await buildNode(hero, ctx);
    near(out.children[0].children[0].width / w, out.children[0].children[0].height / h);
    assert.ok(Number.isFinite(out.children[0].x) && Number.isFinite(out.children[0].y));
  }
}

// The horizontal references extend a top color wash over almost the complete
// picture, rather than retaining the source's half-height coverage. Preserve
// the physical diagonal direction as well as RGB when the rectangle changes.
const gradientInput = input.clone();
const mid = Math.tan(8 * Math.PI / 180) * 1167 / 1242 / 2;
const atmospheric = { type: "GRADIENT_LINEAR", transform: [[0, 1, 0], [-1, 0, 1]],
  gradientHandlePositions: [{ x: .5 + mid, y: 0 }, { x: .5 - mid, y: 1 }],
  gradientStops: [
    { position: 0, color: { r: .3, g: .1, b: .8, a: 1 } },
    { position: .69, color: { r: 1, g: .5, b: .9, a: 1 } },
    { position: 1, color: { r: 1, g: .6, b: .9, a: 0 } },
  ] };
const field = node("unnamed atmosphere", 0, 0, 1242, 1167,
  { type: "RECTANGLE", fills: [atmospheric], effects: [{ type: "LAYER_BLUR", radius: 3 }] });
gradientInput.children.find(n => n.name === "@decor1").children = [field];
const gradientBefore = JSON.stringify(gradientInput);
for (const r of registeredRules.filter(r => [420, 750].includes(r.width))) {
  const ctx = await parseSource(gradientInput);
  const v = runRule(r, ctx).children.find(n => n.groupKey === "@decor1");
  const result = (await buildNode(v, ctx)).children[0];
  assert.ok(result.height > r.height * .95 && result.height <= r.height * 1.01,
    "horizontal atmosphere must cover almost the whole picture, not only its top half");
  near(result.width, r.width + 1); near(result.height, r.height + 1);
  const paint = result.fills[0];
  near(paint.gradientStops[1].position, .48); near(paint.gradientStops[1].color.a, .8);
  for (let i = 0; i < 3; i++) for (const c of ["r", "g", "b"])
    near(paint.gradientStops[i].color[c], atmospheric.gradientStops[i].color[c]);
  near(result.effects[0].radius, 3 * r.width / 750);
  const dx = (paint.gradientHandlePositions[1].x - paint.gradientHandlePositions[0].x) * result.width;
  const dy = (paint.gradientHandlePositions[1].y - paint.gradientHandlePositions[0].y) * result.height;
  const sx = -2 * mid * 1242, sy = 1167;
  near((dx * sy - dy * sx) / (Math.hypot(dx, dy) * Math.hypot(sx, sy)), 0);
  for (const [index, point] of paint.gradientHandlePositions.entries()) {
    near(paint.transform[0][0] * point.x + paint.transform[0][1] * point.y + paint.transform[0][2], index);
  }
}
assert.equal(JSON.stringify(gradientInput), gradientBefore);
const baselineCtx = await parseSource(gradientInput);
const baselineV = runRule(registeredRules[0], baselineCtx).children.find(n => n.groupKey === "@decor1");
const baseline = (await buildNode(baselineV, baselineCtx)).children[0];
assert.deepEqual(baseline.fills[0], atmospheric, "2208 keeps its accepted source-relative gradient rules");
near(baseline.height, 1167 * 1825 / 2305);

// Content vectors and declared groups must not acquire the rectangular color
// field exception, even with the same fill and the same full-width geometry.
for (const extra of [{ type: "PEN" }, { children: [image("grouped artwork", 0, 0, 1242, 1167)] }]) {
  const changed = gradientInput.clone();
  Object.assign(changed.children.find(n => n.name === "@decor1").children[0], extra);
  const ctx = await parseSource(changed);
  const v = runRule(registeredRules.find(r => r.width === 750), ctx).children.find(n => n.groupKey === "@decor1");
  const result = (await buildNode(v, ctx)).children[0];
  near(result.width / 1242, result.height / 1167);
  assert.deepEqual(result.fills[0], atmospheric);
}
console.log("PASS: three new slots, complete multi-Hero transformations, title/card/text uniform scale, masks/rotation, source Decor order, 640 source background and landscape theme gradients, slot omissions, packaged fixed CTA independent of template edits/deletion, service subtitle omitted, source unchanged.");
