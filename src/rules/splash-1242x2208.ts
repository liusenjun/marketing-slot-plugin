import { referenceHero } from "../core/hero-reference";
import type { SlotRule, VirtualNode, ThemeContext } from "../core/types";
import { isSimpleColorLayer } from "../core/decoration-layout";

// 开屏-1242×2208 — built by CLONING the source 2688 groups.
//
// 模板结构（规则3-实验，2026-10 命名规范）：
//   @bg     完整背景组合（整体等比覆盖并裁切）
//   @decor / @decor1 / @decor2…  按输入层序保留的装饰组
//   @hero   完整主体组合（可含多张图、蒙版、文字和嵌套组）
//   @title  标题艺术；@logo 品牌；@slot-bottom-ui 服务区；@slot-bottom-safe-area 底部留白
//   （旧模板别名：@promo / @资源位固有-底部留白，识别时自动兼容）
//
// ★ 参数化核心原则（2026-10 规则化重构）：
//   「记住变换规则，而不是变换结果」——模板 = 规则的一次观测样本。
//   从模板源→目标提取相对变换（缩放比例 / 相对位移 / 裁切语义），
//   运行时读各主题实际源几何，套同一规则 → 输出不同但规则一致（泛化）。
//
//   ★ 元素不变量：内容元素（图片/主体/logo/title 艺术字）禁止非等比拉伸，
//   只能等比缩放或相对位移——形状必须保持，规则才不依赖具体尺寸。
//   框架（容器组）尺寸可随资源位规格变化。
//
// 各元素规则（模板观测 → 规则常量）：
//   @bg          完整背景组合等比覆盖 + 顶部/居中裁切，简单色彩底适配区域。
//   @decorN      简单色彩区域按区域适配；普通内容等比使用 Hero 倍率，
//                贴边6%阈值 / 贴角 / 剩余空间位置；跨幅组合保持整体。
//   @hero 主体   等比缩放（K_HERO_MAIN）+ from/to 仿射位移（读新主题实际几何）。
//                ★ 模板 1143×795→1070×762 的非等比（0.936/0.959）视为软件吸附
//                误差，真实意图等比，K 取高度比 762/795=0.9585。
//   @title       高度不变（各主题源高不同 → 保持各自源高）；Y 按比例上移
//                （模板 405→354，×0.8741）；宽保持源宽、水平居中。
//   @logo        尺寸不变（保持源值）；X 不变；Y 按比例上移（模板 190→180，×0.9474）。
//   @slot-bottom-ui  过渡层高随主题实测×K_PROMO，组底锚定 hero 底；卡片/手锚底。
//
// 锚点常量（目标模板规格，跨主题不变）：
//   SAFE_AREA_H  383   —— 底部留白（目标帧 2208−1825 观测，恒 383）
//   HERO_BOTTOM  1825  —— 恒定设计锚点 = DST_H − SAFE_AREA_H
const DST_W = 1242;
const DST_H = 2208;
const SAFE_AREA_H = 383; // 底部留白：目标帧 2208 − safe-area@1825（恒 383）
const HERO_BOTTOM = DST_H - SAFE_AREA_H; // 1825，恒定设计锚点

// ★ 元素变换规则（从模板源→目标提取的相对规则）：
const K_PROMO = 677 / 695; // 过渡层纵向压缩比（模板 695→677 观测）
const K_HERO_MAIN = 762 / 795; // hero 主体等比缩放比（模板 795→762 高度比）
const TITLE_Y_RATIO = 354 / 405; // title Y 上移比例（模板 405→354）
const LOGO_Y_RATIO = 180 / 190; // logo Y 上移比例（模板 190→180）
const CARD_GAP = 45; // 卡片底到 hero 底间距（模板 1825−1780）
const HAND_GAP = 63; // 手底到 hero 底间距（模板 1825−1762）
const CARD_X = 91;
const HAND_X = 701;
// 渐变 stops 规则（模板学习，2026-10 实测）：
//   模板渐变层 3-stop 标准骨架（透明 → 中色 → 末色）：
//     源 stops 0%/28%/100% → 目标 stops 0%/60%/100%，颜色不变。
//   28→60 非任何简单几何映射（绝对像素/比例/底锚均推不出），判定为模板
//   设计锚点：中间 stop 在目标帧固定落在容器 60% 处。
//   规则：3-stop 渐变 → 中间 stop 位置重映射到 0.6，颜色沿用源主题；
//   非 3-stop（主题自定义复杂渐变）→ 保持源 stops 不动。
const GRAD_MID_ANCHOR = 0.6;

