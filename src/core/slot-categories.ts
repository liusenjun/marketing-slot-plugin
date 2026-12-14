// Business mapping confirmed from MasterGo 业务分类 (146:1465).
// Keep identity independent of editable canvas layer names.
export type CategoryMode = "style" | "business";
export const CATEGORY_GROUPS = {
  style: [
    { id: "splash", name: "开屏" }, { id: "card", name: "卡片" },
    { id: "banner", name: "横条 Banner" }, { id: "popup", name: "弹窗" },
    { id: "header", name: "头图与分享" },
  ],
  business: [
    { id: "splash", name: "开屏" }, { id: "ride", name: "网约车" },
    { id: "delivery", name: "快送" }, { id: "cross", name: "cross" },
  ],
} as const;
type Style = typeof CATEGORY_GROUPS.style[number]["id"];
type Business = typeof CATEGORY_GROUPS.business[number]["id"];
export const SLOT_CATEGORIES: Record<string, { style: Style; business: Business }> = {
  "delivery-coupon-popup-1": { style: "popup", business: "delivery" },
  "delivery-coupon-popup-2": { style: "popup", business: "delivery" },
  "delivery-coupon-popup-3": { style: "popup", business: "delivery" },
  "splash-1242x2208": { style: "splash", business: "splash" },
  "splash-640x960": { style: "splash", business: "splash" },
  "wechat-share-left-right-420x336": { style: "header", business: "delivery" },
  "h5-header-left-right-750x587": { style: "header", business: "delivery" },
  "home-pulldown-347x416": { style: "card", business: "delivery" },
  "delivery-pulldown-346x416": { style: "card", business: "delivery" },
  "home-pulldown-521x626-4": { style: "card", business: "ride" },
  "pulldown-small-347x200": { style: "card", business: "ride" },
  "hitch-xp-710x150": { style: "banner", business: "cross" },
  "hitch-home-350x415": { style: "card", business: "cross" },
  "ride-main-a1-1065x162": { style: "banner", business: "ride" },
  "popup-three-coupons-884x1178": { style: "popup", business: "delivery" },
  "ride-post-trip-popup-884x1178": { style: "popup", business: "ride" },
  "home-super-710x180": { style: "banner", business: "ride" },
  "delivery-bottom-710x160": { style: "banner", business: "delivery" },
  "qingju-cross-710x170": { style: "banner", business: "cross" },
  "trip-xp-710x150": { style: "banner", business: "delivery" },
  "address-710x110": { style: "banner", business: "delivery" },
  "hitch-banner-690x180": { style: "banner", business: "cross" },
  "qingju-cross-710x140": { style: "banner", business: "cross" },
  "trip-super-1065x225": { style: "banner", business: "ride" },
  "top-banner-1125x840": { style: "header", business: "delivery" },
};
export function categoryMode(value: unknown): CategoryMode {
  return value === "business" ? "business" : "style";
}
export function categoryGroups<T extends { id: string }>(items: readonly T[], mode: CategoryMode) {
  return CATEGORY_GROUPS[mode].map(group => ({ ...group,
    members: items.filter(item => SLOT_CATEGORIES[item.id]?.[mode] === group.id),
  })).filter(group => group.members.length);
}
