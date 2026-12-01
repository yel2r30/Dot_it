import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import vm from 'node:vm';

const viewportSource=await readFile(new URL('../js/viewport.js',import.meta.url),'utf8');
const world=vm.runInNewContext(viewportSource.replaceAll('export ','')+
  ';({WORLD_WIDTH,WORLD_HEIGHT,WORLD_BOUNDS,WIRE_SCALE,viewportMetrics,projectPoint,spriteScale})');
const gameSource=await readFile(new URL('../js/game.js',import.meta.url),'utf8');
const Phaser={Math:{Clamp:(value,min,max)=>Math.max(min,Math.min(max,value))}};
const Playground=vm.runInNewContext(gameSource.replace(/^import .*;$/gm,'').replace('export class','class')+
  ';Playground',{...world,Phaser,window:{devicePixelRatio:1},Math,Date});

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
