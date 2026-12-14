import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { build } from "esbuild";
import { installHost, near, visit } from "./helpers/asset-host.mjs";
const data = JSON.parse(readFileSync("assets/packaged/fixed-bundle.json", "utf8"));
const original = JSON.stringify(data);
assert.equal(data.schemaVersion, 1); assert.equal(Object.keys(data.layouts).length, 20);
assert.equal(Object.keys(data.modules).length, 1); assert.ok(Object.keys(data.images).length > 0);
async function load(entry, nonce = '') {
  const b = await build({ entryPoints: [entry], bundle: true, write: false, platform: "node", format: "esm" });
  return import(`data:text/javascript;base64,${Buffer.from(b.outputFiles[0].text + `\n// ${nonce}`).toString("base64")}`);
}
const host = installHost();
const storage = new Map();
globalThis.mg.clientStorage = {
  getAsync: async key => storage.get(key),
  setAsync: async (key, value) => { storage.set(key, value); },
};
globalThis.mg.getImageByHref = href => {
  if (href === 'wrong-bytes') return { href, getBytesAsync: async () => new Uint8Array(112179) };
  const saved = host.images.find(image => image.href === href);
  return saved ? { href, getBytesAsync: async () => new Uint8Array(saved.bytes) } : null;
};
const createImage = globalThis.mg.createImage;
globalThis.mg.createImage = async bytes => {
  await new Promise(resolve => setTimeout(resolve, 20));
  return createImage(bytes);
};
// Host measurement observed in the r28 native probe. Point text can measure
// 182px while its captured frame was 185px; its fixed parent must stay intact.
const createText=globalThis.mg.createText;
globalThis.mg.createText=()=>{
  const n=createText(), descriptor=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(n),'textAutoResize');
  Object.defineProperty(n,'textAutoResize',{get(){return descriptor.get.call(this);},set(value){
    descriptor.set.call(this,value);
    if(value==='WIDTH_AND_HEIGHT'&&this.fontName?.family==='Alimama FangYuanTi VF') {this._width=182;this._height=32;}
    // Exercise a host remeasurement distinct from the saved width; do not reset it.
    if(value==='WIDTH_AND_HEIGHT'&&this.characters==='送心意 就是快') {this._width=329;this._height=60;}
  }});return n;
};
// Node normally supplies atob, which hid the real sandbox failure in r24.
globalThis.atob = undefined;
const { instantiateAsset, packagedLayout, packagedModule } = await load("src/core/packaged-assets.ts");
let nodes = 0, labels = 0, paths = 0, masks = 0;
const ctx = { diagnostics: [] };
host.enableNativeSideEffects();
function compare(expected, actual) {
  nodes++;
  const pointText=expected.type==='TEXT'&&expected.props.textAutoResize==='WIDTH_AND_HEIGHT'&&expected.textStyles.some(s=>/\bVF\b/.test(s.textStyle.fontName.family));
  const explicitPoint=expected.textSizing==='native-single-line';
  near(actual.width, explicitPoint?329:pointText?182:expected.width); near(actual.height, expected.height);
  assert.equal(actual.name, expected.name);
  assert.deepEqual(actual.relativeTransform, expected.transform);
  for (const [key, value] of Object.entries(expected.props)) {
    if (["characters", "textAutoResize", "flexMode", "mainAxisSizingMode", "crossAxisSizingMode"].includes(key)) continue;
    if (["isMaskOutline", "isMaskVisible"].includes(key) && expected.props.isMask !== true) continue;
    if (["fills", "strokes"].includes(key)) {
      const paints = structuredClone(value);
      for (const paint of paints) if (paint.type === "IMAGE") paint.imageRef = actual[key][paints.indexOf(paint)].imageRef;
      assert.deepEqual(actual[key], paints);
      assert.ok(!JSON.stringify(actual[key]).includes("embedded:"));
    } else assert.deepEqual(actual[key], value, `${expected.name}: ${key}`);
  }
  if (expected.svg) {
    assert.equal(actual.children[0].svg, expected.svg);
    assert.deepEqual(actual.children[0].relativeTransform, expected.svgPlacement.transform);
    return;
  }
  if (expected.type === "TEXT") {
    labels++; assert.equal(actual.type, "TEXT"); assert.equal(actual.characters, expected.props.characters);
    assert.equal(actual.textAutoResize, pointText||explicitPoint?"WIDTH_AND_HEIGHT":"NONE", "opted-in and variable-font point text retain native sizing; other fixed text keeps its box");
    assert.equal(actual.rangedFills.length, expected.textStyles.filter(s => s.start !== s.end).length,
      "node-level fills must not erase ranged text paints");
    expected.textStyles.forEach((segment, index) => {
      assert.deepEqual(actual.fontRanges[index].font, segment.textStyle.fontName);
      near(actual.sizeRanges[index].size, segment.textStyle.fontSize);
      assert.deepEqual(actual.rangedFills[index].fills, segment.fills);
    });
  }
  if (expected.penPaths) { paths++; assert.deepEqual(actual.penPaths, expected.penPaths); }
  if (expected.props.isMask) masks++;
  assert.equal(actual.children.length, (expected.children || []).length);
  (expected.children || []).forEach((child, i) => compare(child, actual.children[i]));
}
for (const source of [...Object.entries(data.layouts).filter(([id])=>!id.startsWith("delivery-coupon-popup-")).map(([,layout])=>layout), ...Object.values(data.modules).map(m => m.root)]) {
  const output = await instantiateAsset(source, ctx); compare(source, output);
}
assert.equal(nodes, 237); assert.equal(labels, 58); assert.equal(paths, 16); assert.ok(masks >= 10);
assert.equal(host.images.length, 1, "embedded image bytes are reused in the same document");
assert.equal(ctx.imageTimings.filter(t => t.phase === 'decode').length, 1, 'first image is decoded once');
assert.equal(ctx.imageTimings.filter(t => t.phase === 'create').length, 1, 'first image is created once');
assert.ok(ctx.imageTimings.find(t => t.phase === 'create').elapsedMs >= 15, 'create timing includes host promise latency');
assert.equal(ctx.imageTimings.filter(t => t.phase === 'fill').length, 6, 'both popups record all six image fills');
assert.ok(ctx.imageTimings.every(t => t.assetKey === 'image-1' && Number.isFinite(t.elapsedMs) && t.elapsedMs >= 0));
assert.equal(host.svgImports.length, 9, "boolean artwork and CTA highlight are embedded editable SVGs");
const highlight=data.modules["wechat-claim-order"].root.children.find(n=>n.name==="矩形 2399");
assert.ok(highlight?.svg?.includes('viewBox="0 0 185 28"'));
assert.deepEqual(highlight.svgPlacement.transform,[[1,0,-4],[0,1,-4]]);
assert.ok(host.fonts.every(font => !!font.family && !!font.style));
assert.equal(storage.size, 1, 'created image reference is saved for a later plugin run');
const restarted = await load("src/core/packaged-assets.ts", 'restart');
const restartCtx = { diagnostics: [] };
await restarted.instantiateAsset(restarted.packagedLayout("popup-three-coupons-884x1178"), restartCtx);
assert.equal(host.images.length, 1, 'same-document plugin restart reuses validated image href');
assert.equal(restartCtx.imageTimings.filter(t => t.phase === 'create').length, 0);
assert.equal(restartCtx.imageTimings.filter(t => t.phase === 'validate').length, 1);
assert.equal(restartCtx.imageTimings.filter(t => t.phase === 'fill').length, 3);
storage.clear();
const priorPopup = host.page.children.find(n => n.name === data.layouts['popup-three-coupons-884x1178'].name);
priorPopup.setPluginData('packaged-layout-key', 'popup-three-coupons-884x1178');
const scanned = await load("src/core/packaged-assets.ts", 'scan-prior-output');
const scanCtx = { diagnostics: [] };
await scanned.instantiateAsset(scanned.packagedLayout("popup-three-coupons-884x1178"), scanCtx);
assert.equal(host.images.length, 1, 'older generated output seeds the cache without another createImage');
assert.equal(scanCtx.imageTimings.filter(t => t.phase === 'create').length, 0);
assert.equal(storage.size, 1, 'verified output href is saved for later runs');
priorPopup.setPluginData('packaged-layout-key', '');
const cacheKey = [...storage.keys()][0];
storage.set(cacheKey, { href: 'wrong-bytes', byteLength: 112179 });
const stale = await load("src/core/packaged-assets.ts", 'stale');
await stale.instantiateAsset(stale.packagedLayout("popup-three-coupons-884x1178"), { diagnostics: [] });
assert.equal(host.images.length, 2, 'mismatched cached bytes fall back to a new image');
assert.notEqual(storage.get(cacheKey).href, 'wrong-bytes', 'fallback replaces the stale cache entry');
const imageBefore = host.images.length;
globalThis.mg.document.id = "foreign-document-B";
await instantiateAsset(packagedLayout("popup-three-coupons-884x1178"), ctx);
assert.equal(host.images.length, imageBefore + 1, "new document needs its own image reference");
assert.equal(JSON.stringify(data), original);
assert.throws(() => packagedLayout("missing"), /内置布局缺失/);
assert.throws(() => packagedModule("missing"), /内置固定模组缺失/);
const invalid = structuredClone(data.modules["wechat-claim-order"].root);
invalid.props.fills = [{ type: "IMAGE", imageRef: "old-document-image" }];
await assert.rejects(() => instantiateAsset(invalid, ctx), /外部设计文件/);
// A different unavailable font must fail clearly, without silent substitution.
const missingFont = structuredClone(Object.values(data.layouts)[0]);
let text;
function locate(n) { if (n.type === "TEXT") text = n; (n.children || []).forEach(locate); }
locate(missingFont); text.textStyles[0].textStyle.fontName = { family: "unavailable-font", style: "Unknown" };
globalThis.mg.loadFontAsync = async () => { throw Error("font absent"); };
await assert.rejects(() => instantiateAsset(missingFont, ctx), /固定文案所需字体不可用/);
console.log(`PASS: captured ${nodes} editable nodes/${labels} labels/${paths} paths, original paints/effects/layouts/masks; bundled images and SVG; per-document image references; no template/style/component lookup.`);
