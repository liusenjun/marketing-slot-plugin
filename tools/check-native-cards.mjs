import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { build } from "esbuild";
import { Node, node, installHost, find, near, multiply, identity, visit } from "./helpers/asset-host.mjs";
const data = JSON.parse(readFileSync("assets/packaged/fixed-bundle.json", "utf8"));
async function load(entry) {
  const b = await build({ entryPoints: [entry], bundle: true, write: false, platform: "node", format: "esm" });
  return import(`data:text/javascript;base64,${Buffer.from(b.outputFiles[0].text).toString("base64")}`);
}
const { nativeCardRules } = await load("src/rules/native-cards.ts");
const { popupRules } = await load("src/rules/popups.ts");
const { registeredRules } = await load("src/rules/index.ts");
const { buildNode } = await load("src/core/node-builder.ts");
const { parseSource } = await load("src/core/source-parser.ts");
const { runRule } = await load("src/core/rule-engine.ts");
const { transformedBox, compositionBounds } = await load("src/core/decoration-layout.ts");
const host = installHost();
globalThis.atob = undefined;
const image = (name, x, y, w, h) => node(name, x, y, w, h, { type: "RECTANGLE", fills: [{ type: "IMAGE", imageRef: name }] });
const hero = node("@hero", 0, 0, 1242, 2305, { children: [image("input vehicle A", -100, 900, 700, 800),
  node("input vehicle B", 630, 1100, 500, 650, { children: [image("input masked image", 0, 0, 500, 650),
    node("mask", 0, 0, 500, 650, { isMask: true }), node("editable source label", 25, 30, 120, 40, { type: "TEXT", fontSize: 40 })] })] });
const gradient = { type: "GRADIENT_LINEAR", transform: [[0, 1, 0], [-1, 0, 1]],
  gradientHandlePositions: [{ x: .5, y: 0 }, { x: .5, y: 1 }],
  gradientStops: [0, .28, 1].map((position, i) => ({ position, color: { r: 1, g: .5, b: .8, a: i ? 1 : 0 } })) };