const round = (n: number) => Math.round(n * 100) / 100;

interface DerivedLayout {
  promoH: number;
  promoY: number;
  cardW: number;
  cardH: number; // 导航卡高：保持源值（不可拉伸）
  cardY: number;
  handW: number;
  handH: number; // 手高：保持源值（不可拉伸）
  handY: number;
  // 渐变 stops 覆盖（3-stop 骨架重映射；非 3-stop 为 undefined → 保持源值）。
  gradientStops?: {
    position: number;
    color: { r: number; g: number; b: number; a: number };
  }[];
}

// 推导 promo 相关几何（源实测 → 目标锚定）：
//   - 过渡层高随主题实测：promoH = 源过渡层高 × K_PROMO
//   - promo 组底 = hero 底 1825（恒定）→ promoY = 1825 − promoH
//   - 卡片/手底 = hero 底 − 间距（45/63），组内 y = 目标底 − promoY
//   - ★ 导航卡与手为「不可拉伸元素」：宽高保持源值（不随组连带缩放），
//     只做底部锚定位移。promo 组 resize 时 MasterGo 会连带缩放子节点，
//     因此必须显式重置 cardW/cardH/handW/handH 为源值。
function deriveLayout(ctx: ThemeContext): DerivedLayout {
  const src = ctx.groupNodes;
  const promoSrc = src["@slot-bottom-ui"] || src["@promo"];

  // promo 过渡层高：源组高优先，其次实测过渡层渐变高。
  const srcGroupH =
    promoSrc && typeof promoSrc.height === "number" && promoSrc.height > 0
      ? promoSrc.height
      : 695;
  let srcTransH = srcGroupH;
  let srcStops: { position: number; color: { r: number; g: number; b: number; a: number } }[] | undefined;
  if (promoSrc) {
    const grad = (promoSrc.children || []).find((k) =>
      (k.fills || []).some((f) => f.type === "GRADIENT_LINEAR")
    );
    if (grad && typeof grad.height === "number" && grad.height > 0) {
      srcTransH = grad.height;
    }
    const gf = grad
      ? ((grad.fills || []).find((f) => f.type === "GRADIENT_LINEAR") as
          | (typeof grad.fills)[number]
          | undefined)
      : undefined;
    srcStops = gf?.gradientStops as
      | { position: number; color: { r: number; g: number; b: number; a: number } }[]
      | undefined;
  }
  const promoH = round(srcTransH * K_PROMO);
  const promoY = HERO_BOTTOM - promoH; // 组底 = promoY + promoH = 1825

  // ★ 渐变 stops 规则：3-stop 标准骨架 → 中间 stop 重映射到 0.6（模板锚点），
  //   颜色沿用源；非 3-stop → 不覆盖（保持源主题自定义渐变）。
  let gradientStops:
    | { position: number; color: { r: number; g: number; b: number; a: number } }[]
    | undefined;
  if (srcStops && srcStops.length === 3) {
    gradientStops = [
      { position: 0, color: srcStops[0].color },
      { position: GRAD_MID_ANCHOR, color: srcStops[1].color },
      { position: 1, color: srcStops[2].color },
    ];
  }

  // ★ 导航卡（新命名 @slot-bottom-navigation，旧命名 底导）：
  //   宽高均保持源值（不可拉伸元素），仅底部锚定。
  const cardSrc = (promoSrc?.children || []).find(
    (k) =>
      (k.name && k.name.includes("navigation")) ||
      (k.name && k.name.includes("底导")) ||
      k.name === "编组 3"
  );
  const cardW = cardSrc && typeof cardSrc.width === "number" ? cardSrc.width : 1060;
  const cardH = cardSrc && typeof cardSrc.height === "number" ? cardSrc.height : 287;
  const cardY = HERO_BOTTOM - CARD_GAP - cardH - promoY;

  // ★ 手：宽高均保持源值（不可拉伸元素），仅底部锚定。
  const handSrc = (promoSrc?.children || []).find((k) => k.name?.includes("手"));
  const handW = handSrc && typeof handSrc.width === "number" ? handSrc.width : 154;
  const handH = handSrc && typeof handSrc.height === "number" ? handSrc.height : 134;
  const handY = HERO_BOTTOM - HAND_GAP - handH - promoY;

  return { promoH, promoY, cardW, cardH, cardY, handW, handH, handY, gradientStops };
}

