import { oklab } from "./theme-palette";
import { linearGradientPaint } from "./gradient-paint";

export const COUPON_POPUP_IDS = ["delivery-coupon-popup-1", "delivery-coupon-popup-2", "delivery-coupon-popup-3"];
export const POPUP_IDS = [...COUPON_POPUP_IDS, "popup-three-coupons-884x1178", "ride-post-trip-popup-884x1178"];
export interface PopupThemeDecision {
  mainHex: string;
  deepHex: string;
  secondaryHex: string;
  mode: "auto" | "manual" | "fallback";
  confidence: number;
  note: string;
  candidates: string[];
  lowColorCoverage?: boolean;
  atmosphereWeight?: number;
}
const clamp = (x: number, low = 0, high = 1) => Math.min(high, Math.max(low, x));
export function normalizeHex(hex: string): string {
  if (typeof hex !== "string" || !/^#[0-9a-f]{6}$/i.test(hex.trim())) throw Error("请输入六位主题色，如 #8B5CF6");
  return hex.trim().toUpperCase();
}
export function popupRgb(hex: string) {
  const value = normalizeHex(hex).slice(1);
  return { r: parseInt(value.slice(0, 2), 16) / 255, g: parseInt(value.slice(2, 4), 16) / 255,
    b: parseInt(value.slice(4, 6), 16) / 255, a: 1 };
}
function toHex(rgb: number[]): string {
  return "#" + rgb.map(x => Math.round(clamp(x) * 255).toString(16).padStart(2, "0")).join("").toUpperCase();
}
// Oklab inverse matrices: https://bottosson.github.io/posts/oklab/ (public domain).
// Fit chroma into sRGB at fixed perceptual lightness/hue, rather than clipping
// channels independently and shifting the chosen theme hue.
function linearFromLch(L: number, c: number, hue: number): number[] {
  const a = c * Math.cos(hue), b = c * Math.sin(hue);
  const l = (L + .3963377774 * a + .2158037573 * b) ** 3;
  const m = (L - .1055613458 * a - .0638541728 * b) ** 3;
  const s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s,
    -.0041960863 * l - .7034186147 * m + 1.707614701 * s];
}
const inGamut = (rgb: number[]) => rgb.every(x => Number.isFinite(x) && x >= -1e-8 && x <= 1.00000001);
function maximumChroma(lightness: number, hue: number): number {
  let lo = 0, hi = .5;
  for (let i = 0; i < 22; i++) {
    const mid = (lo + hi) / 2;
    if (inGamut(linearFromLch(lightness, mid, hue))) lo = mid; else hi = mid;
  }
  return lo;
}
function fromLch(lightness: number, chroma: number, hue: number): string {
  let c = chroma;
  if (!inGamut(linearFromLch(lightness, c, hue))) c = Math.min(c, maximumChroma(lightness, hue));
  return toHex(linearFromLch(lightness, c, hue).map(x => x <= .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055));
}
// The selected color IS the 10% stop. Only the softer 50% stop is derived.
function levelsFromTop(mainHex: string): Pick<PopupThemeDecision, "mainHex" | "deepHex" | "secondaryHex"> {
  mainHex = normalizeHex(mainHex);
  const rgb = popupRgb(mainHex), lab = oklab(rgb.r, rgb.g, rgb.b);
  const c = Math.hypot(lab.a, lab.b), hue = Math.atan2(lab.b, lab.a);
  if (lab.l >= .995) return { mainHex, deepHex: mainHex, secondaryHex: "#FFFFFF" };
  const preferred = clamp(lab.l + .16, .86, .97);
  const minimum = Math.min(.995, lab.l + Math.min(.06, (1 - lab.l) / 2));
  let middleL = Math.max(minimum, preferred);
  // Keep the transition bright while retaining ~40-60% of the top chroma
  // where sRGB permits it. A very pale user choice may need less chroma.
  while (c > .001 && middleL - .005 >= minimum && maximumChroma(middleL, hue) < c * .4) middleL -= .005;
  return { mainHex, deepHex: mainHex, secondaryHex: fromLch(middleL, c * .5, hue) };
}
export function derivePopupTheme(mainHex: string): Pick<PopupThemeDecision, "mainHex" | "deepHex" | "secondaryHex"> {
  const rgb = popupRgb(mainHex), lab = oklab(rgb.r, rgb.g, rgb.b);
  if (Math.hypot(lab.a, lab.b) < .015) return { mainHex: "#7A7A7A", deepHex: "#7A7A7A", secondaryHex: "#D6D6D6" };
  const hue = Math.atan2(lab.b, lab.a), preferred = clamp(lab.l, .55, .90);
  let bestL = preferred, bestC = 0, bestScore = -Infinity;
  // Choose a bright lightness with strong available chroma for THIS hue.
  // Yellow/green can stay brighter than blue/purple without per-theme presets.
  for (let i = 0; i <= 70; i++) {
    const L = .55 + i * .005, available = maximumChroma(L, hue);
    const score = available * (1 - .1 * Math.abs(L - preferred) / .35);
    if (score > bestScore) { bestL = L; bestC = available; bestScore = score; }
  }
  return levelsFromTop(fromLch(bestL, bestC * .88, hue));
}
export function fallbackPopupTheme(note = "未提取到明显主题色，暂用中性渐变；可在生成后修改主题色"): PopupThemeDecision {
  return { mainHex: "#7A7A7A", deepHex: "#7A7A7A", secondaryHex: "#D6D6D6", mode: "fallback", confidence: 0, note, candidates: [] };
}
export function manualPopupTheme(hex: string): PopupThemeDecision {
  return { ...levelsFromTop(hex), mode: "manual", confidence: 1, note: "所选颜色直接用于10%色标，50%过渡色自动派生", candidates: [] };
}
export function popupGradientStops(theme: PopupThemeDecision) {
  return [
    { position: .1, color: popupRgb(theme.deepHex) },
    { position: .5, color: popupRgb(theme.secondaryHex) },
    { position: 1, color: { r: 1, g: 1, b: 1, a: 1 } },
  ];
}
export function popupGradient(theme: PopupThemeDecision) {
  return linearGradientPaint(popupGradientStops(theme), 180);
}
function angleDistance(a: number, b: number): number { return Math.acos(clamp(Math.cos(a - b), -1, 1)); }

