import learned from "../../rules/tall-coupon-popups.json";
import type { SlotRule } from "../core/types";
import { fitGroup } from "./composition";

// Each user-authored frame owns its slot geometry. New artwork is fitted as
// one intact composition, uniformly, without source offsets. Title is centered
// vertically in its frame; Hero remains top-aligned.
export const couponPopupRules: SlotRule[] = learned.slots.map(slot => ({
  id: slot.id, name: `${slot.name}_${slot.width}×${slot.height}`,
  width: slot.width, height: slot.height, group: "popups", popupTheme: true,
  build(ctx) {
    for (const role of ["@title", "@hero"]) {
      if (!ctx.groupNodes[role]) throw Error(`券弹窗缺少输入分组 ${role}`);
    }
    return {
      type: "LAYOUT_ASSET", name: `${slot.name}_${slot.width}×${slot.height}`,
      width: slot.width, height: slot.height, layoutAssetKey: slot.id, popupTheme: true,
      assetBindings: (["@title", "@hero"] as const).map(role => {
        const box = slot.roles[role];
        const local = { x: 0, y: 0, w: box.w, h: box.h };
        return { targetName: role,
          content: fitGroup(ctx, role, local, local, {
            contentBounds: true, zoneViewport: true, verticalCenter: role === "@title",
          }),
          rootTransform: [[1, 0, box.x], [0, 1, box.y]],
        };
      }),
    };
  },
}));