// The complete @bg container defines the background composition. Its source
// children are never selected, repositioned or scaled independently.
function deriveBackground(ctx: ThemeContext): VirtualNode {
  const source = ctx.groupNodes["@bg"];
  const base: VirtualNode = {
    type: "CLONE_GROUP", name: "@bg", groupKey: "@bg",
    x: 0, y: 0, width: DST_W, height: HERO_BOTTOM, clipsContent: true,
  };
  if (!source) return base;
  const kids = source.children || [];
  // A simple color background can follow the target region directly. A
  // composite (including multiple images) always stays one intact subtree.
  if (isSimpleColorLayer(source)) return { ...base, fixedContainer: true };
  if (kids.length === 1 && isSimpleColorLayer(kids[0]) &&
      Math.abs(kids[0].x) < 1 && Math.abs(kids[0].y) < 1 &&
      Math.abs(kids[0].width - source.width) < 1 && Math.abs(kids[0].height - source.height) < 1 &&
      Math.abs(kids[0].rotation || 0) < 1e-6) {
    return { ...base, fixedContainer: true, childTransforms: [{ match: { id: kids[0].id }, x: 0, y: 0, w: DST_W, h: HERO_BOTTOM }] };
  }
  const width = source.width > 0 ? source.width : ctx.sourceArea.w;
  const height = source.height > 0 ? source.height : ctx.sourceArea.h;
  const scale = Math.max(DST_W / width, HERO_BOTTOM / height);
  return { ...base, contentTransform: {
    name: "背景组合", scale, x: (DST_W - width * scale) / 2,
    y: ctx.backgroundAlignment === "center" ? (HERO_BOTTOM - height * scale) / 2 : 0,
  } };
}

function deriveDecorations(ctx: ThemeContext): VirtualNode[] {
  return ctx.decorKeys.map((key) => ({
    type: "CLONE_GROUP", name: ctx.groupNodes[key].name, groupKey: key,
    fixedContainer: true, x: 0, y: 0, width: DST_W, height: HERO_BOTTOM, clipsContent: true,
    decorationReflow: {
      sourceArea: ctx.sourceArea, targetArea: { x: 0, y: 0, w: DST_W, h: HERO_BOTTOM },
      groupTransform: ctx.groupTransforms[key], contentScale: K_HERO_MAIN, edgeThreshold: 0.06,
    },
  }));
}

// ★ 规则：@title = 高度不变 + Y 按比例上移 + 宽保持源宽居中。
//   读取该主题源 title 实际宽高/Y → 应用模板比例（TITLE_Y_RATIO）。
function deriveTitle(ctx: ThemeContext): { x: number; y: number; w: number; h?: number } {
  const t = ctx.groupNodes["@title"];
  const w = t && typeof t.width === "number" && t.width > 0 ? t.width : DST_W;
  const h = t && typeof t.height === "number" && t.height > 0 ? t.height : undefined;
  const srcY = t && typeof t.y === "number" ? t.y : 405;
  return { x: round((DST_W - w) / 2), y: round(srcY * TITLE_Y_RATIO), w, h };
}

// ★ 规则：@logo = 尺寸不变 + X 不变 + Y 按比例上移。
function deriveLogo(ctx: ThemeContext): { x: number; y: number; w?: number; h?: number } {
  const l = ctx.groupNodes["@logo"];
  const w = l && typeof l.width === "number" && l.width > 0 ? l.width : undefined;
  const h = l && typeof l.height === "number" && l.height > 0 ? l.height : undefined;
  const srcX = l && typeof l.x === "number" ? l.x : 192;
  const srcY = l && typeof l.y === "number" ? l.y : 190;
  return { x: round(srcX), y: round(srcY * LOGO_Y_RATIO), w, h };
}

