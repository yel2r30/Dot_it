import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {test} from 'node:test';

const read=path=>readFile(new URL('../js/'+path,import.meta.url),'utf8');
const moduleApi=async(path,names)=>vm.runInNewContext((await read(path)).replaceAll('export ','')+';({'+names+'})');
const geometry=await moduleApi('spaces.js','SPACES,canStand,standInSpace,moveInSpace');
const viewport=await moduleApi('viewport.js','WORLD_WIDTH,WORLD_HEIGHT,WORLD_BOUNDS,WIRE_SCALE,viewportMetrics,projectPoint,spriteScale');
const combat=await moduleApi('combat.js','MAX_HP,ATTACK_COOLDOWN,HIT_FLASH_MS,DUMMY_FLASH_MS,TRAINING_DUMMY,attackHits,deathDuration,editingTarget,gamePointerAttack,gameKeyAction');
let clock=100000;
const doc={activeElement:null};
const Phaser={Math:{Clamp:(v,min,max)=>Math.max(min,Math.min(max,v))},Input:{Keyboard:{JustDown:key=>{const down=!!key?.down; if(key)key.down=false;return down;}}},Animations:{Events:{ANIMATION_COMPLETE:'complete'}}};
const Playground=vm.runInNewContext((await read('game.js')).replace(/^import .*;$/gm,'').replace('export class','class')+';Playground',
  {...viewport,...geometry,...combat,Phaser,Math,Date:{now:()=>clock},window:{devicePixelRatio:1},document:doc});

function sprite(x=800,y=500,key='dotit-idle-frame-0') {
  return {x,y,height:48,originY:1,scaleX:4,scaleY:4,visible:true,texture:{key},anims:{isPlaying:false,stop(){this.isPlaying=false;}},
    setPosition(x,y){this.x=x;this.y=y;return this;},setOrigin(x,y){this.originY=y;return this;},
    setScale(v){this.scaleX=this.scaleY=v;return this;},setDepth(){return this;},setAlpha(){return this;},
    setFlipX(v){this.flipX=v;return this;},setVisible(v){this.visible=v;return this;},setTint(v){this.tint=v;return this;},
    clearTint(){this.tint=null;return this;},setTexture(key){this.texture.key=key;return this;},
    play(key){this.played=key;this.anims.isPlaying=true;return this;},on(name,callback){this.complete=callback;return this;},
    destroy(){this.destroyed=true;}};
}
const label=()=>({text:'',element:{setAttribute(){},removeAttribute(){}},setPosition(){return this;},setText(v){this.text=v;return this;},destroy(){}});
function client(animations={}) {
  const p=Object.assign(Object.create(Playground.prototype),{
    x:800,y:500,spaceKey:'room-plaza',nextAttackAt:0,player:sprite(),state:'IDLE',facing:'right',animationType:'idle',
    frameData:{width:48,height:48,sourceFacing:'right',animations:{idle:{start:0,count:1,fps:4},walk:{start:1,count:1,fps:8},attack:{start:2,count:1,fps:10},...animations}},
    plazaCombat:{hp:3,sequence:0,nextAttackAt:0,flashMs:0},frameTop:new Map(),plazaPlayers:new Map(),
    view:viewport.viewportMetrics(1920,1080,1),oneShot:null,dead:false,idleElapsedMs:0,nextSpecialMs:30000,
    cursors:Object.fromEntries(['left','right','up','down'].map(k=>[k,{isDown:false}])),
    keys:Object.fromEntries('WASDJLR'.split('').map(k=>[k,{isDown:false}])),
    notifyState(){},renderScreenLabels(){},updateCamera(){},createRip:(x,y)=>sprite(x,y,'rip'),
    createPlazaName:label,createPlazaHearts:label,
    scene:{add:{sprite:(x,y,key)=>sprite(x,y,key)}}
  });
  p.plazaDemo={data:p.frameData};
  p.dummy=sprite(combat.TRAINING_DUMMY.x,combat.TRAINING_DUMMY.y,'training-dummy');
  return p;
}

test('space geometry blocks walls, windows, exterior and furniture while allowing sofa and bed',()=>{
  for(const [space,x,y,allowed] of [
    ['room-lobby',960,800,true],['room-lobby',960,400,false],['room-lobby',150,500,false],
    ['room-lobby',150,650,true],['room-lobby',300,780,false],
    ['room-private',960,700,true],['room-private',200,350,true],['room-private',200,200,false],
    ['room-private',1800,950,false],['room-private',80,850,false],['room-private',1500,450,false]
  ]) assert.equal(geometry.canStand(space,x,y),allowed,space+': '+x+','+y);
  const bed=geometry.SPACES['room-private'].furniture.find(f=>f.id==='bed');
  bed.walkable=false;assert.equal(geometry.canStand('room-private',200,350),false);bed.walkable=true;
});

