import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import vm from 'node:vm';
const viewportSource=await readFile(new URL('../js/viewport.js',import.meta.url),'utf8');
const world=vm.runInNewContext(viewportSource.replaceAll('export ','')+';({viewportMetrics,projectPoint,spriteScale})');
test('camera uses one physical scale and a DPR-sized backing store',()=>{
  for(const [width,height] of [[1280,720],[1366,768],[1920,1080],[2560,1440],[3840,2160],[3440,1440]])
  for(const dpr of [1,1.25,1.5]) {
    const v=world.viewportMetrics(width,height,dpr);
    assert.equal(v.pixelWidth,Math.round(width*dpr));assert.equal(v.pixelHeight,Math.round(height*dpr));
    const a=world.projectPoint(v,960,540),b=world.projectPoint(v,1060,640);
    assert.ok(Math.abs((b.x-a.x)/width*v.pixelWidth-(b.y-a.y)/height*v.pixelHeight)<1e-8);
  }
});
test('nearest integer rendering scale only snaps within rounding tolerance',()=>{
  assert.equal(world.spriteScale(4,1),4);
  assert.ok(Math.abs(world.spriteScale(4,.666666)-4)<.0001);
  assert.ok(Math.abs(world.spriteScale(4,.5001)*.5001-2)<.0001);
});
test('shared native sprites retain source pixel dimensions and v1 remains readable',async()=>{
  const source=await readFile(new URL('../js/plaza-appearance.js',import.meta.url),'utf8');
  const draws=[];let atlas;
  const context=new Proxy({drawImage:(...args)=>draws.push(args)}, {get:(target,key)=>target[key]??(()=>{})});
  const doc={createElement:()=>{
    atlas={width:0,height:0,getContext:()=>context,toDataURL:()=>{
      const bytes=Buffer.alloc(24);bytes.write('IHDR',12);
      bytes.writeUInt32BE(atlas.width,16);bytes.writeUInt32BE(atlas.height,20);
      return 'data:image/png;base64,'+bytes.toString('base64');
    }};
    return atlas;
  }};
  class TestImage {async decode(){this.width=atlas.width;this.height=atlas.height;}}
  const api=vm.runInNewContext(source.replaceAll('export ','')+';({packPlazaAppearance,unpackPlazaAppearance})',
    {document:doc,Image:TestImage,atob:s=>Buffer.from(s,'base64').toString('binary'),Uint8Array,DataView});
  const data={width:48,height:48,columns:6,image:{},sourceFacing:'right',
    animations:{idle:{start:0,count:6,fps:4},walk:{start:12,count:6,fps:8}}};
  const packed=api.packPlazaAppearance(data);
  assert.equal(JSON.parse(packed).version,2);
  assert.ok(draws.every(args=>args[3]===args[7]&&args[4]===args[8]));
  const decoded=await api.unpackPlazaAppearance(packed);
  assert.equal(decoded.worldScale,2);
  const legacy=JSON.parse(packed);
  legacy.version=1;legacy.size=48;legacy.world=96;
  atlas.width=576;atlas.height=48;legacy.png=atlas.toDataURL();
  assert.equal((await api.unpackPlazaAppearance(JSON.stringify(legacy))).worldScale,2);
});

