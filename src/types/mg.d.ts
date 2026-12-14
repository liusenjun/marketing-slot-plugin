// Existing host surface. The gradient adapter is additionally compiled against
// the official SDK in tools/check-paint-contract.ts (without merging mg globals).

export interface RGB {
  r: number;
  g: number;
  b: number;
}
export interface RGBA extends RGB {
  a: number;
}

export type Transform = [[number, number, number], [number, number, number]];

export interface Paint {
  type: "SOLID" | "IMAGE" | "GRADIENT_LINEAR" | "GRADIENT_RADIAL" | string;
  color?: RGBA;
  imageRef?: string;
  scaleMode?: string;
  gradientStops?: { position: number; color: RGBA }[];
  gradientHandlePositions?: [{ x: number; y: number }, { x: number; y: number }];
  transform?: Transform;
  opacity?: number;
  visible?: boolean;
}

export interface Font {
  family: string;
  style: string;
}

export interface MGNode {
  id: string;
  name: string;
  type: string;
  removed?: boolean;
  width: number;
  height: number;
  x: number;
  y: number;
  relativeTransform?: Transform;
  absoluteTransform?: Transform;
  parent?: MGNode | null;
  rotation?: number;
  isVisible?: boolean;
  blendMode?: string;
  isMask?: boolean;
  constraints?: {
    horizontal: "START" | "END" | "STARTANDEND" | "CENTER" | "SCALE";
    vertical: "START" | "END" | "STARTANDEND" | "CENTER" | "SCALE";
  };
  layoutPositioning?: "AUTO" | "ABSOLUTE";
  children?: MGNode[];
  cornerRadius?: number;
  clipsContent?: boolean;
  opacity?: number;
  fills: Paint[];
  strokes?: Paint[];
  strokeWeight?: number;
  effects?: any[];
  characters?: string;
  appendChild(child: MGNode): void;
  insertChild?(index: number, child: MGNode): void;
  remove?(): void;
  clone(): MGNode;
  resize?(width: number, height: number): void;
  rescale?(scale: number): void;
  setPluginData?(key: string, value: string): void;
  getPluginData?(key: string): string;
  findAllWithCriteria?(opts: { types: string[] }): MGNode[];
  findOne?(pred: (n: MGNode) => boolean): MGNode | null;
  exportAsync?(opts: any): Promise<Uint8Array>;
}

export interface TextNode extends MGNode {
  textAutoResize: string;
  textAlignHorizontal: string;
  textAlignVertical: string;
  setRangeFontName(start: number, end: number, font: Font): void;
  setRangeFontSize(start: number, end: number, size: number): void;
  setRangeLetterSpacing(start: number, end: number, spacing: { unit: "PIXELS"; value: number }): void;
  setRangeLineHeight(start: number, end: number, height: { unit: "PIXELS"; value: number }): void;
  setRangeFills(start: number, end: number, fills: Paint[]): void;
}

export interface FrameNode extends MGNode {
  layoutMode?: string;
}

export interface UIMessage {
  type: string;
  [key: string]: any;
}

export interface MG {
  readonly documentId?: number;
  showUI(html: string, opts?: { width?: number; height?: number }): void;
  ui: {
    postMessage(data: any): void;
    onmessage: (msg: any) => void;
  };
  document: {
    readonly id?: string;
    currentPage: MGNode & {
      selection?: readonly MGNode[];
      appendChild(child: MGNode): void;
    };
    viewport: { center: { x: number; y: number } };
  };
  viewport?: { scrollAndZoomIntoView(nodes: readonly MGNode[]): void };
  on?(type: "selectionchange" | "currentpagechange", callback: () => void): void;
  createFrame(children?: MGNode[]): FrameNode;
  createRectangle(): MGNode;
  createEllipse(): MGNode;
  createText(): TextNode;
  createPen?(): MGNode;
  createLine?(): MGNode;
  createPolygon?(): MGNode;
  createStar?(): MGNode;
  createNodeFromSvgAsync?(svg: string): Promise<MGNode>;
  getNodeById?(id: string): MGNode | null;
  createImage(imageData: Uint8Array): Promise<{ href: string }>;
  getImageByHref?(href: string): { href: string; getBytesAsync(): Promise<Uint8Array> } | null;
  clientStorage?: {
    getAsync(key: string): Promise<unknown>;
    setAsync(key: string, value: unknown): Promise<void>;
  };
  loadFontAsync(font: Font): Promise<void | boolean>;
  getTeamLibraryAsync(): Promise<any[]>;
  importComponentByKeyAsync(key: string): Promise<any>;
  notify(msg: string, opts?: { timeout?: number }): void;
  commitUndo(): void;
}

declare global {
  const mg: MG;
  const __html__: string;
}