const source = node("independent input", 300, 700, 1242, 2688, { children: [
  node("@bg", 0, 0, 1242, 2688, { children: [image("input background", 0, 0, 1242, 2688)] }),
  node("@decor1", 0, 0, 1242, 2305, { children: [image("input low decoration", 10, 10, 100, 100)] }), hero,
  node("@decor2", 0, 0, 1242, 2305, { children: [image("input high decoration", 1000, 1500, 100, 100)] }),
  node("@title", 0, 405, 1242, 373, { children: [image("input artwork title", 0, 0, 1242, 373)] }),
  node("@logo", 192, 190, 858, 64, { children: [image("input brand", 0, 0, 858, 64)] }),
  node("@slot-bottom-ui", 0, 1610, 1242, 695, { children: [
    node("底部白色过度", 0, 0, 1242, 695, { type: "RECTANGLE", fills: [gradient] }),
    node("@slot-bottom-navigation", 91, 345, 1060, 280, { children: [image("input service card", 0, 0, 1060, 280)] }),
    image("手", 701, 480, 154.86, 134),
  ] }), node("@slot-bottom-safe-area", 0, 2305, 1242, 383),
] });
host.page.appendChild(source);
const before = JSON.stringify(source), frozen = JSON.stringify(data);
const ctx = await parseSource(source);
assert.equal(nativeCardRules.length, 7); assert.equal(popupRules.length, 2); assert.equal(registeredRules.length, 22);
// The confirmed common output size is 521×624, while the historical slot ID
// remains stable for saved batches. The loop below also checks the built frame.
const largePulldown = nativeCardRules.find(rule => rule.id === "home-pulldown-521x626-4");
assert.equal(largePulldown.width, 521);
assert.equal(largePulldown.height, 624);
function heroRecords(root) {
  const list = [];
  function walk(parent, transform) {
    for (const child of parent.children || []) {
      const t = multiply(transform, child.transform || child.relativeTransform || identity);
      if (child.name === "@hero") list.push({ node: child, transform: t }); else walk(child, t);
    }
  }
  walk(root, identity); return list;
}
// Independently transcribed reference artwork origin/height, in each viewport.
const measuredHero = {
  "home-pulldown-347x416": [6.44, -.08, 194.77],
  "delivery-pulldown-346x416": [6.44, -.08, 194.77],
  "home-pulldown-521x626-4": [9.69, -.12, 293.29],
  "pulldown-small-347x200": [0, 0, 90],
  "hitch-xp-710x150": [-11, 7, 119],
  "hitch-home-350x415": [6.44, -.08, 194.77],
  "popup-three-coupons-884x1178": [2.83, .12, 241.55],
  "ride-post-trip-popup-884x1178": [0, -9, 253],
};
for (const rule of [...nativeCardRules, ...popupRules]) {
  const virtual = runRule(rule, ctx), original = data.layouts[rule.id];
  const output = await buildNode(virtual, ctx);
  near(output.width, rule.width, .01); near(output.height, rule.height, .01);
  assert.equal(output.name, rule.name); assert.equal(output.pluginData["packaged-layout-key"], rule.id);
  for (const key of ["fills", "effects", "clipsContent", "cornerRadius", "topLeftRadius", "topRightRadius", "bottomLeftRadius", "bottomRightRadius"]) {
    if (key === "fills" && rule.backgroundRole) {
      assert.deepEqual(output.fills, [{ type: "SOLID", color: rule.backgroundRole === "white" ? { r: 1, g: 1, b: 1, a: 1 } : { r: 1, g: 232 / 255, b: 241 / 255, a: 1 } }]);
      continue;
    }
    if (original.props[key] !== undefined) assert.deepEqual(output[key], original.props[key]);
  }
  const slots = heroRecords(output), expected = heroRecords(original);
  assert.equal(slots.length, expected.length);
  const sourceBox = compositionBounds(hero);
  for (let i = 0; i < slots.length; i++) {
    const current = slots[i], content = current.node.children[0];
    const k = content.width / sourceBox.w;
    near(content.height / sourceBox.h, k);
    assert.deepEqual(current.transform.map(row => row.slice(0, 2)), [[1, 0], [0, 1]], "a flipped layout parent must not flip the input Hero");
    const [rx, ry, rh] = measuredHero[rule.id];
    near(k, rh / 795);
    near(content.x, rx + (sourceBox.x - 52) * k);
    near(content.y, ry + (sourceBox.y - 1185) * k);
    near(content.children[1].children[2].fontSize, 40 * k);
    assert.equal(content.children[1].children[1].isMask, true);
    if (!rule.id.includes("popup")) {
      const target = transformedBox(expected[i].node, expected[i].transform);
      near(current.transform[0][2], target.x); near(current.transform[1][2], target.y);
      near(current.node.width, target.w); near(current.node.height, target.h);
    }
  }
  const imageNames = []; visit(output, n => { for (const p of n.fills || []) if (p.type === "IMAGE") imageNames.push(p.imageRef); });
  if (rule.id.includes("popup")) {
    assert.equal(find(output, "@subtitle"), undefined);
    const serviceLabels = [];
    visit(output, n => { if (/慢必赔/.test(n.characters || n.name)) serviceLabels.push(n.name); });
    assert.deepEqual(serviceLabels, [], "both popup service promises are omitted");
    const visual = find(output, "主题视觉");
    const templateVisual = original.children.find(n => n.name === "@visual-area");
    const templateOrder = templateVisual.children.map(n => n.name);
    assert.ok(templateOrder.indexOf("@title") < templateOrder.indexOf("@hero"), "popup template draws Title below Hero");
    assert.deepEqual(visual.children.map(n => n.name), ["@decor1", "@title", "@hero", "@decor2"],
      "popup template puts Title below Hero, while Decor keeps its source relationship to Hero");
    assert.ok(!imageNames.includes("input background"));
    for (const name of ["input artwork title", "input brand", "input low decoration", "input high decoration"]) assert.ok(imageNames.includes(name));
    assert.deepEqual(find(output, "@资源位固有-下层蒙版").fills[0].gradientStops.map(s => s.position), [.1, .5, 1]);
    near(find(output, "@slot-coupon-stack").x, 82); near(find(output, "@slot-coupon-stack").y, 425);
    near(find(output, "@cta").x, 223); near(find(output, "@cta").y, 1028);
    const masks = []; visit(output, n => { if (n.isMask) masks.push(n); }); assert.ok(masks.length >= 5);
    const title = find(visual, "@title"); near(title.width, 794); near(title.y, 62);
    const index = popupRules.indexOf(rule), content = title.children[0];
    near(content.x, index ? 133.976275 : 173.53014); near(content.y, index ? -.19134 : -.290244);
    near(content.width / 1242, index ? .494064158 : .481455133);
  } else {
    assert.ok(!imageNames.includes("input background") && !imageNames.includes("input artwork title"));
    if (rule.id === "hitch-xp-710x150") { const wrapper = find(output, "@hero-wrap"); near(wrapper.y, 5); near(slots[0].transform[0][2], 485); }
    if (rule.id === "ride-main-a1-1065x162") assert.equal(slots.length, 0);
  }
}
const titleFirst = { ...ctx, groupOrder: ["@bg", "@decor1", "@title", "@decor2", "@hero", "@logo"] };
for (const rule of popupRules) {
  const layers = runRule(rule, titleFirst).assetBindings[1].content.children.map(n => n.groupKey);
  assert.deepEqual(layers, ["@decor1", "@title", "@decor2", "@hero"],
    "input already matching template keeps its Decor/Title/Hero relationships");
}
for (const [w, h] of [[2400, 600], [400, 1900]]) {
  const varied = source.clone(); find(varied, "@hero").children = [image("different theme", -180, 650, w, h)];
  const variedContext = await parseSource(varied);
  for (const rule of [...nativeCardRules.slice(0, 6), ...popupRules]) {
    const output = await buildNode(runRule(rule, variedContext), variedContext);
    const content = heroRecords(output)[0].node.children[0]; near(content.width / w, content.height / h);
    near(content.children[0].width / w, content.children[0].height / h);
    const [rx, ry, rh] = measuredHero[rule.id], k = rh / 795;
    near(content.width / w, k);
    near(content.x, rx + (-180 - 52) * k);
    near(content.y, ry + (650 - 1185) * k);
  }
}
assert.equal(JSON.stringify(source), before); assert.equal(JSON.stringify(data), frozen);
await assert.rejects(() => buildNode({ type: "LAYOUT_ASSET", name: "missing", layoutAssetKey: "absent" }, ctx), /内置布局缺失/);
const missingHero = { ...ctx, groupNodes: {} };
await assert.rejects(() => buildNode(runRule(nativeCardRules[0], missingHero), missingHero), /缺少输入主体/);
assert.throws(() => runRule(popupRules[0], missingHero), /弹窗缺少输入分组/);
// Independent measurements from the original template internals, retained as a
// geometric regression. Tests of new aspect ratios do not require matching art.
const referenceGroups = [[442, 254, 722, 119, 0], [555.27, 50.05, 485.15, 195.73, 0],
  [64.49, 0, 522.46, 353.99, .66], [1019.95, 75.62, 176.09, 143.43, -1.09]];
