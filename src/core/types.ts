// Core domain types: ThemeContext (parsed source) and VirtualNode (rule output).
import type { MGNode, Transform } from "../types/mg";
import type { BackgroundRole, ThemeColorDecision } from "./theme-palette";
import type { PopupThemeDecision } from "./popup-theme";

// A reference to an image that can be turned into an image fill.
export interface ImageRef {
  // Raw bytes (from source export or embedded fixed asset).
  bytes?: Uint8Array;
  // Base64 string for embedded fixed assets (decoded at build time).
  base64?: string;
  // Required artwork must fail visibly if importing its bytes fails.
  required?: boolean;
  width: number;
  height: number;
}

// A box in absolute (or group-local) coordinates.
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

// Transform applied to a cloned child node.
// When `from` (the template's source box) and `to` (the template's target box)
// are provided, the runtime reads the NEW theme's actual box and applies the
// same relative affine transform, so non-template sizes are handled adaptively.
export interface ChildTransform {
  // Match a direct child of the cloned group by name (with ordinal to
  // disambiguate duplicate names) or by structural role.
  //   image           = the first child with an image fill (e.g. @hero subject)
  //   fullbleed-image = the largest cover image (the @bg backdrop)
  //   gradient-vector = a vector node carrying a linear gradient fill
  match: {
    id?: string;
    name?: string;
    // One or more substrings — ANY hit matches (new semantic names + legacy
    // template names, e.g. "@slot-bottom-navigation" and "底导").
    nameIncludes?: string | string[];
    ordinal?: number;
    role?: "image" | "fullbleed-image" | "gradient-vector";
  };
  // Template source local box (the 2688 layout).
  from?: Box;
  // Template target local box (the slot layout).
  to?: Box;
  // Fixed overrides when adaptive mapping is unnecessary.
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  // Uniformly scale the complete cloned subtree, including editable text.
  scale?: number;
  // Replace a linear-gradient fill with these stops (position 0..1).
  gradientStops?: { position: number; color: { r: number; g: number; b: number; a: number } }[];
  // Override layer blur radius (px) for a vector/effect node.
  blur?: number;
  // Force the IMAGE fill scale mode on the matched child (e.g. "CROP" keeps the
  // backdrop proportionally scaled + cropped instead of being stretched).
  fillScaleMode?: "FILL" | "FIT" | "CROP" | "TILE";
}

// All Decor instances use one shared source/target composition area. Individual
// children are classified by geometry, never by their names or visual content.
export interface DecorationReflowSpec {
  sourceArea: Box;
  targetArea: Box;
  groupTransform: Transform;
  contentScale: number;
  edgeThreshold: number;
  topGradientProfile?: {
    sourceCoverage: number;
    targetCoverage: number;
    middlePosition: number;
    middleOpacityScale: number;
    blurScale: number;
    targetWidthScale?: number;
  };
}

export type SubjectType = "wide" | "tall";

export type BackgroundAlignment = "top" | "center";

export interface ImageTiming {
  slot: string;
  path: string;
  assetKey: string;
  phase: "decode" | "lookup" | "validate" | "create" | "fill";
  elapsedMs: number;
}

// The parsed source splash, shared by all rules.
export interface ThemeContext {
  subjectType?: SubjectType;
  runtime?: import("./generation-runtime").GenerationScope;
  popupTheme?: PopupThemeDecision;
  themeColor?: ThemeColorDecision;
  sourceGuard?: { restore(): void };
  onStage?: (label: string, status?: "start" | "success") => void;
  sourceNodeId: string;
  // Live references to the source group nodes (used for cloning).
  groupNodes: Record<string, MGNode>;
  // Source paint order, back to front. Decor retains its source relationship
  // to Hero; target rules determine the order of fixed and semantic layers.
  groupOrder: string[];
  // Unique lookup keys for all @decor / @decorN instances in source order.
  decorKeys: string[];
  // Semantic group local coordinates → selected splash coordinates.
  groupTransforms: Record<string, Transform>;
  sourceArea: Box;
  backgroundAlignment: BackgroundAlignment;
  diagnostics: string[];
  imageTimings?: ImageTiming[];
  // Detected named groups (for validation/logging).
  groups: Record<string, string>;
  // Warnings collected during parsing.
  warnings: string[];
}

