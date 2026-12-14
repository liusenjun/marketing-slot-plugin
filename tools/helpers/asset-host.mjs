import assert from "node:assert/strict";
export const identity = [[1, 0, 0], [0, 1, 0]];
export function multiply(a, b) {
  return [[a[0][0] * b[0][0] + a[0][1] * b[1][0], a[0][0] * b[0][1] + a[0][1] * b[1][1], a[0][0] * b[0][2] + a[0][1] * b[1][2] + a[0][2]],
    [a[1][0] * b[0][0] + a[1][1] * b[1][0], a[1][0] * b[0][1] + a[1][1] * b[1][1], a[1][0] * b[0][2] + a[1][1] * b[1][2] + a[1][2]]];
}
let serial = 0;
let nativeSideEffects = false;
export class Node {
  constructor(data = {}) {
    Object.defineProperty(this, "parent", { value: null, writable: true, enumerable: false });
    Object.assign(this, { id: `foreign:${++serial}`, name: "", type: "FRAME", _width: 100, _height: 100,
      _transform: structuredClone(identity), children: [], _fills: [], strokes: [], effects: [], _isMask: false, isVisible: true }, data);
    this.children.forEach(c => { c.parent = this; });
  }
  get width() { return this._width; }
  set width(value) { assert.ok(!this.children.length || Math.abs(value - this._width) < 1e-5, "cannot nonuniformly resize populated asset"); this._width = value; }
  get height() { return this._height; }
  set height(value) { assert.ok(!this.children.length || Math.abs(value - this._height) < 1e-5, "cannot nonuniformly resize populated asset"); this._height = value; }
  get fills() { return this._fills; }
  set fills(value) { this._fills = structuredClone(value); this.rangedFills = []; }
  get relativeTransform() { return this._transform; }
  set relativeTransform(value) { this._transform = structuredClone(value); }
  get absoluteTransform() { return multiply(this.parent?.absoluteTransform || identity, this._transform); }
  get x() { return this._transform[0][2]; } set x(v) { this._transform[0][2] = v; }
  get y() { return this._transform[1][2]; } set y(v) { this._transform[1][2] = v; }
  get isMask() { return this._isMask || false; }
  set isMask(value) {
    if (value && !this._isMask && nativeSideEffects) {
      const selection = [...(globalThis.mg.document.currentPage.selection || [])];
      if (selection.length && selection[0].parent) {
        const parent = selection[0].parent;
        const group = node(`蒙版组 ${++serial}`, 0, 0, 1242, 2688, { type: "GROUP" });
        parent.appendChild(group);
        selection.forEach(n => group.appendChild(n));
      }
    }
    this._isMask = value;
  }
  get isMaskOutline() { return this._isMaskOutline ?? true; }
  set isMaskOutline(value) { assert.ok(this.isMask, "isMaskOutline can only be set when isMask is true"); this._isMaskOutline = value; }
  get isMaskVisible() { return this._isMaskVisible ?? false; }
  set isMaskVisible(value) { assert.ok(this.isMask, "isMaskVisible can only be set when isMask is true"); this._isMaskVisible = value; }
  appendChild(child) { this.insertChild(this.children.length, child); }
  insertChild(index, child) {
    if (child.parent) child.parent.children.splice(child.parent.children.indexOf(child), 1);
    child.parent = this; this.children.splice(index, 0, child);
  }
  remove() { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; this.removed = true; }
  clone() { return new Node({ ...structuredClone({ ...this, children: [] }), id: `clone:${++serial}`, children: this.children.map(c => c.clone()) }); }
  rescale(scale) {
    this._width *= scale; this._height *= scale;
    if (this.fontSize) this.fontSize *= scale;
    for (const child of this.children) { child.x *= scale; child.y *= scale; child.rescale(scale); }
  }
  setPluginData(key, value) { (this.pluginData ||= {})[key] = value; }
  getPluginData(key) { return this.pluginData?.[key] || ""; }
  setRangeFontName(start, end, font) { (this.fontRanges ||= []).push({ start, end, font: structuredClone(font) }); this.fontName = structuredClone(font); }
  setRangeFontSize(start, end, size) { (this.sizeRanges ||= []).push({ start, end, size }); this.fontSize = size; }
  setRangeLineHeight(start, end, value) { (this.lineRanges ||= []).push({ start, end, value: structuredClone(value) }); }
  setRangeLetterSpacing(start, end, value) { (this.spacingRanges ||= []).push({ start, end, value: structuredClone(value) }); }
  setRangeFills(start, end, fills) { (this.rangedFills ||= []).push({ start, end, fills: structuredClone(fills) }); }
  setRangeTextDecoration() {}
  setRangeTextCase() {}
  setRangeListStyle() {}
  get textStyles() {
    if (this.type !== "TEXT") return undefined;
    return (this.fontRanges || []).map((range, i) => ({ start: range.start, end: range.end,
      textStyle: { fontName: range.font, fontSize: this.sizeRanges?.[i]?.size }, fills: this.rangedFills?.[i]?.fills || [] }));
  }
  get textAutoResize() { return this._textAutoResize; }
  set textAutoResize(value) {
    this._textAutoResize = value;
    if (nativeSideEffects && value === "WIDTH_AND_HEIGHT") { this._width = this.name === "5" ? 11 : 69; this._height = this.name === "5" ? 100 : 32; }
  }
  get flexMode() { return this._flexMode; }
  set flexMode(value) {
    this._flexMode = value;
    if (nativeSideEffects && value !== "NONE" && this.children.length) {
      this._width = this.name === "@cta" ? 189 : this._width;
      this._height = this.name === "@cta" ? 63.8323555 : 47;
    }
  }
}
export const node = (name, x, y, w, h, extra = {}) => new Node({ name, _width: w, _height: h,
  _transform: [[1, 0, x], [0, 1, y]], ...extra });
