import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {installHost,node,find,near} from './helpers/asset-host.mjs';
const built=await build({entryPoints:['src/core/title-contrast.ts'],bundle:true,write:false,platform:'node',format:'esm'});
const {recolorContrastTitle}=await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString('base64')}`);
installHost();
const white={type:'SOLID',color:{r:1,g:1,b:1,a:1}},purple={type:'SOLID',color:{r:.43,g:.24,b:.78,a:1}};
const orange={r:1,g:100/255,b:53/255,a:1};
const shape=(name,x,y,w,h,fill=purple,type='PEN')=>node(name,x,y,w,h,{type,fills:[structuredClone(fill)]});
const text=(name,x,y,w,h,fill=white)=>node(name,x,y,w,h,{type:'TEXT',characters:'副标题',fontRanges:[{start:0,end:3,font:{family:'Test',style:'Regular'}}],rangedFills:[{start:0,end:3,fills:[structuredClone(fill)]}]});
const context=()=>({diagnostics:[],warnings:[]});
const last=n=>n.type==='TEXT'?n.rangedFills.at(-1).fills[0]:n.fills[0];
const color=(n,want)=>assert.deepEqual(last(n).color,want,n.name);
const root=node('title',0,0,900,400,{children:[
 shape('standalone white title',0,0,300,90,white),
 node('rotated subtitle',20,120,400,70,{_transform:[[.997,-.07,20],[.07,.997,120]],children:[
  shape('purple panel',0,0,400,70),node('nested label',10,8,380,54,{children:[text('subtitle',0,0,380,54)]})]}),
 node('badge',500,0,90,65,{children:[shape('white heart',0,0,90,65,white),node('discount cluster',10,10,65,40,{children:[text('discount',0,0,65,40,purple)]})]}),
 node('outlined subtitle',0,220,220,50,{children:[shape('outline panel',0,0,220,50),node('outline letters',10,8,200,34,{children:[shape('outline A',0,0,80,34,white),shape('outline B',90,0,80,34,white)]})]}),
 node('masked plain title',400,200,150,90,{children:[node('mask',0,0,150,90,{type:'RECTANGLE',_isMask:true,fills:[{type:'IMAGE',imageRef:'glyph-alpha'}]}),shape('masked white ink',-20,-20,300,160,white,'RECTANGLE')]}),
 node('masked white subtitle',600,200,180,80,{children:[shape('mask panel',0,0,180,80),node('glyph unit',10,10,160,60,{children:[node('sub mask',0,0,160,60,{type:'RECTANGLE',_isMask:true,fills:[{type:'IMAGE',imageRef:'sub-alpha'}]}),shape('sub ink',0,0,160,60,white,'RECTANGLE')]})]})
]});
find(root,'purple panel').effects=[{type:'DROP_SHADOW',color:purple.color,radius:9}];
const before=JSON.stringify(root),copy=root.clone(),ctx=context();await recolorContrastTitle(copy,orange,ctx);
color(find(copy,'standalone white title'),orange);color(find(copy,'purple panel'),orange);color(find(copy,'subtitle'),white.color);
color(find(copy,'white heart'),white.color);color(find(copy,'discount'),orange);
color(find(copy,'outline panel'),purple.color);color(find(copy,'outline A'),white.color);color(find(copy,'outline B'),white.color);
color(find(copy,'masked white ink'),orange);color(find(copy,'mask panel'),purple.color);color(find(copy,'sub ink'),white.color);
assert.equal(find(copy,'mask').fills[0].imageRef,'glyph-alpha');assert.equal(find(copy,'sub mask').fills[0].imageRef,'sub-alpha');
assert.deepEqual(find(copy,'purple panel').effects,find(root,'purple panel').effects);assert.equal(JSON.stringify(root),before);assert.ok(ctx.warnings[0].includes('outlined subtitle'));assert.ok(ctx.warnings[0].includes('masked white subtitle'));
// Reproduce overlapping same-color strokes like the Qixi / night-title art.
// The old per-leaf planner preserved the overlapping pair and recolored the third stroke.
const splitArt=node('whole artistic glyph',0,0,210,120,{children:[
 shape('large stroke',0,0,100,100,white),shape('overlapping small stroke',15,15,50,60,white),
 shape('separate stroke',120,0,40,90,white),
 node('masked stroke',150,0,40,90,{children:[node('alpha mask',0,0,40,90,{type:'RECTANGLE',_isMask:true,fills:[{type:'IMAGE',imageRef:'original-mask'}]}),shape('color surface',-15,0,100,90,white,'RECTANGLE')]})
]});
const splitCtx=context();await recolorContrastTitle(splitArt,orange,splitCtx);
for(const name of ['large stroke','overlapping small stroke','separate stroke','color surface'])color(find(splitArt,name),orange);
assert.equal(splitCtx.warnings.length,0);assert.equal(find(splitArt,'alpha mask').fills[0].imageRef,'original-mask');
// A multicolor art branch rolls back as a whole, including nonoverlapping siblings.
const complex=node('complex artistic word',0,0,220,100,{children:[shape('dark stroke',0,0,100,100),shape('white stroke',20,10,45,70,white),shape('remote white stroke',170,0,35,80,white)]});
const complexBefore=JSON.stringify(complex),complexCtx=context();await recolorContrastTitle(complex,orange,complexCtx);
assert.equal(JSON.stringify(complex),complexBefore);assert.ok(complexCtx.warnings[0].includes('complex artistic word'));
// A bitmap stroke and editable strokes in the same art branch also stay together.
const mixedArt=node('mixed bitmap/vector art',0,0,200,100,{children:[shape('editable stroke',0,0,90,100,white),node('raster stroke',100,0,90,100,{type:'RECTANGLE',fills:[{type:'IMAGE',imageRef:'raster-glyph'}]})]});
const mixedBefore=JSON.stringify(mixedArt);await recolorContrastTitle(mixedArt,orange,context());assert.equal(JSON.stringify(mixedArt),mixedBefore);
// Same-color text and panel are ambiguous already in the source: do not fabricate a pairing.
// Two overlapping eligible backplates must preserve all involved colors and report names.
const ambiguous=node('ambiguous',0,0,250,100,{children:[shape('panel one',0,0,200,70),shape('panel two',0,0,210,75),text('ambiguous label',10,10,170,45)]});
const a=context();await recolorContrastTitle(ambiguous,orange,a);color(find(ambiguous,'panel one'),purple.color);color(find(ambiguous,'panel two'),purple.color);color(find(ambiguous,'ambiguous label'),white.color);assert.ok(a.warnings[0].includes('ambiguous label'));
const bitmap=node('bitmap title',0,0,100,50,{type:'RECTANGLE',fills:[{type:'IMAGE',imageRef:'combined-title'}]});const b=context();await recolorContrastTitle(bitmap,orange,b);assert.equal(bitmap.fills[0].imageRef,'combined-title');assert.ok(b.warnings.length);
const gradient=shape('fading glyph',0,0,100,30,{type:'GRADIENT_LINEAR',gradientStops:[{position:0,color:{...purple.color,a:1}},{position:1,color:{...purple.color,a:0}}]});await recolorContrastTitle(gradient,orange,context());assert.equal(gradient.fills[0].gradientStops[1].color.a,0);near(gradient.fills[0].gradientStops[0].color.g,orange.g);
// A tiny overlap or foreground shape is not a backplate.
const unrelated=node('unrelated',0,0,500,100,{children:[shape('unrelated panel',0,0,200,50),text('outside text',180,0,160,40),shape('foreground shape',180,0,200,60)]});await recolorContrastTitle(unrelated,orange,context());color(find(unrelated,'outside text'),orange);
const imagePanel=node('image panel',0,0,220,80,{children:[shape('bitmap backing',0,0,220,80),node('bitmap lettering',10,10,200,60,{type:'RECTANGLE',fills:[{type:'IMAGE',imageRef:'precomposed-letters'}]})]});
const imageCtx=context();await recolorContrastTitle(imagePanel,orange,imageCtx);color(find(imagePanel,'bitmap backing'),purple.color);assert.ok(imageCtx.warnings[0].includes('image panel'));
const strokeGlyph=node('stroke glyph',0,0,40,40,{type:'PEN',fills:[],strokes:[white]});await recolorContrastTitle(strokeGlyph,orange,context());assert.deepEqual(strokeGlyph.strokes[0].color,orange);
console.log('PASS: whole-artwork recoloring with overlapping strokes, atomic multicolor/image fallback, native subtitle/badge contrast, source/masks/effects/gradient-alpha retained.');