test('substep foot movement cannot tunnel through furniture or walls',()=>{
  let point=geometry.moveInSpace('room-lobby',{x:150,y:780},{x:550,y:780});
  assert.ok(point.x<205);assert.equal(point.y,780);
  point=geometry.moveInSpace('room-lobby',{x:150,y:800},{x:150,y:100});
  assert.ok(point.y>=602&&point.y<610);
  point=geometry.moveInSpace('room-private',{x:200,y:600},{x:200,y:350});
  assert.ok(Math.abs(point.y-350)<.00001);
});

const sizes=[[1280,720],[1366,768],[1920,1080],[2560,1440],[3840,2160],[2560,1080],[3440,1440],[390,844]];
test('background, camera and foot masks share uniform scale at every viewport and DPR',()=>{
  for(const size of sizes)for(const dpr of [1,1.25,1.5]) {
    const view=viewport.viewportMetrics(...size,dpr);
    assert.ok(view.worldWidth<=1920.001&&view.worldHeight<=1080.001);
    assert.equal(view.pixelWidth,Math.round(size[0]*dpr));
    const p=client();p.view=view;p.x=1800;p.y=900;
    p.scene.cameras={main:{centerOn(){}}};Playground.prototype.updateCamera.call(p);
    const pixel=viewport.projectPoint(view,p.x,p.y);
    assert.ok(pixel.x>=0&&pixel.x<=view.width&&pixel.y>=0&&pixel.y<=view.height);
    assert.equal(geometry.canStand('room-lobby',150,650),true);
    const imageScale=Math.max(1920/1672,1080/941);
    assert.ok(imageScale*1672>=view.worldWidth&&imageScale*941>=view.worldHeight);
  }
});

test('sprite foot anchor is independent of frame size, padding and facing',()=>{
  const p=client();p.x=800;p.y=700;
  p.frameData.animations.attack={image:{},width:96,height:64,anchorX:36,anchorY:60,sourceFacing:'right'};
  p.animationType='attack';p.positionSprite();
  assert.equal(p.player.y+(60-32)*p.player.scaleY,700);
  assert.equal(p.player.x+(36-48)*p.player.scaleX,800);
  p.facing='left';p.positionSprite();
  assert.equal(p.player.x-(36-48)*p.player.scaleX,800);
  const demo=p.roomDemoData({width:288},{idle:[0,6],walk:[12,6]});
  assert.equal(demo.anchorY,39);
  p.frameData=demo;p.animationType='idle';p.positionSprite();
  assert.equal(p.player.y+(39-24)*p.player.scaleY,700);
});

test('J and pointer requests share cooldown; UI clicks and typing never attack',()=>{
  const p=client();let sent=0;p.onCombatChange=()=>sent++;
  clock=100000;p.keys.J.down=true;p.update(16);assert.equal(sent,1);
  assert.equal(p.requestAttack(),false);clock+=449;assert.equal(p.requestAttack(),false);
  clock++;p.oneShot=null;assert.equal(p.requestAttack(),true);assert.equal(sent,2);
  const canvas={};
  assert.equal(combat.gamePointerAttack({button:0,target:canvas},canvas),true);
  assert.equal(combat.gamePointerAttack({button:0,target:{}},canvas),false);
  assert.equal(combat.gamePointerAttack({button:2,target:canvas},canvas),false);
  assert.equal(combat.gamePointerAttack({button:0,target:canvas,defaultPrevented:true},canvas),false);
  assert.equal(combat.gameKeyAction({code:'KeyR',key:'r'}),'revive');
  assert.equal(combat.gameKeyAction({code:'KeyJ',key:'j'}),'attack');
  assert.equal(combat.gameKeyAction({code:'KeyK',key:'k'}),null);
  assert.equal(combat.gameKeyAction({code:'KeyJ',target:{closest:()=>true}}),null);
  assert.equal(combat.gameKeyAction({code:'KeyJ',repeat:true}),null);
  assert.equal(combat.gameKeyAction({code:'KeyR',ctrlKey:true}),null);
  doc.activeElement={closest:()=>true};clock+=1000;p.keys.J.down=true;p.update(16);assert.equal(sent,2);
  doc.activeElement=null;
  p.keys.K={down:true,isDown:true};p.update(16);assert.equal(p.plazaCombat.hp,3);
  assert.notEqual(p.player.played,'dotit-damage');
});

