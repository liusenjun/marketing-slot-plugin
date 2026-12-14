import http from "node:http";
import { randomUUID, createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
const root = process.cwd(), token = randomUUID(), route = `/capture/${token}`;
mkdirSync(resolve(root, "tmp"), { recursive: true });
writeFileSync(resolve(root, "tmp/fixed-capture-endpoint.txt"), `http://127.0.0.1:20682${route}`);
const required = ["home-pulldown-347x416", "delivery-pulldown-346x416", "home-pulldown-521x626-4", "pulldown-small-347x200",
  "hitch-xp-710x150", "hitch-home-350x415", "ride-main-a1-1065x162", "popup-three-coupons-884x1178", "ride-post-trip-popup-884x1178"];
http.createServer(async (req, res) => {
  const reply = (status, data) => { res.writeHead(status, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type", "Access-Control-Allow-Private-Network": "true" }); res.end(JSON.stringify(data)); };
  if (req.url !== route) return reply(404, { error: "Not found" });
  if (req.method === "OPTIONS") return reply(204, {});
  if (req.method !== "POST") return reply(405, { error: "POST required" });
  try {
    const chunks = []; let length = 0;
    for await (const chunk of req) { length += chunk.length; if (length > 40 * 1024 * 1024) throw Error("Bundle exceeds 40 MiB"); chunks.push(chunk); }
    const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (data.schemaVersion !== 1 || !data.modules?.["wechat-claim-order"] || required.some(k => !data.layouts?.[k])) throw Error("Incomplete fixed bundle");
    const serialized = JSON.stringify(data, null, 2) + "\n";
    mkdirSync(resolve(root, "assets/packaged"), { recursive: true });
    writeFileSync(resolve(root, "assets/packaged/fixed-bundle.json"), serialized);
    writeFileSync(resolve(root, "tmp/fixed-capture-receipt.json"), JSON.stringify({ receivedAt: new Date().toISOString(),
      sha256: createHash("sha256").update(serialized).digest("hex"), layouts: required, bytes: Buffer.byteLength(serialized) }, null, 2));
    console.log(`Captured ${required.length} layouts and CTA (${Buffer.byteLength(serialized)} bytes)`);
    reply(200, { ok: true, layouts: required.length });
  } catch (error) { console.error(String(error)); reply(400, { error: String(error) }); }
}).listen(20682, "127.0.0.1", () => console.log("Development capture receiver ready on 127.0.0.1:20682"));
