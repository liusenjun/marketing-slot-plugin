import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { build } from "esbuild";
const built = await build({ entryPoints: ["src/core/asset-loader.ts"], bundle: true, write: false, platform: "neutral", format: "cjs" });
const context = vm.createContext({ module: { exports: {} }, exports: {} });
assert.equal(vm.runInContext("typeof atob + '/' + typeof Buffer + '/' + typeof TextDecoder", context), "undefined/undefined/undefined");
vm.runInContext(built.outputFiles[0].text, context);
const { base64ToBytes, utf8ToString, getFixedVector, getFixedBitmap } = context.module.exports;
for (const length of [0, 1, 2, 3, 4, 5, 256, 4097, 65537]) {
  const bytes = Buffer.from(Array.from({ length }, (_, i) => (i * 113 + i % 17) & 255));
  const encoded = bytes.toString("base64");
  for (const value of [encoded, encoded.replace(/=+$/, ""), encoded.replace(/.{1,37}/g, "$&\n")]) {
    assert.deepEqual([...base64ToBytes(value)], [...bytes]);
  }
}
for (const invalid of ["A", "=", "====", "a===" , "AA=A", "@@@@", "Zh=="]) assert.throws(() => base64ToBytes(invalid));
for (const text of ["", "ASCII", "领券下单，七夕送心意", "🚗🎫𠮷", "<svg><title>内置矢量</title></svg>"]) {
  assert.equal(utf8ToString(base64ToBytes(Buffer.from(text).toString("base64"))), text);
}
for (const invalid of [[0xff], [0xc0, 0x80], [0xe0, 0x80, 0x80], [0xed, 0xa0, 0x80], [0xf4, 0x90, 0x80, 0x80], [0xc2]]) {
  assert.throws(() => utf8ToString(new Uint8Array(invalid)));
}
const bundle = JSON.parse(readFileSync("assets/packaged/fixed-bundle.json", "utf8"));
for (const encoded of Object.values(bundle.images)) assert.deepEqual([...base64ToBytes(encoded)], [...Buffer.from(encoded, "base64")]);
assert.ok(getFixedBitmap("logo-mark.png")?.length || getFixedBitmap("logo-mark")?.length);
const vector = getFixedVector("ling-kuaisong");
assert.ok(vector?.includes("<svg"));
console.log("PASS: real embedded PNG bytes and vector UTF-8 decode without atob/Buffer/TextDecoder; all byte values, padding, whitespace, large payloads and invalid data.");
