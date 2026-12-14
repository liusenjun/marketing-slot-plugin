import type { MGNode } from "../types/mg";
import { outputSlotId } from "./batch-layout";
import { GENERATION_BATCH_META } from "./theme-surface";
// MasterGo PageNode has no plugin-data API. Store links on generated scene
// nodes, never on the page or the input artwork.
const KEY = "resource-source-batch-link";
interface Link { sourceId: string; latestBatchId: string; revision: number }
function outputs(page: MGNode): MGNode[] {
  const result: MGNode[] = [];
  function walk(node: MGNode) {
    if (node.removed || node.type !== "PAGE" && node.width === 1242 && node.height === 2688) return;
    if (outputSlotId(node) && node.getPluginData?.(GENERATION_BATCH_META)) { result.push(node); return; }
    for (const child of node.children || []) walk(child);
  }
  walk(page); return result;
}
function read(node: MGNode): Link | undefined {
  try {
    const value = JSON.parse(node.getPluginData?.(KEY) || "null");
    if (value && typeof value.sourceId === "string" && typeof value.latestBatchId === "string" &&
        Number.isFinite(value.revision)) return value;
  } catch { /* Ignore unrelated or malformed metadata. */ }
}
export function latestSourceBatch(page: MGNode, source: MGNode): string | undefined {
  let latest: Link | undefined;
  for (const node of outputs(page)) {
    const link = read(node);
    if (link?.sourceId === source.id && (!latest || link.revision > latest.revision)) latest = link;
  }
  return latest?.latestBatchId;
}
export function rememberSourceBatch(page: MGNode, source: MGNode, batchId: string): void {
  const nodes = outputs(page), related = nodes.filter(node => read(node)?.sourceId === source.id);
  const previous = related.map(read).filter((link): link is Link => !!link);
  const revision = Math.max(Date.now(), ...previous.map(link => link.revision + 1));
  const encoded = JSON.stringify({ sourceId: source.id, latestBatchId: batchId, revision });
  for (const node of nodes) {
    // Update older outputs' pointer too: deleting the latest batch must not
    // silently make the source target an older batch instead.
    if (node.getPluginData?.(GENERATION_BATCH_META) === batchId || read(node)?.sourceId === source.id) {
      node.setPluginData?.(KEY, encoded);
    }
  }
}
