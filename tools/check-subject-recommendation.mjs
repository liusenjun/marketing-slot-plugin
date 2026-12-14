import assert from 'node:assert/strict';
import vm from 'node:vm';
import { build } from 'esbuild';
import { node, image } from './helpers/input-fixtures.mjs';
const bundle = await build({ entryPoints: ['src/core/subject-recommendation.ts'], bundle: true, write: false, platform: 'node', format: 'cjs' });
const module = { exports: {} };
vm.runInNewContext(bundle.outputFiles[0].text, { module });
const recommend = module.exports.recommendSubjectType;
const hero = node('@hero', { width: 2000, height: 2000, children: [image('内容', { width: 900, height: 500 })] });
const source = node('source', { width: 1242, height: 2688, children: [hero] });
const before = JSON.stringify(source);
assert.equal(recommend(source).recommendation, 'wide', 'empty container padding does not decide the type');
assert.equal(JSON.stringify(source), before, 'recommendation never mutates source layers');
hero.children[0].width = 500; hero.children[0].height = 900;
assert.equal(recommend(source).recommendation, 'tall');
hero.children[0].width = 900;
assert.equal(recommend(source).recommendation, 'full');
hero.children.push(image('hidden', { width: 5000, isVisible: false }), image('transparent', { width: 5000, opacity: 0 }));
assert.equal(recommend(source).recommendation, 'full', 'hidden children cannot distort the measured envelope');
hero.children[0].width = 900; hero.children[0].height = 500;
hero.relativeTransform = [[0, -1, 0], [1, 0, 0]];
assert.equal(recommend(source).recommendation, 'tall', 'source-space rotation determines orientation');
hero.relativeTransform = [[1, 0, 0], [0, 1, 0]];
source.children = [node('wrapper', { relativeTransform: [[0, -1, 0], [1, 0, 0]], children: [hero] })];
assert.equal(recommend(source).recommendation, 'tall', 'nested parent transform is included');
source.children = [hero];
hero.clipsContent = true; hero.width = 500; hero.height = 900;
assert.equal(recommend(source).recommendation, 'full', 'outer clipping intersects child bounds rather than using padded viewport');
hero.clipsContent = false;
source.children.push(node('@hero', { children: [image('another')] }));
assert.equal(recommend(source).recommendation, null, 'multiple visible hero groups require manual choice');
source.children[1].isVisible = false;
assert.equal(recommend(source).recommendation, 'wide');
source.children = [];
assert.equal(recommend(source).recommendation, null);
source.children = [node('@hero')];
assert.equal(recommend(source).recommendation, null, 'empty groups are not recommendations');
source.children = [image('@hero', { width: 500, height: 900 })];
assert.equal(recommend(source).recommendation, 'tall', 'a bitmap hero works without children');
source.children[0].width = NaN;
assert.equal(recommend(source).recommendation, null, 'invalid geometry fails to manual choice');
// Four measured user-labelled samples from 2026-11-25. No raster analysis.
function sample(parts, heroHeight=2304) {
 return node('sample',{width:1242,height:2688,children:[
  node('@hero',{width:1242,height:heroHeight,clipsContent:true,children:parts.map(([x,y,width,height])=>image('组合',{x,y,width,height}))}),
  node('@slot-bottom-safe-area',{x:0,y:2305,width:1242,height:383}),
 ]});
}
for(const [parts,h,expected] of [
 [[[52,1185,1143,795]],2304,'wide'],
 [[[105,737,1113.27,1319.67]],2307,'tall'],
 [[[60,842,1117,1144]],2304,'full'],
 [[[0,969,1242,1334],[332,598,910,1157]],2303,'full'],
]) {
 const input=sample(parts,h), snapshot=JSON.stringify(input);
 assert.equal(recommend(input).recommendation,expected);
 assert.equal(JSON.stringify(input),snapshot);
 input.x=9000;input.y=-4000;
 assert.equal(recommend(input).recommendation,expected,'page position is irrelevant');
 // Uniform scaling of the entire input keeps all dimensionless measurements.
 const rescale=n=>{n.x*=.5;n.y*=.5;n.width*=.5;n.height*=.5;(n.children||[]).forEach(rescale);};
 rescale(input);assert.equal(recommend(input).recommendation,expected);
}
for(const [ratio,expected] of [[1.2,'wide'],[1.199,'full'],[.9,'tall'],[.901,'full']])
 assert.equal(recommend(sample([[10,800,ratio*800,800]])).recommendation,expected,'inclusive ratio boundary');
for(const [w,h,expected] of [[.95,.66,'full'],[.949,.66,'tall'],[.95,.659,'tall']]) {
 const input=sample([[0,400,1242*w,2305*h]]);
 assert.equal(recommend(input).recommendation,expected,'coverage is tested first with both conditions');
}
const shifted=sample([[105,737,1113.27,1319.67]],2307);
shifted.children[0].children[0].y-=100;
assert.equal(recommend(shifted).recommendation,'tall','position alone is not a classification gate');
const padded=sample([[60,842,1117,1144]]);
const declared=padded.children[0].children[0];declared.type='FRAME';declared.clipsContent=true;
declared.children=[image('uncropped bitmap',{x:-300,y:-300,width:2000,height:3000})];
assert.equal(recommend(padded).recommendation,'full','inner composition bounds remain authoritative');
const noSafe=sample([[0,400,1242,1600]]);noSafe.children.pop();
assert.equal(recommend(noSafe).heightFraction,1600/2688,'missing safe area uses full source height');
const masked=sample([[0,800,1000,500]]);masked.children[0].children.push(node('mask',{isMask:true,width:1242,height:2304}));
assert.equal(recommend(masked).recommendation,'wide','mask shape alone does not enlarge subject');
console.log('PASS: four reviewed samples; coverage-first classification, inclusive thresholds, safe area, scale/translation invariance, nested/rotated geometry, hidden/masked layers and source immutability.');
