import type { Transform } from "../types/mg";

export interface AssetNode {
  type: string;
  name: string;
  width: number;
  height: number;
  transform: Transform;
  props: Record<string, any>;
  children?: AssetNode[];
  // Explicitly retain source point-text sizing for host-sensitive fixed copy.
  textSizing?: "native-single-line";
  textStyles?: { start: number; end: number; textStyle: Record<string, any>; fills: any[] }[];
  listStyles?: { start: number; end: number; level: number; type: string }[];
  penPaths?: { windingRule: string; data: string }[];
  svg?: string;
  // A native mask exports as a white SVG silhouette. Restore its visible paint.
  svgMaskFills?: any[];
  svgMaskAppearance?: Record<string, any>;
  // SVG exports bake world rotation/shear into their pixels. Keep that viewport
  // and map it back to node-local coordinates instead of transforming twice.
  svgPlacement?: { width: number; height: number; transform: Transform };
}

export interface FixedBundle {
  schemaVersion: 1;
  version: string;
  images: Record<string, string>;
  modules: Record<string, { root: AssetNode; bounds: { x: number; y: number; w: number; h: number } }>;
  layouts: Record<string, AssetNode>;
}

// Resolved values only. Document style/variable/component IDs are deliberately
// not retained: they cannot be resolved in a customer's independent document.
export const appearanceProperties = [
  "fills", "strokes", "strokeWeight", "strokeAlign", "strokeCap", "strokeJoin", "strokeStyle", "dashCap", "strokeDashes",
  "strokeTopWeight", "strokeBottomWeight", "strokeLeftWeight", "strokeRightWeight",
  "cornerRadius", "cornerSmooth", "topLeftRadius", "topRightRadius", "bottomLeftRadius", "bottomRightRadius",
  "effects", "opacity", "blendMode", "isVisible", "isMask", "isMaskOutline", "isMaskVisible", "clipsContent",
  "constraints", "constrainProportions", "layoutPositioning", "alignSelf", "flexGrow",
  "textAlignHorizontal", "textAlignVertical", "paragraphSpacing",
  "arcData", "pointCount", "innerRadius", "leftStrokeCap", "rightStrokeCap",
] as const;

export const autoLayoutProperties = [
  "flexMode", "flexWrap", "itemSpacing", "mainAxisAlignItems", "crossAxisAlignItems", "mainAxisSizingMode", "crossAxisSizingMode",
  "crossAxisAlignContent", "crossAxisSpacing", "strokesIncludedInLayout", "itemReverseZIndex",
  "paddingTop", "paddingRight", "paddingBottom", "paddingLeft",
] as const;