export function installHost() {
  nativeSideEffects = false;
  const fonts = [], images = [], svgImports = [];
  const page = node("Independent customer document", 0, 0, 0, 0, { type: "PAGE" });
  // PageNode does not inherit BaseNodeMixin in the official SDK.
  page.setPluginData = undefined; page.getPluginData = undefined;
  globalThis.mg = { document: { id: "foreign-document-A", currentPage: page },
    getNodeById() { throw Error("PROHIBITED: resource/template node lookup in production"); },
    createFrame: () => new Node(), createRectangle: () => new Node({ type: "RECTANGLE" }),
    createText: () => new Node({ type: "TEXT" }), createPen: () => new Node({ type: "PEN" }),
    createEllipse: () => new Node({ type: "ELLIPSE" }), createLine: () => new Node({ type: "LINE", _height: 0 }),
    createPolygon: () => new Node({ type: "POLYGON" }), createStar: () => new Node({ type: "STAR" }),
    createNodeFromSvgAsync: async svg => { svgImports.push(svg); return new Node({ svg,
      ...((svg.match(/<path\b/g)||[]).length===1 ? {type:"PEN",_fills:[{type:"SOLID",color:{r:1,g:1,b:1,a:1}}]} : {}),

      _width: Number(svg.match(/<svg[^>]*\bwidth="([\d.]+)"/)?.[1]),
      _height: Number(svg.match(/<svg[^>]*\bheight="([\d.]+)"/)?.[1]) }); },
    createImage: async bytes => { const href = `local-image:${images.length + 1}`; images.push({ bytes: [...bytes], href }); return { href }; },
    loadFontAsync: async font => { fonts.push(structuredClone(font)); }, commitUndo() {}, notify() {},
  };
  return { page, fonts, images, svgImports, enableNativeSideEffects() { nativeSideEffects = true; } };
}
export function visit(root, callback) { callback(root); (root.children || []).forEach(c => visit(c, callback)); }
export function find(root, name) { let result; visit(root, n => { if (n.name === name) result = n; }); return result; }
export const near = (a, b, tolerance = 1e-5) => assert.ok(Math.abs(a - b) <= tolerance, `${a} != ${b}`);
