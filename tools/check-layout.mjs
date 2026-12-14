import assert from "node:assert/strict";
import { build } from "esbuild";

async function load(entry) {
  const bundle = await build({ entryPoints: [entry], bundle: true, write: false, format: "esm", platform: "node" });
  return import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`);
}
const geometry = await load("src/core/decoration-layout.ts");
const { parseSource } = await load("src/core/source-parser.ts");
const { runRule } = await load("src/core/rule-engine.ts");
const { rule } = await load("src/rules/splash-1242x2208.ts");
const { buildNode } = await load("src/core/node-builder.ts");
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} != ${expected}`);
const k = 762 / 795;
const I = [[1, 0, 0], [0, 1, 0]];
const spec = (targetArea = { x: 0, y: 0, w: 1242, h: 1825 }) => ({
  sourceArea: { x: 0, y: 0, w: 1242, h: 2305 }, targetArea,
  contentScale: k, edgeThreshold: .06, groupTransform: I,
});

// A mock host deliberately rejects the old populated-container resizing path.
// It does not claim to reproduce MasterGo's renderer; MCP validates that gate.
class Node {
  id = ""; name = ""; type = "FRAME"; _width = 100; _height = 100;
  _transform = [[1, 0, 0], [0, 1, 0]]; children = []; fills = []; strokes = []; effects = [];
  constraints = { horizontal: "START", vertical: "START" };
  constructor(data = {}) { Object.assign(this, data); }
  get width() { return this._width; }
  set width(v) { if (this.children.length && v !== this._width) throw Error("nonuniform pre-resize"); this._width = v; }
  get height() { return this._height; }
  set height(v) { if (this.children.length && v !== this._height) throw Error("nonuniform pre-resize"); this._height = v; }
  get x() { return this._transform[0][2]; } set x(v) { this._transform[0][2] = v; }
  get y() { return this._transform[1][2]; } set y(v) { this._transform[1][2] = v; }
  get relativeTransform() { return this._transform; }
  set relativeTransform(v) { this._transform = structuredClone(v); }
  get rotation() { return Math.atan2(this._transform[1][0], this._transform[0][0]) * 180 / Math.PI; }
  clone() { return new Node({ ...structuredClone({ ...this, children: [] }), children: this.children.map(n => n.clone()) }); }
  appendChild(child) { this.children.push(child); }
  rescale(s) {
    this._width *= s; this._height *= s;
    if (this.fontSize) this.fontSize *= s;
    for (const child of this.children) { child.x *= s; child.y *= s; child.rescale(s); }
  }
  setPluginData(key, value) { (this.pluginData ||= {})[key] = value; }
}
let nextId = 0;
const node = (name, x, y, w, h, options = {}) => new Node({
  id: String(++nextId), name, _width: w, _height: h, _transform: [[1, 0, x], [0, 1, y]], ...options,
});
const image = (name, x, y, w, h) => node(name, x, y, w, h, { type: "RECTANGLE", fills: [{ type: "IMAGE", imageRef: name }] });
const gradient = { type: "GRADIENT_LINEAR", gradientStops: [{ position: 0, color: { r: 1, g: 0, b: 0, a: 0 } }, { position: .4, color: { r: 1, g: 0, b: 0, a: 1 } }, { position: 1, color: { r: 0, g: 0, b: 1, a: 1 } }], gradientHandlePositions: [{ x: .1, y: 0 }, { x: .8, y: 1 }] };
globalThis.mg = { createFrame: () => new Node() };

// Width/height share one scalar regardless of target aspect ratio. Placement
// retains the source fractions of space left after accounting for element size.
const inside = image("inside", 400, 900, 220, 300);
for (const target of [{ x: 0, y: 0, w: 1242, h: 1825 }, { x: 20, y: 30, w: 1900, h: 1100 }, { x: 0, y: 0, w: 800, h: 2800 }]) {
  const p = geometry.planDecoration(inside, spec(target));
  assert.equal(p.category, "local"); assert.equal(p.anchorX, "free"); assert.equal(p.anchorY, "free");
  near(p.targetBox.w / p.sourceBox.w, k); near(p.targetBox.h / p.sourceBox.h, k);
  near((p.targetBox.x - target.x) / (target.w - p.targetBox.w), 400 / (1242 - 220));
  near((p.targetBox.y - target.y) / (target.h - p.targetBox.h), 900 / (2305 - 300));
}

const corner = image("corner", 890, 52, 537, 531);
const cornerPlan = geometry.planDecoration(corner, spec());
assert.equal(cornerPlan.anchorX, "end"); assert.equal(cornerPlan.anchorY, "start");
near((1242 - cornerPlan.targetBox.x - cornerPlan.targetBox.w) / cornerPlan.targetBox.w, (1242 - 890 - 537) / 537);
near(cornerPlan.targetBox.y, 52 * k);
for (const [x, anchor] of [[1242 * .059, "start"], [1242 * .061, "free"]]) {
  assert.equal(geometry.planDecoration(image("threshold", x, 900, 100, 100), spec()).anchorX, anchor);
}
const rotated = image("rotated", 289, 1271, 245, 202);
rotated.relativeTransform = [[-1, 0, 289], [0, -1, 1271]];
const rotatedPlan = geometry.planDecoration(rotated, spec());
near(rotatedPlan.sourceBox.x, 44); near(rotatedPlan.sourceBox.y, 1069);
const projected = geometry.transformedBox({ width: 245 * k, height: 202 * k }, rotatedPlan.transform);
for (const field of ["x", "y", "w", "h"]) near(projected[field], rotatedPlan.targetBox[field]);