test('fallback hit flashes red for 200ms and restores original tint',()=>{
  const p=client();assert.equal(p.takePlazaStrike({x:380,y:250,flip:false}),true);
  assert.equal(p.plazaCombat.hp,2);assert.equal(p.plazaCombat.flashMs,200);
  p.update(25);assert.equal(p.player.tint,0xff5555);
  p.update(175);assert.equal(p.player.tint,null);assert.equal(p.plazaCombat.flashMs,0);
});

test('registered hit animation plays and actual death becomes RIP once, with immediate revival',()=>{
  const p=client({damage:{start:3,count:2,fps:10},death:{start:5,count:2,fps:10}});
  const hit={x:380,y:250,flip:false};p.takePlazaStrike(hit);
  assert.equal(p.player.played,'dotit-damage');assert.equal(p.plazaCombat.flashMs,0);
  p.takePlazaStrike(hit);p.takePlazaStrike(hit);assert.equal(p.dead,true);
  assert.equal(p.player.played,'dotit-death');assert.equal(p.requestAttack(),false);
  const x=p.x;p.keys.D.isDown=true;p.update(100);assert.equal(p.x,x);
  p.update(100);assert.equal(p.player.visible,false);assert.equal(p.rip.texture.key,'rip');
  assert.equal(p.state,'RIP');assert.equal(p.plazaPose().hp,0);
  const rip=p.rip;p.update(1000);assert.equal(p.rip,rip);
  p.keys.R.down=true;p.update(16);assert.equal(p.dead,false);assert.equal(p.rip,null);
  assert.equal(p.plazaCombat.hp,3);assert.equal(p.player.visible,true);assert.equal(rip.destroyed,true);
});

test('missing death animation transitions directly to RIP',()=>{
  const p=client();for(let i=0;i<3;i++)p.takePlazaStrike({x:380,y:250,flip:false});
  assert.equal(p.dead,true);assert.equal(p.player.visible,false);assert.ok(p.rip);
});

test('two clients reproduce hit, one-shot death, persistent RIP, late join and revive from poses',()=>{
  const animations={damage:{start:3,count:2,fps:10},death:{start:5,count:2,fps:10}};
  const a=client(animations),b=client(animations),id='peer';
  const pose=()=>({...a.plazaPose(),nickname:'test',session:'same',at:clock});
  b.showPlazaPlayer(id,pose());const peer=b.plazaPlayers.get(id);
  a.takePlazaStrike({x:380,y:250,flip:false});b.showPlazaPlayer(id,pose());
  assert.equal(peer.sprite.played,'plaza-demo-damage');
  a.takePlazaStrike({x:380,y:250,flip:false});a.takePlazaStrike({x:380,y:250,flip:false});
  b.showPlazaPlayer(id,pose());assert.equal(peer.dead,true);assert.equal(peer.sprite.played,'plaza-demo-death');
  b.update(200);assert.equal(peer.sprite.visible,false);assert.ok(peer.rip);
  const rip=peer.rip;b.showPlazaPlayer(id,pose());assert.equal(peer.rip,rip);
  const late=client(animations);late.showPlazaPlayer(id,pose());assert.ok(late.plazaPlayers.get(id).rip);
  a.revivePlazaPlayer();b.showPlazaPlayer(id,pose());assert.equal(peer.dead,false);assert.equal(peer.rip,null);
  assert.equal(peer.sprite.visible,true);assert.equal(peer.hp,3);
});

test('dummy turns into an alpha-preserving white texture on both clients, never loses HP and retriggers',()=>{
  const a=client(),b=client();const strike={x:650,y:360,flip:false};
  for(let i=0;i<20;i++) {
    assert.equal(a.hitTrainingDummy(strike),true);b.receiveStrike(strike);
    assert.equal(a.dummy.texture.key,'training-dummy-white');assert.equal(b.dummy.texture.key,'training-dummy-white');
    a.update(100);a.hitTrainingDummy(strike);a.update(100);assert.equal(a.dummy.texture.key,'training-dummy-white');
    a.update(50);b.update(150);assert.equal(a.dummy.texture.key,'training-dummy');
    assert.equal(a.plazaCombat.hp,3);assert.equal(b.plazaCombat.hp,3);assert.equal(a.dead,false);
  }
});
