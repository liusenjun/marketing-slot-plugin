import assert from "node:assert/strict";
import { build } from "esbuild";
const code = await build({ entryPoints: ["src/dev/capture-fixed-assets.ts"], bundle: true, write: false, platform: "node", format: "esm" });
const { captureFixedAssets } = await import(`data:text/javascript;base64,${Buffer.from(code.outputFiles[0].text).toString("base64")}`);
const node = (name, type = "FRAME", children = [], extra = {}) => ({ name, type, children, width: 197, height: 58,
  x: 0, y: 0, relativeTransform: [[1, 0, 0], [0, 1, 0]], fills: [], ...extra });
const gradient = { type: "GRADIENT_LINEAR", transform: [[.1, .9, 0], [-1, 0, 1]],
  gradientHandlePositions: [{ x: .4, y: 0 }, { x: .7, y: 1 }], gradientStops: [{ position: 0, color: { r: 1, g: .12345678, b: .2, a: 1 } }] };
const label = node("editable", "TEXT", [], { characters: "领券下单", textAutoResize: "WIDTH_AND_HEIGHT",
  textStyles: [{ start: 0, end: 4, textStyle: { fontName: { family: "MFYuanHei", style: "常规体" }, fontSize: 29.523456,
    letterSpacing: { unit: "PIXELS", value: 2.9523456 }, lineHeight: { unit: "PIXELS", value: 29.523456 } }, fills: [gradient] }],
  listStyles: [], textAlignHorizontal: "CENTER", textAlignVertical: "CENTER" });
const highlight = node("editable highlight", "PEN", [], { penPaths: { windingRule: "NONZERO", data: "M0 0 L10 0 L10 10 Z" } });
const cta = node("@cta", "FRAME", [label, highlight], { fills: [gradient], cornerRadius: 33.6323456,
  flexMode: "VERTICAL", paddingLeft: 41, effects: [{ type: "INNER_SHADOW", radius: .823456 }] });
const theme = name => node(name, "FRAME", [node("do not embed theme artwork", "RECTANGLE", [], { fills: [{ type: "IMAGE", imageRef: "theme-image" }] })]);
const ids = ["126:5955", "126:5975", "126:5995", "126:6263", "126:6405", "126:6428", "126:6449", "126:5613", "126:5784"];
const byId = new Map(ids.map((id, i) => [id, node(`layout ${i}`, "FRAME", [theme("@hero"), ...(i >= 7 ? [theme("@title"), theme("@bg"), theme("@logo")] : [label]),
  node("fixed image", "RECTANGLE", [], { fills: [{ type: "IMAGE", imageRef: "fixed-image" }] }), highlight], { id })]));
byId.set("126:5195", node("微信", "FRAME", [cta]));
const before = JSON.stringify([...byId.values()]);
globalThis.mg = { getNodeById: id => byId.get(id), getImageByHref(href) {
  assert.equal(href, "fixed-image", "source theme images must never be captured");
  return { getBytesAsync: async () => new Uint8Array([0, 1, 128, 255, 240]) };
} };
const data = await captureFixedAssets(() => {});
assert.equal(Object.keys(data.layouts).length, 9);
assert.equal(Object.keys(data.images).length, 1);
assert.equal(data.images["image-1"], Buffer.from([0, 1, 128, 255, 240]).toString("base64"));
assert.equal(JSON.stringify([...byId.values()]), before);
assert.deepEqual(data.modules["wechat-claim-order"].bounds, { x: 0, y: 0, w: 197, h: 58 });
assert.deepEqual(data.modules["wechat-claim-order"].root.props.fills, cta.fills);
assert.deepEqual(data.modules["wechat-claim-order"].root.children[0].textStyles, label.textStyles);
assert.deepEqual(data.modules["wechat-claim-order"].root.children[1].penPaths, [highlight.penPaths]);
assert.ok(!JSON.stringify(data).includes("theme-image"));
assert.ok(!JSON.stringify(data).includes("126:"));
console.log("PASS: read-only native asset capture; theme placeholders excluded; full-precision paints/text/vector paths; embedded image bytes; source IDs absent from production bundle.");
