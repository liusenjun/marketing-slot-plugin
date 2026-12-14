process.on("uncaughtException", error => { console.error(error.message); console.error(error.stack?.split("\n").filter(line => !line.includes("data:text/")).slice(0,8).join("\n")); process.exit(1); });
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { build } from "esbuild";
import { node, installHost, near, multiply, identity } from "./helpers/asset-host.mjs";
async function load(entry) {
  const b = await build({ entryPoints: [entry], bundle: true, write: false, platform: "node", format: "esm" });
  return import(`data:text/javascript;base64,${Buffer.from(b.outputFiles[0].text).toString("base64")}`);
}
const { getAllRules, runRule } = await load("src/core/rule-engine.ts");
const { tallHero, tallTitle, tallLayoutSpec } = await load("src/rules/tall.ts");
const { sourceVehicles, VEHICLE_ONLY_SLOTS } = await load("src/core/hero-vehicles.ts");
const { parseSource } = await load("src/core/source-parser.ts");
const { buildNode } = await load("src/core/node-builder.ts");
const { generateAll } = await load("src/core/generator.ts");
const { packagedLayout } = await load("src/core/packaged-assets.ts");
const host = installHost();
const img = (name,x,y,w,h) => node(name,x,y,w,h,{ type:"RECTANGLE", fills:[{type:"IMAGE",imageRef:name}] });
const angle=-.44*Math.PI/180;
const vehicle = node("鲜花-车",205.21,754.21,903.73,565.46,{children:[
  img("two plus four wheels",0,0,903.73,565.46), node("vehicle mask",0,0,903.73,565.46,{isMask:true}),
  node("editable",10,20,100,40,{type:"TEXT",fontSize:40}),
]});
vehicle.relativeTransform=[[Math.cos(angle),-Math.sin(angle),205.21],[Math.sin(angle),Math.cos(angle),754.21]];
const main=img("new main subject",0,0,1047,1250);
const source = node("tall source",200,300,1242,2688,{ children:[
  node("@bg",0,0,1242,2688,{ children:[img("new background",0,0,1242,2688)] }),
  node("@decor",0,0,1242,2305,{ children:[img("new decor",0,0,100,100)] }),
  node("@hero",0,0,1242,2307,{ children:[node("intact hero",105,737,1113.27,1319.67,{children:[main,vehicle]})] }),
  node("@title",1,363,1241,397,{ children:[img("new title",109,0,1065,397)] }),
  node("@logo",192,191,858,64,{ children:[img("new logo",0,0,858,64)] }),
  node("@slot-bottom-ui",0,1889,1242,418,{ children:[
    node("底部白色过度",0,0,1242,418,{type:"RECTANGLE",fills:[{type:"GRADIENT_LINEAR",gradientStops:[{position:0,color:{r:.6,g:1,b:1,a:0}},{position:.98,color:{r:.6,g:1,b:1,a:1}}]}]}),
    node("编组 3",91,100,1060,280,{children:[img("navigation",0,0,1060,280)]}), img("手",701,239,154.86,134),
  ]}), node("@slot-bottom-safe-area",0,2305,1242,383),
] });
host.page.appendChild(source);
const before=JSON.stringify(source), ctx=await parseSource(source);
const rules=getAllRules("tall"), wide=getAllRules();
assert.equal(rules.length,25);assert.equal(VEHICLE_ONLY_SLOTS.length,3);
assert.equal(rules.find(r=>r.id.startsWith("h5")).height,477);
assert.equal(wide.find(r=>r.id.startsWith("h5")).height,587);
assert.equal(rules.find(r=>r.id.startsWith("home-pulldown-521")).height,624);
assert.throws(()=>getAllRules("full"),/尚未学习/);
assert.equal(sourceVehicles(ctx).node,vehicle,"existing legacy layer is reused without binding");
function records(root,name) {
  const list=[];
  function walk(n,t){for(const c of n.children||[]) {
    const nt=multiply(t,c.relativeTransform||c.transform||identity);
    if(c.name===name) list.push({node:c,t:nt});else walk(c,nt);
  }}walk(root,identity);return list;
}
const widths={"address-710x110":144.23,"hitch-xp-710x150":232.6,"pulldown-small-347x200":149.14};
// Reviewed card measurements, independent of the runtime layout JSON.
const reviewedPulldowns = {
  "home-pulldown-347x416": { hero:[114,105,209,247], cta:[27,344.99,136,47], titleSize:28, subtitleSize:24 },
  "delivery-pulldown-346x416": { hero:[114,105,209,247], cta:[26.92,344.99,135.61,47], titleSize:28, subtitleSize:24 },
  "home-pulldown-521x626-4": { hero:[185,153,308.01,364], cta:[40.53,517.48,204.2,70.5], titleSize:42.16, subtitleSize:36.14 },
};
for(const rule of rules.filter(r=>!r.id.startsWith("delivery-coupon-popup-"))) {
  const s=tallLayoutSpec[rule.id],output=await buildNode(runRule(rule,ctx),ctx);
  near(output.width,rule.width,.01);near(output.height,rule.height,.01);
  const heroes=records(output,"@hero");
  if(s.mode==="no-hero") {assert.equal(heroes.length,0);continue;}
  assert.equal(heroes.length,1,rule.id);
  const {node:h,t}=heroes[0],vehiclesOnly=VEHICLE_ONLY_SLOTS.includes(rule.id);
  const mirror=rule.id==="hitch-xp-710x150"?false:s.mirror;
  near(t[0][2],s.hero.x+(mirror?s.hero.w:0));near(t[1][2],s.hero.y);
  assert.deepEqual(t.map(r=>r.slice(0,2)),mirror?[[-1,0],[0,1]]:[[1,0],[0,1]],rule.id);
  const k=vehiclesOnly?widths[rule.id]/903.73:s.scale??s.hero.h/1319.67;
  assert.equal(records(h,"new main subject").length,vehiclesOnly?0:1,rule.id);
  assert.equal(records(h,"two plus four wheels").length,1,rule.id);
  assert.equal(records(h,"vehicle mask")[0].node.isMask,true);
  near(records(h,"editable")[0].node.fontSize,40*k);
  if(vehiclesOnly) {
    assert.equal(h.clipsContent,true);
    near(h.children[0].width,903.73*k);near(h.children[0].height,565.46*k);
    near(h.children[0].relativeTransform[0][0],Math.cos(angle));
  } else {
    const content=h.children[0];near(content.width,1113.27*k);near(content.height,1319.67*k);
    near(content.x,0);near(content.y,0);
  }
  if(reviewedPulldowns[rule.id]) {
    const expected=reviewedPulldowns[rule.id];
    near(t[0][2],expected.hero[0],.02);near(t[1][2],expected.hero[1],.02);
    near(h.height,expected.hero[3],.02);
    near(h.width,1113.27*expected.hero[3]/1319.67,.02,"content width follows uniform scale, not reference box");
    near(h.children[0].height,expected.hero[3],.02);
    const copy=records(output,"送心意 就是快")[0].node;
    assert.equal(copy.characters,"送心意 就是快");
    assert.deepEqual(copy.fontName,{family:"PingFang SC",style:"Medium"});
    near(copy.fontSize,expected.titleSize);
    const sub=records(output,"七夕发单5折起")[0].node;
    near(sub.fontSize,expected.subtitleSize);
    assert.deepEqual(sub.rangedFills[0].fills[0].color,{r:.6,g:.6,b:.6,a:1});
    const buttons=records(output,"@cta");assert.equal(buttons.length,1);
    const button=buttons[0];
    [button.t[0][2],button.t[1][2],button.node.width,button.node.height].forEach((v,i)=>near(v,expected.cta[i],.02));
    assert.equal(button.node.children.length,1,"no old arrow or nested CTA survives");
    assert.equal(button.node.children[0].characters,"立即领取");
    assert.deepEqual(button.node.effects,[]);
    assert.equal(button.node.fills[0].type,"SOLID");
    assert.deepEqual(button.node.fills[0].color,{r:1,g:100/255,b:53/255,a:1});
    for(const key of ["cornerRadius","topLeftRadius","topRightRadius","bottomLeftRadius","bottomRightRadius"]) near(output[key],0);
    const wideOutput=await buildNode(runRule(wide.find(r=>r.id===rule.id),ctx),ctx);
    for(const key of ["cornerRadius","topLeftRadius","topRightRadius","bottomLeftRadius","bottomRightRadius"])
      assert.equal(wideOutput[key],packagedLayout(rule.id).props[key],"wide card keeps its existing corners");
    assert.equal(runRule(wide.find(r=>r.id===rule.id),ctx).assetReplacements,undefined,"wide card still uses its packaged modules");
  }
  if(rule.popupTheme) {
    assert.equal(records(output,"@资源位固有-下层蒙版")[0].node.isMask,true);
    near(records(output,"@visual-area")[0].node.height,993);
    near(records(output,"@slot-coupon-stack")[0].t[1][2],416);
    near(records(output,"@cta")[0].t[1][2],1016.4);
  }
}
assert.equal(JSON.stringify(source),before);
const generated=await generateAll(source,null,()=>{}, {subjectType:"tall",allowInputIssues:true});
assert.equal(generated.results.length,25);assert.deepEqual(generated.results.filter(r=>r.status==="failed"),[]);
assert.equal(JSON.stringify(source),before,"source content/position and vehicle artwork must stay unchanged");
// AABB overlap can be transparent padding or intentional layering. It is a
// reference observation, not a degraded output; geometry remains untouched.
const overlapping=source.clone();host.page.appendChild(overlapping);
overlapping.children.find(n=>n.name==="@title").x-=400;
const overlapBefore=JSON.stringify(overlapping), overlapCtx=await parseSource(overlapping);
const overlapRule=rules.find(r=>r.id==="home-super-710x180");
const overlapVirtual=runRule(overlapRule,overlapCtx);
assert.ok(overlapVirtual.layoutNotes.some(m=>m.includes("主体")));
assert.deepEqual(overlapVirtual.layoutWarnings,[]);
const overlapBatch=await generateAll(overlapping,[overlapRule.id,"ride-main-a1-1065x162"],()=>{}, {subjectType:"tall",allowInputIssues:true});
const overlapResult=overlapBatch.results.find(r=>r.id===overlapRule.id);
assert.equal(overlapResult.status,"success","rectangular overlap alone is not a warning");
assert.deepEqual(overlapResult.messages,[]);
assert.deepEqual(overlapResult.notes,overlapVirtual.layoutNotes);
assert.equal(overlapBatch.results.find(r=>r.id==="ride-main-a1-1065x162").notes,undefined,"notes stay within their own slot");
assert.equal(JSON.stringify(overlapping),overlapBefore);
const actualOverlapTitle=records(host.page.children.find(n=>n.id===overlapResult.nodeId),"@title")[0];
const expectedOverlapTitle=tallTitle(overlapCtx,overlapRule.id);
near(actualOverlapTitle.t[0][2],expectedOverlapTitle.x);
near(actualOverlapTitle.node.width,expectedOverlapTitle.width);
// A different campaign must retain the learned relationship, rather than be
// refitted into 376.17 x 132.36 (the old home-banner title viewport).
const variant=source.clone();host.page.appendChild(variant);
const variantTitle=variant.children.find(n=>n.name==="@title");
const variantHero=variant.children.find(n=>n.name==="@hero");
const titleImage=variantTitle.children[0];
const artRule=rules.find(r=>r.id==="home-super-710x180");
const titleScale=(13.53/38.5+15.11/43)/2; // matched artwork, not outer boxes
const heroScale=179.46/1319.67;
async function observeVariant(rule=artRule) {
  const state=JSON.stringify(variant), context=await parseSource(variant);
  const virtual=runRule(rule,context), output=await buildNode(virtual,context);
  assert.equal(JSON.stringify(variant),state,"mapping never edits input");
  return {context,virtual,output,title:records(output,"@title")[0],
    art:records(output,"new title")[0],hero:records(output,"@hero")[0],main:records(output,"new main subject")[0]};
}
let previous=await observeVariant();
near(previous.art.node.width,1065*titleScale);near(previous.art.node.height,397*titleScale);
// Mean of the two matched artwork-point translations, applied to the actual
// new-title origin (110,363) in source-frame coordinates.
const expectedTitleX=((534.32-1111.45*titleScale)+(540.13-1127.95*titleScale))/2+110*titleScale;
const expectedTitleY=((20-363*titleScale)+(25.09-377.5*titleScale))/2+363*titleScale;
near(previous.art.t[0][2],expectedTitleX);near(previous.art.t[1][2],expectedTitleY);
assert.equal(previous.title.node.clipsContent,false);
near(previous.title.node.width,previous.art.node.width);
near(previous.title.node.height,previous.art.node.height);
near(tallTitle(previous.context,artRule.id).contentTransform.scale,titleScale);
const firstTitlePosition=previous.art.t.map(r=>r[2]);
titleImage.width=800;titleImage.height=200;
let variantOutput=await observeVariant();
near(variantOutput.art.node.width,800*titleScale);near(variantOutput.art.node.height,200*titleScale);
near(variantOutput.art.t[0][2],firstTitlePosition[0]);near(variantOutput.art.t[1][2],firstTitlePosition[1]);
variantTitle.x+=80;variantTitle.y+=40;variantHero.x+=80;variantHero.y+=40;
const shifted=await observeVariant();
near(shifted.art.t[0][2]-variantOutput.art.t[0][2],80*titleScale);
near(shifted.art.t[1][2]-variantOutput.art.t[1][2],40*titleScale);
near(shifted.main.t[0][2]-variantOutput.main.t[0][2],-80*heroScale);
near(shifted.main.t[1][2]-variantOutput.main.t[1][2],40*heroScale);
variant.x+=12000;variant.y-=5000;
const relocated=await observeVariant();
assert.deepEqual(relocated.art.t,shifted.art.t);assert.deepEqual(relocated.main.t,shifted.main.t);
// Equivalent grouping with different local coordinates is the same design.
const wrapper=node("ordinary wrapper",30,50,1242,1000);variant.appendChild(wrapper);
wrapper.appendChild(variantTitle);variantTitle.x-=30;variantTitle.y-=50;
const wrapped=await observeVariant();assert.deepEqual(wrapped.art.t,relocated.art.t);
// Rotation, text and masks remain native and preserve their relative layout.
const theta=.1,tx=variantTitle.x,ty=variantTitle.y;
variantTitle.relativeTransform=[[Math.cos(theta),-Math.sin(theta),tx],[Math.sin(theta),Math.cos(theta),ty]];
variantTitle.appendChild(node("title mask",109,0,800,200,{isMask:true}));
variantTitle.appendChild(node("editable title line",120,20,400,100,{type:"TEXT",characters:"Campaign title",fontSize:100}));
const rotated=await observeVariant();
near(rotated.art.node.width,800*titleScale);
near(rotated.art.t[0][0],Math.cos(theta));near(rotated.art.t[1][0],Math.sin(theta));
assert.equal(records(rotated.output,"title mask")[0].node.isMask,true);
near(records(rotated.output,"editable title line")[0].node.fontSize,100*titleScale);
// The same affine contract applies to standalone and popup placements.
for(const id of ["splash-1242x2208","popup-three-coupons-884x1178"]) {
  const rule=rules.find(r=>r.id===id),beforeShift=await observeVariant(rule);
  const k=tallTitle(beforeShift.context,id).contentTransform.scale;
  variantTitle.y+=30;
  const afterShift=await observeVariant(rule);
  near(afterShift.art.t[1][2]-beforeShift.art.t[1][2],30*k);
  near(afterShift.art.node.width,800*k);
}
// Oversized content is preserved and reported, never silently shrunk/cropped.
titleImage.width=5000;titleImage.height=1800;
const oversized=await observeVariant();
near(oversized.art.node.width,5000*titleScale);
assert.equal(oversized.title.node.clipsContent,false);
assert.ok(oversized.virtual.layoutWarnings.some(m=>m.includes("标题图层边界超出")));
assert.ok(oversized.virtual.layoutNotes.some(m=>m.includes("按钮")));
const review=await generateAll(variant,[artRule.id,"ride-main-a1-1065x162"],()=>{}, {subjectType:"tall",allowInputIssues:true});
assert.equal(review.results.find(r=>r.id===artRule.id).status,"degraded");
assert.ok(review.results.find(r=>r.id===artRule.id).messages.some(m=>m.includes("标题图层边界超出")));
assert.equal(review.results.find(r=>r.id==="ride-main-a1-1065x162").status,"success","warnings must not leak to another slot");
// Missing/ambiguous independent vehicles use the embedded image, never stop the batch.
vehicle.name="unlabelled image";
assert.equal(sourceVehicles(ctx).kind,"fallback");
assert.equal(ctx.groupNodes["@hero-vehicles"],undefined,"no stale source vehicle");
const fallbackBefore=JSON.stringify(source);
const fallbackBytes=readFileSync("assets/fixed/vehicle-fallback.png");
const fallbackBatch=await generateAll(source,VEHICLE_ONLY_SLOTS,()=>{}, {subjectType:"tall",allowInputIssues:true});
for(const result of fallbackBatch.results) {
  assert.equal(result.status,"degraded");
  assert.ok(result.messages.some(m=>m.includes("内置默认车辆图")));
  const output=host.page.children.find(n=>n.id===result.nodeId);
  const h=records(output,"@hero")[0];
  const car=records(output,"默认车辆组合")[0].node;
  near(car.width,widths[result.id]);near(car.height/car.width,fallbackBytes.readUInt32BE(20)/fallbackBytes.readUInt32BE(16));
  near(car.y+car.height,{"address-710x110":175.52,"hitch-xp-710x150":202.6,"pulldown-small-347x200":92.77}[result.id]);
  assert.deepEqual(h.t.map(r=>r.slice(0,2)),result.id==="address-710x110"?[[-1,0],[0,1]]:[[1,0],[0,1]]);
  const image=host.images.find(i=>i.href===car.fills[0].imageRef);
  assert.deepEqual(Buffer.from(image.bytes),fallbackBytes,"selected image bytes embedded intact");
  assert.equal(records(output,"new main subject").length,0);
}
assert.equal(host.images.filter(i=>Buffer.from(i.bytes).equals(fallbackBytes)).length,1,"default image imported once per document");
assert.equal(JSON.stringify(source),fallbackBefore,"fallback does not insert into or alter input");
const fullOnly=await generateAll(source,["ride-post-trip-popup-884x1178"],()=>{}, {subjectType:"tall",allowInputIssues:true});
assert.equal(fullOnly.results[0].status,"success","whole composition needs no vehicle extraction");
for(const alias of ["出游车辆", "汽车和两轮", "车", "Cars", "my_vehicle_art", "@vehicles"]) {
  vehicle.name=alias;assert.equal(sourceVehicles(ctx).node,vehicle,alias);
}
const duplicate=vehicle.clone();source.children[2].appendChild(duplicate);
assert.equal(sourceVehicles(ctx).kind,"fallback");
assert.equal(ctx.groupNodes["@hero-vehicles"],undefined);
duplicate.name="背景汽车";assert.equal(sourceVehicles(ctx).node,vehicle,"background is not candidate");
vehicle.name="车组合";duplicate.name="@vehicles";
assert.equal(sourceVehicles(ctx).node,duplicate,"explicit name takes priority");
duplicate.remove();
assert.equal(sourceVehicles(ctx).node,vehicle);
for(const props of [{isVisible:false},{opacity:0},{isMask:true},{type:"TEXT"}]) {
  const saved={};for(const key of Object.keys(props)){saved[key]=vehicle[key];vehicle[key]=props[key];}
  assert.equal(sourceVehicles(ctx).kind,"fallback",JSON.stringify(props));
  Object.assign(vehicle,saved);
}
const noise=node("车文案组合",0,0,100,40,{children:[node("车",0,0,100,40,{type:"TEXT"})]});
source.children[2].appendChild(noise);assert.equal(sourceVehicles(ctx).node,vehicle);noise.remove();
// Required image import failure cannot silently succeed with an empty hero.
vehicle.name="unlabelled image";
const createImage=mg.createImage, documentId=mg.document.id;
mg.document.id="fallback-import-failure";mg.createImage=async()=>{throw Error("image import unavailable");};
await assert.rejects(buildNode(tallHero(ctx,"address-710x110"),ctx),/image import unavailable/);
mg.createImage=createImage;mg.document.id=documentId;
vehicle.name="@vehicles";
// Canonical wrapper owns all nested pieces even if a descendant uses the legacy alias.
vehicle.children[0].name="鲜花-车";assert.equal(sourceVehicles(ctx).node,vehicle);vehicle.children[0].name="two plus four wheels";
// Fixed scaling survives a new vehicle aspect ratio; an input's page location is irrelevant.
const first=tallHero(ctx,"pulldown-small-347x200").children[0];vehicle.rescale(.75);source.x+=500;
const changed=tallHero(ctx,"pulldown-small-347x200").children[0];near(first.contentTransform.scale,changed.contentTransform.scale);
console.log("PASS: 25 tall outputs without bindings; 3 vehicles-only + 18 whole compositions + 3 coupon popups; native masks/text/clipping; aliases, missing/ambiguous fallback, embedded image and import failure, constant scale, intact source.");
console.log("PASS: title/hero affine mapping across size, position, rotation and nesting; actual-content frames; preserved masks/text; overflow warnings and non-warning overlap notes; fixed-copy cards unchanged.");
