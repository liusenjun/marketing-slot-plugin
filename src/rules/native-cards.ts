import type { SlotRule } from "../core/types";
import { CARD_BACKGROUND_ROLES } from "../core/theme-palette";

// Layouts learned from 规则3-实验 and packaged at development time.
// Fixed surfaces/copy/CTA are embedded; Hero uses the actual input composition.
const layouts = [
  { id: "home-pulldown-347x416", name: "主端首页-下拉banner_347×416", width: 347, height: 416 },
  { id: "delivery-pulldown-346x416", name: "快送-送货-下拉banner_346×416", width: 346, height: 416 },
  // Keep the existing slot ID for stored batches; the confirmed shared specification is 521×624.
  { id: "home-pulldown-521x626-4", name: "主端首页-下拉banner_521×624", width: 521, height: 624 },
  { id: "pulldown-small-347x200", name: "新版下拉区banner小卡_347×200", width: 347, height: 200 },
  { id: "hitch-xp-710x150", name: "顺风车-XP_710×150", width: 710, height: 150 },
  { id: "hitch-home-350x415", name: "顺风车-首页主卡_350×415", width: 350, height: 415 },
  { id: "ride-main-a1-1065x162", name: "网约车主卡a-1_1065×162", width: 1065, height: 162 },
];

export const nativeCardRules: SlotRule[] = layouts.map(layout => ({
  id: layout.id, name: layout.name, width: layout.width, height: layout.height,
  group: "cards", backgroundRole: CARD_BACKGROUND_ROLES[layout.id],
  build: () => ({ type: "LAYOUT_ASSET", name: layout.name, width: layout.width,
    height: layout.height, layoutAssetKey: layout.id, backgroundRole: CARD_BACKGROUND_ROLES[layout.id] }),
}));
