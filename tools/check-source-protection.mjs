import assert from "node:assert/strict";
import { build } from "esbuild";
import { installHost, node, near, find } from "./helpers/asset-host.mjs";
async function load(entry) {
  const b = await build({ entryPoints: [entry], bundle: true, write: false, platform: "node", format: "esm" });
  return import(`data:text/javascript;base64,${Buffer.from(b.outputFiles[0].text).toString("base64")}`);
}
const { protectSource, recoverSelectedSource, worldTransform } = await load("src/core/source-protection.ts");
const { instantiateAsset, packagedLayout } = await load("src/core/packaged-assets.ts");
const host = installHost();
const input = node("input splash", 8000, 6000, 1242, 2688, { children: [node("input child", 0, 0, 100, 100)] });
host.page.appendChild(input); host.page.selection = [input];
const saved = JSON.stringify(input), guard = protectSource(input);
host.enableNativeSideEffects();
// Model the observed host command: setting mask while source is selected
// creates an automatic group containing the source, even for a new mask node.
const unsafe = globalThis.mg.createPen(); unsafe.isMask = true;
assert.notEqual(input.parent, host.page);
host.page.selection = [];
guard.restore();
assert.equal(input.parent, host.page); near(input.x, 8000); near(input.y, 6000);
host.page.selection = [input];
const output = await instantiateAsset(packagedLayout("popup-three-coupons-884x1178"), { diagnostics: [], sourceGuard: guard });
assert.equal(input.parent, host.page); assert.equal(JSON.stringify(input), saved);
assert.deepEqual(host.page.selection, [input]);
assert.ok(find(output, "@资源位固有-下层蒙版").isMask);
assert.ok(!host.page.children.some(n => n.name === "固定资源临时构建区"));
const broken = structuredClone(packagedLayout("popup-three-coupons-884x1178"));
let text;
function locate(n) { if (n.type === "TEXT") text = n; (n.children || []).forEach(locate); } locate(broken);
text.textStyles[0].textStyle.fontName = { family: "returns-false", style: "Absent" };
globalThis.mg.loadFontAsync = async () => false;
await assert.rejects(() => instantiateAsset(broken, { diagnostics: [], sourceGuard: guard }), /字体不可用/);
assert.deepEqual(host.page.selection, [input]); assert.equal(input.parent, host.page);
assert.equal(JSON.stringify(input), saved);

// Recovery is restricted to an exact MCP-verified chain. It cannot unwrap a
// legitimate differently named/identified mask group by heuristic.
const second = installHost();
const outer = node("蒙版组 12", 3000, 4000, 1242, 2688, { type: "GROUP", id: "outer" }); second.page.appendChild(outer);
const middle = node("蒙版组 13", 0, 0, 1242, 2688, { type: "GROUP", id: "middle" }); outer.appendChild(middle);
const damaged = node("source", 0, 0, 1242, 2688, { id: "damaged", isMask: true, isVisible: false,
  children: [node("original art", 10, 20, 100, 200)] }); middle.appendChild(damaged);
const expectedWorld = worldTransform(damaged), contents = JSON.stringify(damaged.children);
second.page.selection = [damaged];
assert.equal(recoverSelectedSource({ sourceId: "damaged", ancestorIds: ["unrelated", "outer"], width: 1242, height: 2688 }), false);
assert.equal(damaged.parent, middle);
assert.equal(recoverSelectedSource({ sourceId: "damaged", ancestorIds: ["middle", "outer"], width: 1242, height: 2688 }), true);
assert.equal(damaged.parent, second.page); assert.deepEqual(damaged.relativeTransform, expectedWorld);
assert.equal(damaged.isMask, false); assert.equal(damaged.isVisible, true);
assert.equal(JSON.stringify(damaged.children), contents); assert.ok(outer.removed && middle.removed);
console.log("PASS: mask command selection effects isolated; original source structure/position/selection preserved on success and font failure; false font loads rejected; exact-chain recovery preserves original artwork/world position.");