function build(ctx: ThemeContext): VirtualNode {
  const L = deriveLayout(ctx);
  const background = deriveBackground(ctx);
  const decorations = deriveDecorations(ctx);
  const title = deriveTitle(ctx);
  const logo = deriveLogo(ctx);

  // 命名兼容：副本新名优先，旧模板回退旧名。
  const promoKey = ctx.groupNodes["@slot-bottom-ui"] ? "@slot-bottom-ui" : "@promo";
  const safeAreaKey = ctx.groupNodes["@slot-bottom-safe-area"]
    ? "@slot-bottom-safe-area"
    : "@资源位固有-底部留白";

  return {
    type: "FRAME",
    name: "开屏-1242×2208",
    width: DST_W,
    height: DST_H,
    clipsContent: true,
    children: [
      background,
      ...decorations,

      // @hero — 所有内容作为同一组合，应用同一个等比变换。
      // 模板锚点 (52,1185) → (72,890)，保留组合内各元素的相对关系。
      referenceHero(ctx, "splash-1242x2208", { x: 0, y: 0, w: DST_W, h: HERO_BOTTOM }, true),

      // @title — ★高度不变 + Y 按比例上移 + 宽保持源宽居中。
      //   不传 height → 克隆组保持源高（各主题 title 高度各异，互不强制）。
      {
        type: "CLONE_GROUP",
        name: "@title",
        groupKey: "@title",
        x: title.x,
        y: title.y,
        width: title.w,
        height: title.h,
        clipsContent: true,
      },

      // @logo — ★尺寸不变 + X 不变 + Y 按比例上移。
      {
        type: "CLONE_GROUP",
        name: "@logo",
        groupKey: "@logo",
        x: logo.x,
        y: logo.y,
        width: logo.w,
        height: logo.h,
        clipsContent: true,
      },

      // @slot-bottom-ui — 底部对齐 hero 底。强制组高 = promoH（避免 MasterGo
      // 二次缩放导致组高漂移），过渡层贴满整组，卡片/手按底部锚点固定。
      {
        type: "CLONE_GROUP",
        name: promoKey,
        groupKey: promoKey,
        fixedContainer: true,
        x: 0,
        y: L.promoY,
        width: DST_W,
        height: L.promoH,
        childTransforms: [
          {
            // 过渡渐变层：贴满整组，高度 = promoH；颜色/色标沿用源主题。
            //   ★ 内部值规则：3-stop 渐变 → 中间 stop 位置重映射到 0.6
            //     （模板锚点 GRAD_MID_ANCHOR，颜色沿用源）；非 3-stop 不覆盖。
            match: { role: "gradient-vector" },
            x: 0,
            y: 0,
            w: DST_W,
            h: L.promoH,
            ...(L.gradientStops ? { gradientStops: L.gradientStops } : {}),
          },
          {
            // ★ 导航卡（新命名 @slot-bottom-navigation / 旧命名 底导）：
            //   不可拉伸元素 —— 宽高保持源值，仅底部锚定。
            //   promo 组 resize 会连带缩放子节点，必须显式重置宽高为源值。
            match: { nameIncludes: ["navigation", "底导", "编组 3"] },
            x: CARD_X,
            y: L.cardY,
            w: L.cardW,
            h: L.cardH,
          },
          {
            // ★ 手：不可拉伸元素 —— 宽高保持源值，仅底部锚定。
            //   显式 w/h 覆盖组 resize 的连带缩放。
            match: { nameIncludes: "手" },
            x: HAND_X,
            y: L.handY,
            w: L.handW,
            h: L.handH,
          },
        ],
      },

      // 底部留白：克隆固定白色 SVG，位于 hero 底。
      {
        type: "CLONE_GROUP",
        name: safeAreaKey,
        groupKey: safeAreaKey,
        x: 0,
        y: HERO_BOTTOM,
      },
    ],
  };
}

export const rule: SlotRule = {
  id: "splash-1242x2208",
  name: "开屏-1242×2208",
  width: DST_W,
  height: DST_H,
  build,
};
