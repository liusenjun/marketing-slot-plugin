import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const code = readFileSync("dist/main.js", "utf8");
let opened = 0;
let allowAssetParse = false;
const guard = { ...JSON, parse(value) {
  if (!allowAssetParse) assert.ok(String(value).length < 100_000, "fixed assets must remain lazy until generation");
  return JSON.parse(value);
} };
const mg = { showUI() { opened++; }, ui: {}, notify() {} };
assert.ok(code.endsWith("})();\n"));
const testCode = code.slice(0, -6) + "globalThis.__packagedLayoutForTest=packagedLayout;})();\n";
const context = { mg, __html__: "", JSON: guard, setTimeout, clearTimeout };
vm.runInNewContext(testCode, context, { timeout: 2000 });
assert.equal(opened, 1, "the production script must open its panel before reading project data");
assert.equal(typeof mg.ui.onmessage, "function", "the UI handler must be installed after the panel opens");
allowAssetParse = true;
assert.equal(context.__packagedLayoutForTest("popup-three-coupons-884x1178").width, 884,
  "the shipped decompressor must restore fixed layouts on demand");
console.log("PASS: production main opens the panel without parsing fixed assets or reading the canvas; bundled assets inflate on demand.");