const spanning = node("composite", -114.31, 840, 1618.31, 1434, { children: [image("a", 0, 0, 810, 811), image("b", 1037.31, 954, 581, 480)] });
const spanPlan = geometry.planDecoration(spanning, spec());
assert.equal(spanPlan.category, "spanning-composite"); assert.equal(spanPlan.resize, undefined);
near(spanPlan.targetBox.w / spanPlan.sourceBox.w, spanPlan.targetBox.h / spanPlan.sourceBox.h);
assert.equal(geometry.planDecoration(image("strip", 0, 500, 1242, 100), spec()).category, "full-width-content");
// Full width must not depend on height, leaf/group status or an editable
// rectangle type. This reproduces the tall SVG/PEN gradient decoration.
const tallWidthMatched = node("矩形 2393", 0, 0, 1242, 1771.5, { type: "PEN", fills: [gradient] });
for (const target of [{ x: 0, y: 0, w: 1242, h: 1825 }, { x: 0, y: 0, w: 640, h: 763 }, { x: 0, y: 0, w: 1900, h: 1100 }]) {
  for (const height of [100, 1771.5, 2305]) {
    const subject = node("full width", 0, 0, 1242, height, { type: "PEN", fills: [gradient] });
    const p = geometry.planDecoration(subject, spec(target));
    assert.equal(p.category, "full-width-content");
    near(p.scale, target.w / 1242); near(p.targetBox.w, target.w);
    near(p.targetBox.h / p.sourceBox.h, target.w / 1242);
    assert.equal(p.resize, undefined, "a gradient vector cannot be stretched non-uniformly");
  }
}
const tallPlan = geometry.planDecoration(tallWidthMatched, spec());
near(tallPlan.targetBox.x, 0); near(tallPlan.targetBox.w, 1242); near(tallPlan.targetBox.h, 1771.5);
const fullWidthGroup = node("full width group", 0, 0, 1242, 1771.5, { children: [image("inner", 100, 200, 400, 500)] });
assert.equal(geometry.planDecoration(fullWidthGroup, spec()).category, "full-width-content");
for (const dimensions of [[1242, 2305], [1242, 500]]) {
  const field = node("field", 0, 0, ...dimensions, { type: "RECTANGLE", fills: [gradient] });
  const p = geometry.planDecoration(field, spec());
  assert.ok(p.resize); near(p.resize.width / field.width, 1); near(p.resize.height / field.height, 1825 / 2305);
}
assert.equal(geometry.isSimpleColorLayer(node("gradient vector", 0, 0, 1242, 600, { type: "PEN", fills: [gradient] })), false);
for (const target of [{ x: 0, y: 0, w: 1242, h: 1825 }, { x: 0, y: 0, w: 900, h: 900 }]) {
  const p = geometry.planDecoration(image("equal width", 0, 0, 1242, 2305), spec(target));
  assert.ok(Object.values(p.targetBox).every(Number.isFinite), "zero remaining space cannot produce NaN");
}

const angle = -11.25 * Math.PI / 180;
const text = node("text", 30, 40, 160, 70, { type: "TEXT", fontSize: 72.66 });
text.relativeTransform = [[Math.cos(angle), -Math.sin(angle), 30], [Math.sin(angle), Math.cos(angle), 40]];
const card = node("card", -4, 683.08, 520.2, 449.93, { children: [text, node("mask", 0, 0, 100, 100, { isMask: true })] });
const color = node("color", 0, 0, 1242, 1167, { type: "RECTANGLE", fills: [gradient] });
const bgA = image("small first image", 20, 50, 200, 300);
const bgB = image("large second image", -100, -40, 1500, 2400);
const bg = node("@bg", 0, 0, 1242, 2688, { children: [bgA, bgB] });
const decor1 = node("@decor1", 0, -1, 1242, 2305, { children: [color] });
const hero = node("@hero", 0, 0, 1242, 2305, { children: [image("hero", 52, 1185, 1143, 795)] });
const decor2 = node("@decor2", 0, 0, 600, 1000, { children: [card, spanning] });
const decorDuplicate = node("@decor2", 0, 0, 1242, 2305, { children: [inside] });
const safe = node("@slot-bottom-safe-area", 0, 2305, 1242, 383);
const source = node("source", 0, 0, 1242, 2688, { children: [bg, decor1, hero, decor2, decorDuplicate, safe] });
const original = JSON.stringify(source);
const ctx = await parseSource(source);
assert.equal(ctx.sourceArea.h, 2305); assert.equal(ctx.decorKeys.length, 3);
assert.ok(!ctx.warnings.some(w => w.startsWith("缺少分组 @decor")));
const virtual = runRule(rule, ctx);
const foregroundKeys = new Set(["@hero", ...ctx.decorKeys]);
assert.deepEqual(virtual.children.filter(n => foregroundKeys.has(n.groupKey)).map(n => n.groupKey),
  ctx.groupOrder.filter(key => foregroundKeys.has(key)));
