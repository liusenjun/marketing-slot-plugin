import type { SlotRule, ThemeContext, VirtualNode } from "./types";
import { tallRules } from "../rules/tall";
import { registeredRules } from "../rules";

// Run a single rule with isolation; returns the VNT or throws.
export function runRule(rule: SlotRule, ctx: ThemeContext): VirtualNode {
  const vnt = rule.build(ctx);
  preserveDecorHeroLayerOrder(vnt, ctx);
  validateGeometry(vnt);
  return vnt;
}

// The target rule owns the fixed-layer order (Title, Logo, bottom UI, copy,
// masks). Only Decor's relationship to Hero follows the source composition.
// Keep below-Hero Decor at the rule's original Decor slot, and put above-Hero
// Decor immediately after Hero; every cloned subtree remains intact.
function preserveDecorHeroLayerOrder(root: VirtualNode, ctx: ThemeContext): void {
  if (!root.children) return;
  const hero = root.children.find(node => node.groupKey === "@hero");
  if (!hero) return;
  const decor = root.children.filter(node => node.groupKey && ctx.decorKeys.includes(node.groupKey));
  if (!decor.length) return;
  const ranks = new Map(ctx.groupOrder.map((key, index) => [key, index]));
  const heroRank = ranks.get("@hero") ?? Infinity;
  decor.sort((a, b) => (ranks.get(a.groupKey!) ?? Infinity) - (ranks.get(b.groupKey!) ?? Infinity));
  const below = decor.filter(node => (ranks.get(node.groupKey!) ?? Infinity) < heroRank);
  const above = decor.filter(node => !below.includes(node));
  const firstDecorIndex = root.children.findIndex(node => decor.includes(node));
  const fixed = root.children.filter(node => !decor.includes(node));
  if (below.length) fixed.splice(Math.min(firstDecorIndex, fixed.indexOf(hero)), 0, ...below);
  fixed.splice(fixed.indexOf(hero) + 1, 0, ...above);
  root.children = fixed;
}

// Basic geometry sanity check (no NaN/negative dimensions).
function validateGeometry(node: VirtualNode): void {
  if (node.width !== undefined && (Number.isNaN(node.width) || node.width < 0)) {
    throw new Error(`节点 ${node.name} 宽度非法`);
  }
  if (node.height !== undefined && (Number.isNaN(node.height) || node.height < 0)) {
    throw new Error(`节点 ${node.name} 高度非法`);
  }
  (node.children || []).forEach(validateGeometry);
}

export function getAllRules(type: import("./types").SubjectType = "wide"): SlotRule[] {
  if (type !== "wide" && type !== "tall") throw Error("该主体类型尚未学习模板");
  return type === "tall" ? tallRules : registeredRules;
}