export type VNodeType =
  | "FRAME"
  | "RECTANGLE"
  | "ELLIPSE"
  | "TEXT"
  | "IMAGE"
  | "FIXED_MODULE"
  | "LAYOUT_ASSET"
  | "CLONE_GROUP";

export interface VFill {
  kind: "solid" | "image" | "linear";
  color?: { r: number; g: number; b: number; a: number };
  image?: ImageRef;
  scaleMode?: "FILL" | "FIT" | "CROP" | "TILE";
  stops?: { position: number; color: { r: number; g: number; b: number; a: number } }[];
  angle?: number;
}

export interface VTextStyle {
  family: string;
  style?: string;
  size: number;
  weight?: number;
  color: { r: number; g: number; b: number; a: number };
  lineHeight?: number;
  letterSpacing?: number;
  align?: "LEFT" | "CENTER" | "RIGHT";
  verticalAlign?: "TOP" | "CENTER" | "BOTTOM";
}

export interface VirtualNode {
  layoutWarnings?: string[];
  // Geometric observations are not evidence of a visual defect.
  layoutNotes?: string[];
  popupTheme?: boolean;
  backgroundRole?: BackgroundRole;
  type: VNodeType;
  name: string;
  // Optional for CLONE_GROUP (a group may be cloned without being resized).
  width?: number;
  height?: number;
  x?: number;
  y?: number;
  cornerRadius?: number;
  clipsContent?: boolean;
  fills?: VFill[];
  strokes?: VFill[];
  strokeWidth?: number;
  opacity?: number;
  effects?: MGNode["effects"];
  // For TEXT nodes.
  characters?: string;
  textStyle?: VTextStyle;
  // For container nodes.
  children?: VirtualNode[];
  // For CLONE_GROUP: which source @group to clone.
  groupKey?: string;
  fixedModuleKey?: string;
  // Native resource layout. Fixed copy and controls stay intact; by default
  // each @hero receives the input composition. Optional bindings replace other
  // theme regions while retaining the layout's native masks and fixed modules.
  layoutAssetKey?: string;
  // Horizontal banners mirror the complete source composition once.
  mirrorHero?: boolean;
  // Recolor editable title foregrounds while preserving white text backplates.
  titleColor?: string;
  // Pair title ink with local backplates before applying color.
  titleContrast?: boolean;
  // Optional local transform applied after a child is inserted into its parent.
  transform?: import("../types/mg").Transform;
  // Replace designated theme regions in an otherwise intact native layout.
  // Content mode retains native masks/surfaces and replaces only named children.
  assetBindings?: {
    targetName: string;
    content: VirtualNode;
    replaceChildren?: string[];
    // Root-local placement cancels any inherited wrapper flip.
    rootTransform?: Transform;
  }[];
  // Omit designated root children of a packaged layout before instantiation.
  omitAssetChildren?: string[];
  // Fixed native modules can move/scale independently of the subject profile.
  assetPlacements?: { targetName: string; box: Box; resizeSurface?: boolean; keepOrientation?: boolean }[];
  assetReplacements?: { targetName: string; asset: import("./asset-schema").AssetNode }[];
  // Rebuild only the outer container as a fixed-size frame while cloning its
  // direct children. MasterGo may recompute a resized group's bounds.
  fixedContainer?: boolean;
  // Transform the complete source subtree inside a separate clipping frame.
  // One uniform transform preserves sibling offsets, masks and nested text.
  // wrap=false returns the scaled source container itself at the node's position.
  // normalizeContent maps intact children into source-root coordinates before
  // scaling; the surrounding source frame's whitespace is not a size target.
  contentTransform?: { scale: number; x: number; y: number; name?: string; wrap?: boolean; sourceTransform?: Transform; normalizeContent?: boolean };
  // Per-child transforms applied after cloning.
  childTransforms?: ChildTransform[];
  // Geometry-based decoration reflow (CLONE_GROUP @decor / @decorN).
  decorationReflow?: DecorationReflowSpec;
}

export type SlotStatus = "success" | "degraded" | "failed";

export interface SlotResult {
  nodeId?: string;
  id: string;
  name: string;
  status: SlotStatus;
  messages: string[];
  notes?: string[];
}

// A resource slot rule: metadata + pure build function.
export interface SlotRule {
  popupTheme?: boolean;
  usesPopupTheme?: boolean;
  group?: string;
  backgroundRole?: BackgroundRole;
  id: string;
  name: string;
  width: number;
  height: number;
  build(ctx: ThemeContext): VirtualNode;
}