const titleLastSource = node("reference-order source", 0, 0, 1242, 2688, { children: [
  bg, decor1, hero, decor2, node("@slot-bottom-ui", 0, 1610, 1242, 695), safe,
  node("@title", 0, 405, 1242, 373, { children: [image("art title", 0, 0, 1242, 373)] }),
] });
const titleLast = runRule(rule, await parseSource(titleLastSource));
assert.deepEqual(titleLast.children.map(n => n.name),
  ["@bg", "@decor1", "@hero", "@decor2", "@title", "@logo", "@slot-bottom-ui", "@slot-bottom-safe-area"],
  "2208 follows the target template even when the source Title is its last layer");
const decorVirtual = virtual.children.filter(n => ctx.decorKeys.includes(n.groupKey));
assert.deepEqual(decorVirtual.map(n => n.name), ["@decor1", "@decor2", "@decor2"]);
assert.equal(decorVirtual[1].decorationReflow.sourceArea.h, 2305, "small Decor container must not redefine reference area");
const out = await buildNode(decorVirtual[1], ctx);
const scaledCard = out.children[0];
near(scaledCard.width / card.width, k); near(scaledCard.height / card.height, k);
near(scaledCard.children[0].fontSize, 72.66 * k); near(scaledCard.children[0].rotation, -11.25);
assert.equal(scaledCard.children[1].isMask, true);
const colorOut = (await buildNode(decorVirtual[0], ctx)).children[0];
assert.deepEqual(colorOut.fills, color.fills, "relative gradient stops, handles, transforms and colors must survive resizing");

const bgVirtual = virtual.children.find(n => n.groupKey === "@bg");
assert.equal(bgVirtual.childTransforms, undefined); assert.equal(bgVirtual.contentTransform.name, "背景组合");
const bgOut = await buildNode(bgVirtual, ctx);
assert.equal(bgOut.children[0].children.length, 2);
const bgScale = bgVirtual.contentTransform.scale;
for (let i = 0; i < 2; i++) {
  const actual = bgOut.children[0].children[i], expected = bg.children[i];
  near(actual.width, expected.width * bgScale); near(actual.height, expected.height * bgScale);
  near(actual.x, expected.x * bgScale); near(actual.y, expected.y * bgScale);
}
const centered = runRule(rule, await parseSource(source, { backgroundAlignment: "center" }));
const centeredBg = centered.children.find(n => n.groupKey === "@bg");
near(centeredBg.contentTransform.y, (1825 - 2688 * bgScale) / 2);
assert.equal(bgVirtual.contentTransform.y, 0);
assert.equal(JSON.stringify(source), original, "generating cannot alter the source");

// Moving a Decor under a translated ordinary wrapper must not change its
// global classification or final transform. Nested semantic-looking names
// remain inside the declared design unit.
const wrappedDecor = node("@decor3", -100, -80, 1242, 2305, { children: [inside.clone()] });
const wrapper = node("wrapper", 100, 80, 1242, 2305, { children: [wrappedDecor] });
const wrappedCtx = await parseSource(node("wrapped", 0, 0, 1242, 2688, { children: [wrapper, safe] }));
const wrappedV = runRule(rule, wrappedCtx).children.find(n => n.groupKey === "@decor3");
const wrappedPlan = geometry.planDecoration(wrappedDecor.children[0], wrappedV.decorationReflow);
assert.deepEqual(wrappedPlan.targetBox, geometry.planDecoration(inside, spec()).targetBox);
const nested = node("@decor", 0, 0, 1242, 2305, { children: [node("@hero", 0, 0, 100, 100)] });
const nestedCtx = await parseSource(node("nested", 0, 0, 1242, 2688, { children: [nested, safe] }));
assert.equal(nestedCtx.groupNodes["@hero"], undefined);
const simpleBg = node("@bg", 0, 0, 1242, 2688, { fills: [gradient] });
const simpleCtx = await parseSource(node("simple", 0, 0, 1242, 2688, { children: [simpleBg, safe] }));
const simpleOut = await buildNode(runRule(rule, simpleCtx).children.find(n => n.groupKey === "@bg"), simpleCtx);
assert.equal(simpleOut.height, 1825); assert.deepEqual(simpleOut.fills, [gradient]);
console.log("PASS: uniform scale across aspect ratios; 6% edge/overflow/rotation; free-space placement; color gradients; grouped content; multiple Decor instances/source stacking/shared coordinates; complete backgrounds/top-center crop; source unchanged.");