const measured = [
  [[386.33, 122, 347.61, 57.29, 0], [440.87, 23.8, 233.58, 94.24, 0], [204.58, -.29, 251.54, 170.43, .66], [664.59, 36.12, 84.78, 69.06, -1.09]],
  [[352.17, 125.3, 357, 58.7, 0], [408.18, 24.69, 239.89, 96.55, 0], [165.93, 0, 257.94, 174.3, .66], [637.93, 37.3, 87.09, 70.76, -1.09]],
];
function corners([x, y, w, h, degrees]) {
  const a = degrees * Math.PI / 180;
  return [[0, 0], [w, 0], [0, h], [w, h]].map(([u, v]) => [x + Math.cos(a) * u - Math.sin(a) * v, y + Math.sin(a) * u + Math.cos(a) * v]);
}
for (const [index, rule] of popupRules.entries()) {
  const title = runRule(rule, ctx).assetBindings[1].content.children.find(n => n.groupKey === "@title");
  const t = title.contentTransform;
  referenceGroups.forEach((group, i) => corners(group).forEach(([x, y], j) => {
    const expected = corners(measured[index][i])[j];
    assert.ok(Math.hypot(x * t.scale + t.x - expected[0], y * t.scale + t.y - expected[1]) < .5);
  }));
  for (const [w, h] of [[1242, 600], [800, 200], [2400, 373]]) {
    const varied = { ...ctx, groupNodes: { ...ctx.groupNodes, "@title": node("@title", 0, 405, w, h) } };
    const transformed = runRule(rule, varied).assetBindings[1].content.children.find(n => n.groupKey === "@title").contentTransform;
    assert.ok(w * transformed.scale <= 1242 * t.scale + 1e-5 && h * transformed.scale <= 373 * t.scale + 1e-5);
  }
}
// Full user flow in a document containing ONLY the input splash. All attempts
// to query the template file would throw via installHost.getNodeById above.
const { generateAll } = await load("src/core/generator.ts");
for (const output of [...host.page.children]) if (output !== source) output.remove();
host.page.selection = [source];
host.enableNativeSideEffects();
const { GenerationRuntime } = await load("src/core/generation-runtime.ts");
const runtime = new GenerationRuntime({ runId: "all-22-regression" });
const result = await generateAll(source, null, () => {}, { allowInputIssues: true, runtime });
assert.ok(!host.page.children.some(n => n.name === "资源位临时构建区"));
const { latestSourceBatch } = await load("src/core/source-batches.ts");
assert.equal(latestSourceBatch(host.page, source), result.batchId);
assert.equal(result.results.length, 22);
assert.deepEqual(result.results.filter(r => r.status === "failed"), []);
assert.equal(host.page.children.length, 23); // 22 outputs and source; style headings are omitted
const generatedFrames=host.page.children.filter(n=>n.getPluginData("resource-slot-id"));
assert.ok(generatedFrames.every(n=>n.getPluginData("resource-business-deep-theme")===result.ctx.popupTheme.deepHex));
const rowYs=[...new Set(generatedFrames.map(n=>n.y))].sort((a,b)=>a-b);
assert.deepEqual(rowYs.map(y=>generatedFrames.filter(n=>n.y===y).length),[2,5,2,2,2,2,2,2,3],"ten style banners form five rows of two; other categories keep one row");
for(const y of new Set(generatedFrames.map(n=>n.y))) {
 const row=generatedFrames.filter(n=>n.y===y).sort((a,b)=>a.x-b.x);
 for(let i=1;i<row.length;i++) near(row[i].x-row[i-1].x-row[i-1].width,120);
}
assert.ok(!result.ctx.warnings.some(w => w.startsWith("分类排列未完成")));
assert.equal(source.parent, host.page);
assert.deepEqual(host.page.selection, [source]);
// Placement uses the source's page-space box, never its container-local x/y.
const container = node("existing designer container", 5000, 6000, 4000, 4000);
host.page.appendChild(container);
const nested = source.clone(); nested.x = 300; nested.y = 700; container.appendChild(nested);
host.page.selection = [nested];
const existing = new Set(host.page.children);
const nestedResult = await generateAll(nested, ["splash-1242x2208"], () => {}, { allowInputIssues: true });
assert.ok(nestedResult.results.every(r => r.status !== "failed"));
const added = host.page.children.filter(n => !existing.has(n) && n.getPluginData("resource-slot-id"));
assert.equal(added.length, 1); near(added[0].x, 5000 + 300 + 1242 + 200); near(added[0].y, 6000 + 700);
assert.equal(nested.parent, container); near(nested.x, 300); near(nested.y, 700);
console.log("PASS: 17 packaged layouts plus full 22-slot generation in an independent input-only document; zero template lookups; masks/copy/CTA; two Decor layers; intact multi-Hero reference transforms; XP Y=5; learned popup title offsets; source unchanged.");

// A batch without popups still captures once for its business bars.
let sampled=0;
const noPopup=await generateAll(source,['splash-640x960'],()=>{},{allowInputIssues:true,categoryMode:'business',
 resolvePopupTheme:async()=>{sampled++;return {mainHex:'#7030BB',deepHex:'#7030BB',secondaryHex:'#D6C9EC',mode:'auto',confidence:1,note:'fixture',candidates:[]};}});
assert.equal(sampled,1);
const bars=host.page.children.filter(n=>n.getPluginData('resource-layout-heading')&&n.getPluginData('marketing-generation-batch')===noPopup.batchId);
assert.equal(bars.length,1);assert.deepEqual(bars[0].fills[0].color,{r:112/255,g:48/255,b:187/255,a:1});
console.log('PASS: non-popup business generation captures the 10% theme once and paints category bars.');
