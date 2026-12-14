import assert from "node:assert/strict";
import { build } from "esbuild";
import { installHost, node, find, near } from "./helpers/asset-host.mjs";
async function load(entry) {
  const result = await build({ entryPoints: [entry], bundle: true, write: false, platform: "node", format: "esm" });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);
}
const { registeredRules } = await load("src/rules/index.ts");
const { buildNode } = await load("src/core/node-builder.ts");
const { parseSource } = await load("src/core/source-parser.ts");
installHost();
// Height measurements independent of the production rule module. The small
// screenshot card intentionally uses its visible region as a calibration proxy.
const heights = [762, 351.09, 194.77, 194.77, 293.29, 90, 119, 194.77,
  241.55, 253, 138, 130, 123.22, 127.41, 80.98, 130.23, 130.23, 225, 386, 133, 312];
const ids = ["splash-1242x2208", "splash-640x960", "home-pulldown-347x416", "delivery-pulldown-346x416",
  "home-pulldown-521x626-4", "pulldown-small-347x200", "hitch-xp-710x150", "hitch-home-350x415",
  "popup-three-coupons-884x1178", "ride-post-trip-popup-884x1178", "home-super-710x180",
  "delivery-bottom-710x160", "qingju-cross-710x170", "trip-xp-710x150", "address-710x110",
  "hitch-banner-690x180", "qingju-cross-710x140", "trip-super-1065x225", "top-banner-1125x840",
  "wechat-share-left-right-420x336", "h5-header-left-right-750x587"];
const source = node("source", 5100, -800, 1242, 2688, { children: [
  node("@bg", 0, 0, 1242, 2305), node("@title", 0, 405, 1242, 373),
  node("@logo", 200, 190, 858, 64), node("@slot-bottom-ui", 0, 1610, 1242, 695),
  node("@slot-bottom-safe-area", 0, 2305, 1242, 383),
  node("@hero", 0, 0, 1242, 2305, { children: [node("reference subject", 52, 1185, 1143, 795,
    { type: "RECTANGLE", fills: [{ type: "IMAGE", imageRef: "input-subject" }] })] }),
] });
async function outputFor(rule, source) {
  const before = JSON.stringify(source);
  const ctx = await parseSource(source);
  const out = await buildNode(rule.build(ctx), ctx);
  assert.equal(JSON.stringify(source), before, "input is immutable");
  return { out, subject: find(out, "reference subject"), hero: find(out, "@hero") };
}
let count = 0;
for (const rule of registeredRules) {
  if (rule.id === "ride-main-a1-1065x162") {
    assert.equal((await outputFor(rule, source)).hero, undefined); continue;
  }
  const index = ids.indexOf(rule.id); assert.ok(index >= 0, rule.id);
  const k = heights[index] / 795;
  const base = await outputFor(rule, source);
  near(base.subject.width, 1143 * k); near(base.subject.height, 795 * k);
  const world = base.subject.absoluteTransform;
  const mirror = rule.build(await parseSource(source)).mirrorHero ? -1 : 1;
  near(world[0][0], mirror); near(world[1][1], 1);
  // Moving the whole input on the page does not change internal composition.
  const relocated = source.clone(); relocated.x += 4000; relocated.y -= 700;
  const same = await outputFor(rule, relocated);
  assert.deepEqual(same.subject.absoluteTransform, world);
  for (const mode of ["child", "hero-frame", "nested-parent"]) {
    const moved = source.clone(), hero = find(moved, "@hero");
    if (mode === "child") { hero.children[0].x += 120; hero.children[0].y -= 80; }
    if (mode === "hero-frame") { hero.x += 120; hero.y -= 80; }
    if (mode === "nested-parent") {
      const wrapper = node("source nesting", 120, -80, 1242, 2305);
      moved.appendChild(wrapper); wrapper.appendChild(hero);
    }
    const shifted = await outputFor(rule, moved);
    const t = shifted.subject.absoluteTransform;
    near(t[0][2] - world[0][2], mirror * 120 * k);
    near(t[1][2] - world[1][2], -80 * k);
    near(shifted.subject.width, base.subject.width);
  }
  // Size/aspect changes cannot trigger any extra contain/cover reduction.
  for (const [w, h] of [[2400, 600], [400, 1900]]) {
    const varied = source.clone(), subject = find(varied, "reference subject");
    subject.width = w; subject.height = h;
    const resized = await outputFor(rule, varied);
    near(resized.subject.width, w * k); near(resized.subject.height, h * k);
    assert.deepEqual(resized.subject.absoluteTransform, world, "size must not recenter or bottom-align");
  }
  // A rotated source Hero keeps the same source-space affine mapping.
  const rotated = source.clone();
  find(rotated, "@hero").relativeTransform = [[0, -1, 300], [1, 0, -200]];
  const turned = await outputFor(rule, rotated);
  const rt = turned.subject.absoluteTransform;
  near(rt[0][0], 0); near(rt[0][1], -mirror); near(rt[1][0], 1); near(rt[1][1], 0);
  near(rt[0][2] - world[0][2], mirror * ((300 - 1185) - 52) * k);
  near(rt[1][2] - world[1][2], ((52 - 200) - 1185) * k);
  count++;
}
assert.equal(count, 21);
console.log("PASS: all 21 Hero slots use fixed reference scales, source-space displacement, mirror-aware translation, nested/rotated source transforms, and invariant placement across aspect ratios; no-Hero slot and source remain unchanged.");
