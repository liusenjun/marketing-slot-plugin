export const THEME_PALETTE = [
  { id: "blue", name: "浅蓝", hex: "#E3EFFF" },
  { id: "green", name: "浅绿", hex: "#EAF4E3" },
  { id: "orange", name: "浅橙", hex: "#FFE8D8" },
  { id: "yellow", name: "浅黄", hex: "#FFF3D7" },
  { id: "cyan", name: "浅青", hex: "#DEF4F3" },
  { id: "pink", name: "浅粉", hex: "#FFE8F1" },
  { id: "lime", name: "黄绿", hex: "#E9FCB8" },
] as const;
export type ThemeColorId = typeof THEME_PALETTE[number]["id"];
export type BackgroundRole = "theme-palette" | "white";
export interface ThemeColorDecision {
  id: ThemeColorId;
  mode: "auto" | "manual" | "fallback";
  confidence: number;
  note: string;
}
export const CARD_BACKGROUND_ROLES: Record<string, BackgroundRole> = {
  "home-pulldown-347x416": "theme-palette", "delivery-pulldown-346x416": "theme-palette",
  "home-pulldown-521x626-4": "theme-palette", "hitch-home-350x415": "theme-palette",
  "ride-main-a1-1065x162": "theme-palette", "pulldown-small-347x200": "white", "hitch-xp-710x150": "white",
  "home-super-710x180": "theme-palette", "delivery-bottom-710x160": "theme-palette",
  "qingju-cross-710x170": "theme-palette", "trip-xp-710x150": "theme-palette",
  "address-710x110": "theme-palette", "hitch-banner-690x180": "theme-palette",
  "qingju-cross-710x140": "theme-palette", "trip-super-1065x225": "theme-palette",
};
export function paletteColor(id: string) {
  const color = THEME_PALETTE.find(item => item.id === id);
  if (!color) throw Error("请选择七种规范背景色之一");
  return color;
}
export function colorFromHex(hex: string) {
  // Exact membership only. Legacy #FFE7F1/#FEE8F1 are deliberately NOT aliases.
  return THEME_PALETTE.find(item => item.hex === hex.toUpperCase());
}
export function rgbForPalette(id: string) {
  const hex = paletteColor(id).hex.slice(1);
  return { r: parseInt(hex.slice(0, 2), 16) / 255, g: parseInt(hex.slice(2, 4), 16) / 255,
    b: parseInt(hex.slice(4, 6), 16) / 255, a: 1 };
}
export function fallbackThemeColor(note = "背景色系不明确，可在生成后从七色中改选"): ThemeColorDecision {
  return { id: "pink", mode: "fallback", confidence: 0, note };
}

export function oklab(r: number, g: number, b: number) {
  const linear = (v: number) => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
  r = linear(r); g = linear(g); b = linear(b);
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b);
  const m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
  const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  return { l: .2104542553 * l + .793617785 * m - .0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + .4505937099 * s,
    b: .0259040371 * l + .7827717662 * m - .808675766 * s };
}
const directions = THEME_PALETTE.map(color => {
  const rgb = rgbForPalette(color.id), lab = oklab(rgb.r, rgb.g, rgb.b), c = Math.hypot(lab.a, lab.b);
  return { a: lab.a / c, b: lab.b / c };
});

// Compare perceptual hue with area-led, gently chroma-weighted votes. Darkness
// is not compared against the light palette, so dark blue can choose light blue.
export function recommendThemeColor(pixels: ArrayLike<number>): ThemeColorDecision {
  if (!pixels.length || pixels.length % 4 || pixels.length > 131072) throw Error("背景取样像素数据非法");
  const scores = THEME_PALETTE.map(() => 0);
  let colored = 0, opaque = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const rgba = [pixels[i], pixels[i + 1], pixels[i + 2], pixels[i + 3]];
    if (rgba.some(v => !Number.isInteger(v) || v < 0 || v > 255)) throw Error("背景取样像素数据非法");
    const alpha = rgba[3] / 255;
    if (alpha < .05) continue;
    opaque += alpha;
    const lab = oklab(rgba[0] / 255, rgba[1] / 255, rgba[2] / 255), c = Math.hypot(lab.a, lab.b);
    if (c < .012 || lab.l < .05 || lab.l > .995) continue;
    const weight = alpha * (.35 + .65 * Math.min(1, c / .08));
    colored += alpha;
    for (let j = 0; j < directions.length; j++) {
      const dot = Math.max(-1, Math.min(1, (lab.a * directions[j].a + lab.b * directions[j].b) / c));
      const angle = Math.acos(dot);
      scores[j] += weight * Math.exp(-(angle * angle) / (2 * .42 * .42));
    }
  }
  if (!opaque || colored / opaque < .03) return fallbackThemeColor();
  const ranked = scores.map((score, index) => ({ score, index })).sort((a, b) => b.score - a.score || a.index - b.index);
  const confidence = ranked[0].score ? (ranked[0].score - ranked[1].score) / ranked[0].score : 0;
  return { id: THEME_PALETTE[ranked[0].index].id, mode: "auto", confidence,
    note: confidence < .12 ? "背景存在接近的色系，可按需要从七色中改选" : "根据输入背景及大片铺底色彩层推荐" };
}
