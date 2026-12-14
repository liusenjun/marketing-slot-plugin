import type { SlotRule } from "../core/types";
import { rule as splash1242x2208 } from "./splash-1242x2208";
import { rule as splash640x960 } from "./splash-640x960";
import { h5Rule, wechatRule } from "./landscape";
import { nativeCardRules } from "./native-cards";
import { couponPopupRules } from "./coupon-popups";
import { popupRules } from "./popups";
import { bannerRules, topBannerRule } from "./banners";

// Resource slot registry. Rules are added incrementally.
// To add a new slot: import its rule and append it here.
export const registeredRules: SlotRule[] = [splash1242x2208, splash640x960, wechatRule, h5Rule, ...nativeCardRules, ...popupRules, ...bannerRules, topBannerRule, ...couponPopupRules];
