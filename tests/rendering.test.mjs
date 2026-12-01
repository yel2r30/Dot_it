import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import vm from 'node:vm';

const viewportSource=await readFile(new URL('../js/viewport.js',import.meta.url),'utf8');
const world=vm.runInNewContext(viewportSource.replaceAll('export ','')+
  ';({WORLD_WIDTH,WORLD_HEIGHT,WORLD_BOUNDS,WIRE_SCALE,viewportMetrics,projectPoint,spriteScale})');
const gameSource=await readFile(new URL('../js/game.js',import.meta.url),'utf8');
const Phaser={Math:{Clamp:(value,min,max)=>Math.max(min,Math.min(max,value))},Input:{Keyboard:{JustDown:()=>false}}};
const Playground=vm.runInNewContext(gameSource.replace(/^import .*;$/gm,'').replace('export class','class')+
  ';Playground',{...world,Phaser,window:{devicePixelRatio:1},Math,Date,document:{activeElement:null}});

const screens=[[1280,720],[1366,768],[1920,1080],[2560,1440],[3840,2160],[2560,1080],[3440,1440],[390,844]];
const density=[1,1.25,1.5];

function client(view) {
  const sprite={scaleX:4,scaleY:4,anims:{stop(){}},setTint(){},clearTint(){},setAlpha(){}};
  return Object.assign(Object.create(Playground.prototype),{
    x:800,y:500,view,player:sprite,plazaDemo:{},plazaCombat:{hp:3},
    frameData:{width:48,height:48},resetInactivity(){},notifyState(){},
    startOneShot(type){if(type==='death') this.dead=true;return true;},
    playAnimation(type){this.animationType=type;}
  });
}

test('all screen and display scales retain the complete 1920x1080 play area',()=>{
  for(const [width,height] of screens) for(const dpr of density) {
    const view=world.viewportMetrics(width,height,dpr);
    const start=world.projectPoint(view,0,0);
    const end=world.projectPoint(view,1920,1080);
    assert.ok(start.x>=-.01&&start.y>=-.01);
    assert.ok(end.x<=width+.01&&end.y<=height+.01);
    assert.equal(view.pixelWidth,Math.round(width*dpr));
    assert.equal(view.pixelHeight,Math.round(height*dpr));
    const image={width:1672,height:941};
    const scale=Math.max(view.worldWidth/image.width,view.worldHeight/image.height);
    assert.ok(image.width*scale>=view.worldWidth-.01);
    assert.ok(image.height*scale>=view.worldHeight-.01);
  }
});

test('the same wire position and hit outcome are independent of viewport and density',()=>{
  for(const screen of screens) for(const dpr of density) {
    const player=client(world.viewportMetrics(...screen,dpr));
    assert.equal(player.plazaPose().x,400);
    assert.equal(player.plazaPose().y,250);
    assert.equal(player.takePlazaStrike({x:380,y:250,flip:true}),false);
    for(const hp of [2,1,0]) {
      assert.equal(player.takePlazaStrike({x:380,y:250,flip:false}),true);
      assert.equal(player.plazaCombat.hp,hp);
    }
    assert.equal(player.dead,true);
    player.revivePlazaPlayer();
    assert.equal(player.dead,false);
    assert.equal(player.plazaCombat.hp,3);
    player.x=3000;
    player.y=-1;
    player.constrainPlayer();
    assert.equal(player.x,1864);
    assert.equal(player.y,56);
  }
});

test('resizing never changes world position, movement bounds, or sends movement',()=>{
  const player=client(world.viewportMetrics(1920,1080,1));
  player.mount={getBoundingClientRect:()=>({width:1280,height:900})};
  player.scene={cameras:{main:{setViewport(){},setZoom(){},centerOn(){}}}};
  player.instance={scale:{resize(){}}};
  player.background={texture:{getSourceImage:()=>({width:1672,height:941})},setScale(){}};
  player.updateRenderScales=()=>{};
  player.renderScreenLabels=()=>{};
  player.notifyState=()=>{throw new Error('resize must not send movement');};
  for(const expanded of [false,true,false]) {
    player.expanded=expanded;
    player.resizeViewport();
    assert.equal(player.x,800);
    assert.equal(player.y,500);
    assert.equal(player.plazaPose().x,400);
  }
});

test('nearest integer rendering scale only snaps within rounding tolerance',()=>{
  assert.equal(world.spriteScale(4,1),4);
  assert.ok(Math.abs(world.spriteScale(4,.666666)-4)<.0001);
  assert.ok(Math.abs(world.spriteScale(4,.5001)*.5001-2)<.0001);
});

test('head labels use alpha bounds rather than padded texture bounds',()=>{
  const player=client(world.viewportMetrics(1920,1080,1));
  player.frameTop=new Map([['padded',18]]);
  let position;
  player.positionPlazaHearts({x:800,y:500,height:64,originY:.5,scaleY:4,texture:{key:'padded'}},
    {setPosition:(x,y)=>{position={x,y};}});
  assert.equal(position.x,800);
  assert.equal(position.y,438);
});

test('two viewport clients move at the same speed and exchange identical world poses',()=>{
  const clients=[client(world.viewportMetrics(1280,720,1.25)),client(world.viewportMetrics(3440,1440,1.5))];
  for(const p of clients) {
    p.frameData.animations={idle:{},walk:{}};
    p.keys=Object.fromEntries('WASDJKLR'.split('').map(k=>[k,{isDown:k==='D'}]));
    p.cursors=Object.fromEntries(['left','right','up','down'].map(k=>[k,{isDown:false}]));
    p.renderScreenLabels=()=>{};p.positionSprite=()=>{};p.setFacing=direction=>{p.facing=direction;};
    for(let frame=0;frame<60;frame++) p.update(1000/60);
  }
  assert.ok(Math.abs(clients[0].x-1080)<.001);
  assert.equal(clients[0].x,clients[1].x);
  assert.equal(clients[0].plazaPose().x*world.WIRE_SCALE,1080);
  for(const p of clients) {
    p.roomPreviousData={};p.player.texture={key:'dotit-idle-frame-0'};p.player.flipX=false;
    assert.equal(p.roomPose().x,540);
    p.x=3000;p.update(16);assert.equal(p.x,1864);
  }
});

test('attack edge and facing rules stay identical on every viewport',()=>{
  for(const size of screens) for(const dpr of density) {
    for(const [x,y,flip,hit] of [
      [316,250,false,true],[315,250,false,false],[484,250,true,true],
      [485,250,true,false],[400,212,false,true],[400,211,false,false]
    ]) {
      const p=client(world.viewportMetrics(...size,dpr));
      assert.equal(p.takePlazaStrike({x,y,flip}),hit);
    }
  }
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