// Area-led circular hue clusters. Never take the darkest individual pixel;
// two stops derive from one dominant color family. Hero/logo/text are excluded
// by the sampler, not by semantic image recognition.
function readColorSamples(pixels: ArrayLike<number>) {
  if (pixels.length % 4 || pixels.length > 131072) throw Error("弹窗背景取样像素数据非法");
  const samples: { l: number; c: number; h: number; w: number }[] = [];
  let opaque = 0, colored = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const v = [pixels[i], pixels[i + 1], pixels[i + 2], pixels[i + 3]];
    if (v.some(n => !Number.isInteger(n) || n < 0 || n > 255)) throw Error("弹窗背景取样像素数据非法");
    const alpha = v[3] / 255;
    if (alpha < .05) continue;
    opaque += alpha;
    const lab = oklab(v[0] / 255, v[1] / 255, v[2] / 255), c = Math.hypot(lab.a, lab.b);
    if (c < .015 || lab.l < .08 || lab.l > .985) continue;
    colored += alpha;
    samples.push({ l: lab.l, c, h: Math.atan2(lab.b, lab.a), w: alpha * (.4 + .6 * Math.min(1, c / .10)) });
  }
  return { samples, opaque, colored, count: pixels.length / 4 };
}

export function recommendPopupTheme(pixels: ArrayLike<number>, atmospherePixels?: ArrayLike<number>): PopupThemeDecision {
  if (!pixels.length && !atmospherePixels?.length) throw Error("弹窗背景取样像素数据非法");
  const background = readColorSamples(pixels), atmosphere = readColorSamples(atmospherePixels || []);
  // Both thumbnails cover the SAME whole source region. Effective coverage
  // includes alpha, so empty bounds/transparent tails cannot earn extra votes.
  const bgCoverage = background.colored / Math.max(1, background.count);
  const decorCoverage = atmosphere.colored / Math.max(1, atmosphere.count);
  const useAtmosphere = decorCoverage >= .02 && atmosphere.samples.length > 0;
  const bgMass = background.samples.reduce((sum, p) => sum + p.w, 0);
  const decorMass = atmosphere.samples.reduce((sum, p) => sum + p.w, 0);
  const bgStrength = useAtmosphere ? .3 * Math.min(1, bgCoverage / .12) : 1;
  const decorStrength = useAtmosphere ? .7 * Math.min(1, decorCoverage / .12) : 0;
  const total = (bgMass ? bgStrength : 0) + (decorMass ? decorStrength : 0);
  if (!total) return fallbackPopupTheme();
  const atmosphereWeight = decorMass ? decorStrength / total : 0;
  const backgroundWeight = bgMass ? bgStrength / total : 0;
  const samples = [
    ...background.samples.map(p => ({ ...p, w: p.w * backgroundWeight / Math.max(bgMass, 1e-10) })),
    ...(useAtmosphere ? atmosphere.samples.map(p => ({ ...p, w: p.w * atmosphereWeight / Math.max(decorMass, 1e-10) })) : []),
  ].filter(p => p.w > 0);
  const colorCoverage = useAtmosphere ? bgCoverage * backgroundWeight + decorCoverage * atmosphereWeight :
    background.colored / Math.max(background.opaque, 1e-10);
  if (!samples.length || colorCoverage < .005) return fallbackPopupTheme();
  const bins = Array.from({ length: 36 }, (_, index) => {
    const h = index / 36 * Math.PI * 2;
    const score = samples.reduce((sum, p) => sum + p.w * Math.exp(-.5 * (angleDistance(h, p.h) / .30) ** 2), 0);
    return { h, score, index };
  }).sort((a, b) => b.score - a.score || a.index - b.index);
  const first = bins[0], second = bins.find(b => angleDistance(b.h, first.h) >= Math.PI / 4)!;
  const hueConfidence = clamp((first.score - second.score) / first.score);
  const center = (h: number) => {
    const nearby = samples.filter(p => angleDistance(h, p.h) <= .65);
    const members = nearby.length ? nearby : samples;
    const byChroma = [...members].sort((a, b) => a.c - b.c);
    const thresholdWeight = byChroma.reduce((sum, p) => sum + p.w, 0) * .75;
    let accumulated = 0, thresholdC = byChroma[0].c;
    for (const p of byChroma) { accumulated += p.w; thresholdC = p.c; if (accumulated >= thresholdWeight) break; }
    let w = 0, L = 0, a = 0, b = 0;
    // Choose richer representatives inside the already selected family;
    // the family vote itself remains area-led.
    for (const p of members.filter(p => p.c >= thresholdC - 1e-8)) {
      const weight = p.w * Math.exp(-.5 * (angleDistance(h, p.h) / .30) ** 2);
      w += weight; L += p.l * weight; a += Math.cos(p.h) * p.c * weight; b += Math.sin(p.h) * p.c * weight;
    }
    return fromLch(L / w, Math.hypot(a, b) / w, Math.atan2(b, a));
  };
  const theme = derivePopupTheme(center(first.h)), lowColorCoverage = colorCoverage < .08;
  const confidence = hueConfidence * (lowColorCoverage ? clamp(colorCoverage / .08, .2, 1) : 1);
  const candidates = [theme.mainHex];
  if (hueConfidence < .18) candidates.push(derivePopupTheme(center(second.h)).mainHex);
  const sourceNote = useAtmosphere ? "已提高大面积Decor氛围色的取色权重" : "根据源背景推荐明亮、饱满的主题色";
  return { ...theme, mode: "auto", confidence, lowColorCoverage, atmosphereWeight, candidates: [...new Set(candidates)],
    note: hueConfidence < .18 ? `${sourceNote}；存在接近的主题色候选，可在生成后改色` :
      lowColorCoverage ? `${sourceNote}；彩色信息较少，推荐可信度较低，可在生成后调整` : sourceNote };
}
