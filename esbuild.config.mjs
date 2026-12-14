import esbuild from "esbuild";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import { createHash } from "crypto";
import { deflateRawSync } from "zlib";

const mode = process.argv[2];
const isWatch = mode === "watch";
const recoveryPath = process.argv.find(arg => arg.startsWith("--source-recovery="))?.slice("--source-recovery=".length);
const sourceRecovery = recoveryPath ? JSON.parse(readFileSync(recoveryPath, "utf8")) : null;

// Build the sandbox (main.js) and the UI (inlined into ui.html)
const common = {
  bundle: true,
  target: "es2020",
  logLevel: "info",
  sourcemap: false,
};

// Write manifest but PRESERVE the id MasterGo assigns.
// src/manifest.json intentionally has no id; on first import MasterGo
// generates one (and writes it back into dist/manifest.json). We must not
// overwrite that id on rebuild, otherwise the plugin reports "missing id".
function writeManifest() {
  const src = JSON.parse(readFileSync("src/manifest.json", "utf8"));
  let merged = { ...src };
  if (existsSync("dist/manifest.json")) {
    try {
      const dist = JSON.parse(readFileSync("dist/manifest.json", "utf8"));
      if (typeof dist.id === "number" && dist.id > 0) {
        merged.id = dist.id;
      }
    } catch {
      /* ignore malformed dist manifest */
    }
  }
  // Omit the id field entirely when none is assigned yet (id:0 is invalid).
  if (!merged.id || merged.id <= 0) delete merged.id;
  writeFileSync("dist/manifest.json", JSON.stringify(merged, null, 2) + "\n");
}

async function build() {
  const fixedText = readFileSync("assets/packaged/fixed-bundle.json", "utf8");
  const compressedFixedText = deflateRawSync(Buffer.from(fixedText), { level: 9 }).toString("base64");
  const fixed = JSON.parse(fixedText);
  if (fixed.schemaVersion !== 1 || Object.keys(fixed.layouts || {}).length !== 20 || !fixed.modules?.["wechat-claim-order"]) {
    throw Error("固定资源包不完整，禁止生成仍依赖模板的发布包");
  }
  mkdirSync("dist", { recursive: true });
  writeManifest();

  const codeCtx = await esbuild.context({
    ...common,
    entryPoints: ["src/code.ts"],
    outfile: "dist/main.js",
    format: "iife",
    metafile: true,
    define: { __SOURCE_RECOVERY__: JSON.stringify(sourceRecovery) },
    // Keep the captured tree out of startup evaluation. Embed compressed,
    // short string chunks and decompress only when a fixed asset is needed.
    plugins: [{ name: "expand-packaged-assets", setup(build) {
      build.onLoad({ filter: /fixed-bundle\.json$/ }, () => ({
        // Keep the large string literals inside a lazy function. The sandbox
        // must not allocate the captured tree merely to open the panel.
        contents: `export default function getFixedBundleText(){return "deflate:"+[\n${Array.from({ length: Math.ceil(compressedFixedText.length / 16_384) }, (_, i) =>
          JSON.stringify(compressedFixedText.slice(i * 16_384, (i + 1) * 16_384))).join(",\n")}\n].join("");}`,
        loader: "js",
      }));
    } }],
  });

  const uiResult = await esbuild.build({
    ...common,
    entryPoints: ["src/ui.ts"],
    write: false,
    format: "iife",
  });
  const uiJs = uiResult.outputFiles[0].text;

  let uiHtml = readFileSync("src/ui.html", "utf8");
  for (const type of ["wide", "tall", "full"]) {
    const image = readFileSync(`assets/ui/subject-types/${type}.png`).toString("base64");
    uiHtml = uiHtml.replace(`__SUBJECT_IMAGE_${type.toUpperCase()}__`, `data:image/png;base64,${image}`);
  }
  uiHtml = uiHtml.replace("/*__UI_JS__*/", uiJs);
  writeFileSync("dist/ui.html", uiHtml);

  if (isWatch) {
    await codeCtx.watch();
    console.log("esbuild watching...");
  } else {
    const built = await codeCtx.rebuild();
    if (Object.keys(built.metafile.inputs).some(path => path.includes("src/dev/"))) throw Error("开发采集代码不得进入发布包");
    const longestLine = Math.max(...readFileSync("dist/main.js", "utf8").split("\n").map(line => line.length));
    if (longestLine > 200_000) throw Error(`发布包存在超长单行（${longestLine} 字符），插件可能无法启动`);
    if (/getNodeById\s*(?:\?\.|\()/.test(readFileSync("dist/main.js", "utf8"))) throw Error("发布包仍存在外部节点查询");
    if (/\batob\s*\(|\bbtoa\s*\(|\bBuffer\s*\.\s*(?:from|alloc|allocUnsafe|concat|byteLength|isBuffer)\s*\(/.test(readFileSync("dist/main.js", "utf8"))) throw Error("发布包存在宿主沙箱不可用的编解码API");
    writeFileSync("dist/asset-manifest.json", JSON.stringify({ version: fixed.version,
      sha256: createHash("sha256").update(fixedText).digest("hex"), layouts: Object.keys(fixed.layouts),
      modules: Object.keys(fixed.modules), embedded: true, templateRequired: false,
      oneTimeSourceRecovery: !!sourceRecovery,
      subjectProfiles: {
        wide: { available: true, slotCount: 22 },
        tall: { available: true, slotCount: 22,
          rulesSha256: createHash("sha256").update(readFileSync("rules/tall-layout-spec.json")).digest("hex"),
          titleTransformsSha256: createHash("sha256").update(readFileSync("rules/tall-title-transforms.json")).digest("hex"),
          fixedModulesSha256: createHash("sha256").update(readFileSync("rules/tall-fixed-modules.json")).digest("hex") },
        full: { available: false },
      } }, null, 2) + "\n");
    await codeCtx.dispose();
    console.log("build complete → dist/");
  }
}

build().catch((e) => {
  console.error(e);
  process.exit(1);
});
