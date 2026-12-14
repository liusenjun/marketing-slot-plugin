import type { ThemeContext, VirtualNode } from "./types";
import type { MGNode } from "../types/mg";
import { instantiateAsset, packagedModule } from "./packaged-assets";

// Modules are compiled into the plugin; production never resolves template IDs.
export async function cloneFixedModule(v: VirtualNode, ctx: ThemeContext): Promise<MGNode> {
  const spec = packagedModule(v.fixedModuleKey || "");
  const content = await instantiateAsset(spec.root, ctx);
  content.constraints = { horizontal: "START", vertical: "START" };
  const wrapper = mg.createFrame([]); ctx.runtime?.track(wrapper);
  wrapper.name = v.name;
  wrapper.width = spec.bounds.w;
  wrapper.height = spec.bounds.h;
  wrapper.fills = [];
  wrapper.clipsContent = false;
  wrapper.appendChild(content);
  content.x = -spec.bounds.x;
  content.y = -spec.bounds.y;
  wrapper.setPluginData?.("packaged-module-key", v.fixedModuleKey!);
  ctx.diagnostics.push(`固定模组「${v.fixedModuleKey}」：插件内置资源，不读取模板`);
  return wrapper;
}
