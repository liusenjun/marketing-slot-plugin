import { fixedAssets, vectorAssets } from "./assets.generated";
import type { ImageRef } from "./types";

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const base64Values = new Int16Array(128).fill(-1);
for (let i = 0; i < alphabet.length; i++) base64Values[alphabet.charCodeAt(i)] = i;

// The plugin sandbox has no browser globals or Node Buffer. Decode bytes with
// ECMAScript primitives, including unpadded input and formatting whitespace.
export function base64ToBytes(b64: string): Uint8Array {
  const input = b64.replace(/\s/g, "");
  const padding = input.endsWith("==") ? 2 : input.endsWith("=") ? 1 : 0;
  const length = input.length - padding;
  if (input.length % 4 === 1 || (padding > 0 && input.length % 4 !== 0) ||
      (padding === 1 && length % 4 !== 3) || (padding === 2 && length % 4 !== 2)) {
    throw Error("内置资源Base64长度或填充非法");
  }
  const bytes = new Uint8Array(Math.floor(length * 6 / 8));
  let bits = 0, value = 0, offset = 0;
  for (let i = 0; i < length; i++) {
    const code = input.charCodeAt(i);
    const digit = code < base64Values.length ? base64Values[code] : -1;
    if (digit < 0) throw Error("内置资源Base64包含非法字符");
    value = (value << 6) | digit;
    bits += 6;
    if (bits >= 8) { bits -= 8; bytes[offset++] = (value >> bits) & 255; }
    value &= (1 << bits) - 1;
  }
  if (bits && value !== 0) throw Error("内置资源Base64末尾位非法");
  return bytes;
}

export function utf8ToString(bytes: Uint8Array): string {
  const parts: string[] = [];
  for (let i = 0; i < bytes.length;) {
    const first = bytes[i++];
    if (first < 128) { parts.push(String.fromCharCode(first)); continue; }
    const count = first >= 0xc2 && first <= 0xdf ? 1 : first >= 0xe0 && first <= 0xef ? 2 : first >= 0xf0 && first <= 0xf4 ? 3 : -1;
    if (count < 0 || i + count > bytes.length) throw Error("内置矢量UTF-8编码非法");
    let code = first & (0x7f >> (count + 1));
    for (let j = 0; j < count; j++) {
      const next = bytes[i++];
      if ((next & 0xc0) !== 0x80) throw Error("内置矢量UTF-8编码非法");
      code = (code << 6) | (next & 0x3f);
    }
    if (code < [0, 0x80, 0x800, 0x10000][count] || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) throw Error("内置矢量UTF-8码点非法");
    if (code <= 0xffff) parts.push(String.fromCharCode(code));
    else { code -= 0x10000; parts.push(String.fromCharCode(0xd800 | (code >> 10), 0xdc00 | (code & 0x3ff))); }
  }
  return parts.join("");
}

// Get a fixed bitmap asset (PNG) as bytes.
export function getFixedBitmap(key: string): Uint8Array | null {
  const b64 = fixedAssets[key];
  return b64 ? base64ToBytes(b64) : null;
}

// Get a fixed vector asset (SVG) as a string.
export function getFixedVector(key: string): string | null {
  const b64 = vectorAssets[key];
  if (!b64) return null;
  return utf8ToString(base64ToBytes(b64));
}

// Build an ImageRef from a fixed bitmap key.
export function fixedImageRef(key: string, width: number, height: number): ImageRef {
  return { base64: fixedAssets[key], width, height };
}
