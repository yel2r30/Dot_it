import { WORLD_WIDTH, WORLD_HEIGHT, WORLD_BOUNDS, WIRE_SCALE, viewportMetrics, projectPoint, spriteScale } from './viewport.js?v=spaces-combat-1';
import { standInSpace, moveInSpace } from './spaces.js?v=1';
import { MAX_HP, ATTACK_COOLDOWN, HIT_FLASH_MS, DUMMY_FLASH_MS, TRAINING_DUMMY, attackHits, deathDuration, editingTarget, gamePointerAttack, gameKeyAction } from './combat.js?v=2';


// Dot_it DEV-001 — Phaser scene for the local player.
const GAME_WIDTH = WORLD_WIDTH;
const GAME_HEIGHT = WORLD_HEIGHT;
const PLAZA_NAME_OFFSET = 8;
const PLAZA_PREDICTION_MS = 260;
const PLAZA_POSITION_SMOOTH_MS = 75;
const PLAYER_SPEED = 280;
const PLAZA_MAX_HP = MAX_HP;
const PLAZA_ATTACK_COOLDOWN = ATTACK_COOLDOWN;
export class Playground {
  constructor(mount, onUpdate) {
    if (!window.Phaser) throw new Error('게임 엔진을 불러오지 못했습니다. 인터넷 연결 후 새로고침해 주세요.');
    this.onUpdate = onUpdate;
    this.mount=mount;
    this.expanded=false;
    this.screenLabels=new Set();
    this.movementBounds=WORLD_BOUNDS;
    this.spaceKey='room-lobby';
    this.nextAttackAt=0;
    this.frameData = null;
    this.frameKeys = [];
    this.frameTop = new Map();
    this.animKeys = [];
    this.player = null;
    this.state = 'IDLE';
    this.facing = 'right';
    this.oneShot = null;
    this.dead = false;
    this.deathMs=0;
    this.rip?.destroy();this.rip=null;
    this.idleElapsedMs = 0;
    this.nextSpecialMs = 30000;
    this.moving = false;
    this.instance = new Phaser.Game({
      type: Phaser.AUTO,
      parent: mount,
      width: GAME_WIDTH,
      height: GAME_HEIGHT,
      backgroundColor: '#293f46',
      render: { pixelArt: false, antialias: true, roundPixels: true },
      scale: { mode: Phaser.Scale.NONE },
      input: { keyboard: true },
      scene: { preload: () => this.preload(), create: () => this.create(), update: (_t, dt) => this.update(dt) }
    });
  }
  preload() {
    const scene=this.instance.scene.scenes[0];
    scene.load.image('room-lobby','./assets/backgrounds/lobby.png');
    scene.load.image('room-private','./assets/backgrounds/private-room.png');
    scene.load.image('room-plaza','./assets/backgrounds/plaza.png');
    scene.load.image('combat-art','./assets/objects/combat-art.png');
  }
  setRoomBackground(key) {
    this.spaceKey=key;
    this.background.setTexture(key);
    if(this.player) {this.constrainPlayer();this.positionSprite();}
    this.dummy?.setVisible(key==='room-plaza');
    this.resizeViewport();
  }
  setExpanded(expanded) {
    this.expanded=expanded;
    this.resizeViewport();
  }
  resizeViewport() {
    if (!this.scene || !this.background) return;
    const bounds=this.mount.getBoundingClientRect();
    const view=viewportMetrics(bounds.width,bounds.height,window.devicePixelRatio);
    const previous=this.view;
    this.view=view;
    if (!previous || previous.pixelWidth!==view.pixelWidth || previous.pixelHeight!==view.pixelHeight) {
      this.instance.scale.resize(view.pixelWidth,view.pixelHeight);
    }
    const camera=this.scene.cameras.main;
    camera.setViewport(0,0,view.pixelWidth,view.pixelHeight);
    camera.setZoom(view.zoom);
    camera.roundPixels=true;
    this.updateCamera();
    const image=this.background.texture.getSourceImage();
    this.background.setScale(Math.max(GAME_WIDTH/image.width,GAME_HEIGHT/image.height));
    this.updateRenderScales();
    this.renderScreenLabels();
  }
  updateCamera() {
    if(!this.view) return;
    const view=this.view;
    const centerX=Phaser.Math.Clamp(this.x??GAME_WIDTH/2,view.worldWidth/2,GAME_WIDTH-view.worldWidth/2);
    const centerY=Phaser.Math.Clamp((this.y??GAME_HEIGHT/2)-64,view.worldHeight/2,GAME_HEIGHT-view.worldHeight/2);
    view.left=centerX-view.worldWidth/2;
    view.top=centerY-view.worldHeight/2;
    this.scene.cameras.main.centerOn(centerX,centerY);
  }
  watchDisplayDensity() {
    const refresh=()=>this.resizeViewport();
    window.addEventListener('resize',refresh);
    window.visualViewport?.addEventListener('resize',refresh);
    const watch=()=>{
      this.densityQuery=window.matchMedia('(resolution: '+window.devicePixelRatio+'dppx)');
      this.densityListener=()=>{refresh();watch();};
      this.densityQuery.addEventListener('change',this.densityListener,{once:true});
    };
    watch();
    this.instance.events.once('destroy',()=>{
      window.removeEventListener('resize',refresh);
      window.visualViewport?.removeEventListener('resize',refresh);
      this.densityQuery?.removeEventListener('change',this.densityListener);
      this.mount.removeEventListener('pointerdown',this.pointerAttack);
      window.removeEventListener('keydown',this.keyboardAction);
      for (const label of [...this.screenLabels]) label.destroy();
      this.labelLayer?.remove();
    });
  }
  updateRenderScales() {
    const zoom=this.view?.zoom ?? 1;
    if (this.player) {
      const base=Math.min(4,96/Math.max(this.frameData.width,this.frameData.height))*WIRE_SCALE;
      this.player.setScale(spriteScale(base,zoom));
      this.positionSprite();
    }
    if (this.roomPlayer) this.roomPlayer.setScale(spriteScale(4,zoom));
    for (const remote of this.plazaPlayers?.values() ?? []) {
      remote.sprite.setScale(spriteScale((remote.appearance?.data.worldScale ?? 2)*WIRE_SCALE,zoom));
    }
  }
  createScreenLabel(x,y,text,kind='name') {
    const element=document.createElement('span');
    element.className='game-label game-label-'+kind;
    element.textContent=text;
    this.labelLayer.append(element);
    const label={
      x,y,text,kind,element,
      setPosition:(x,y)=>{label.x=x;label.y=y;return label;},
      setText:text=>{label.text=text;element.textContent=text;return label;},
      destroy:()=>{element.remove();this.screenLabels.delete(label);}
    };
    this.screenLabels.add(label);
    return label;
  }
  renderScreenLabels() {
    if (!this.view) return;
    const view=this.view;
    const scale=view.zoom*view.width/view.pixelWidth;
    for (const label of this.screenLabels) {
      const point=projectPoint(view,label.x,label.y);
      const fontSize=Math.max(9,26*scale);
      const top=label.kind==='hearts' || label.kind==='room';
      label.element.style.fontSize=fontSize+'px';
      const halfWidth=label.element.offsetWidth/2;
      const x=Math.max(halfWidth+2,Math.min(view.width-halfWidth-2,point.x));
      const y=top ? Math.max(label.element.offsetHeight+2,point.y)
        : Math.min(view.height-label.element.offsetHeight-2,point.y);
      label.element.style.left=(Math.round(x*view.dpr)/view.dpr)+'px';
      label.element.style.top=(Math.round(y*view.dpr)/view.dpr)+'px';
    }
  }
  constrainPlayer() {
    Object.assign(this,standInSpace(this.spaceKey,this.x,this.y));
  }
  create() {
    const scene = this.instance.scene.scenes[0];
    this.scene = scene;
    this.labelLayer=document.createElement('div');
    this.labelLayer.className='game-label-layer';
    this.mount.append(this.labelLayer);
    for (const key of ['room-lobby','room-private','room-plaza'])
      scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR);
    this.watchDisplayDensity();
    this.background=scene.add.image(GAME_WIDTH/2,GAME_HEIGHT/2,'room-lobby')
      .setDisplaySize(GAME_WIDTH,GAME_HEIGHT).setDepth(0);
    this.cursors = scene.input.keyboard.createCursorKeys();
    this.keys = scene.input.keyboard.addKeys('W,A,S,D,J,L,R');
    this.pointerAttack=event=>{
      if(!gamePointerAttack(event,this.instance.canvas)) return;
      if(editingTarget(document.activeElement)) document.activeElement.blur();
      this.requestAttack();
    };
    this.mount.addEventListener('pointerdown',this.pointerAttack);
    this.keyboardAction=event=>{
      const action=gameKeyAction(event);
      if(action==='attack') this.requestAttack();
      else if(action==='revive'&&this.dead) this.revivePlazaPlayer();
    };
    window.addEventListener('keydown',this.keyboardAction);
    this.createCombatObjects();
    scene.input.keyboard.on('keydown', ev => {
      if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(ev.key) &&
          !['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)) ev.preventDefault();
    });
    if (this.frameData) this.install(this.frameData);
    this.resizeViewport();
  }
  install(data) {
    this.frameData = data;
    if (!this.scene) return;
    const scene = this.scene;
    if (this.player) { this.player.destroy(); this.player = null; }
    this.animKeys.forEach(k => { if (scene.anims.exists(k)) scene.anims.remove(k); });
    this.frameKeys.forEach(k => { this.frameTop.delete(k); if (scene.textures.exists(k)) scene.textures.remove(k); });
    this.animKeys=[]; this.frameKeys=[];
    const { animations, sourceFacing } = data;
    const scale = spriteScale(Math.min(4,96/Math.max(data.width,data.height))*WIRE_SCALE,this.view?.zoom ?? 1);
    this.oneShot = null;
    this.dead = false;
    this.deathMs=0;
    this.rip?.destroy();this.rip=null;
    this.idleElapsedMs = 0;
    this.nextSpecialMs = data.specialDelayMs ?? 30000;
    this.moving = false;
    this.createAnimationAssets(data,'dotit-',this.frameKeys,this.animKeys);
    const savedX=this.x ?? GAME_WIDTH/2, savedY=this.y ?? GAME_HEIGHT/2;
    this.player=scene.add.sprite(savedX,savedY,'dotit-idle-frame-'+animations.idle.start)
      .setScale(scale);
    this.player.setDepth(2);
    // One-shot animations return to movement/idle only when their final frame completes.
    this.player.on(Phaser.Animations.Events.ANIMATION_COMPLETE,(animation)=>{
      const expected=this.oneShot&&('dotit-'+this.oneShot);
      if(animation.key!==expected) return;
      this.oneShot=null;
      if (this.dead) {this.finishLocalDeath();return;}
      this.playAnimation(this.moving?'walk':'idle');
      this.notifyState();
    });
    // The sheet may be originally drawn facing left OR right.
    // Reset to the artist's original orientation on every apply.
    this.facing=sourceFacing;
    this.x=savedX; this.y=savedY;
    this.constrainPlayer();
    this.playAnimation('idle');
    this.setFacing(sourceFacing);
    this.notifyState();
  }
  // Change the original sprite orientation without re-uploading or re-applying animations.
  setSourceFacing(direction) {
    if (!['left','right'].includes(direction)) return;
    if (this.frameData) this.frameData.sourceFacing = direction;
    this.setFacing(direction);
    this.notifyState();
  }
  setFacing(direction) {
    if (!['left','right'].includes(direction)) return;
    this.facing = direction;
    this.positionSprite();
  }
  positionSprite() {
    if (!this.player || !this.frameData) return;
    const data=this.frameData;
    const action=data.animations[this.animationType];
    const frame=action?.image ? action : data;
    const flipped=this.facing!==(frame.sourceFacing ?? data.sourceFacing);
    const offsetX=(frame.width/2-(frame.anchorX ?? frame.width/2))*this.player.scaleX;
    const offsetY=(frame.height/2-(frame.anchorY ?? frame.height))*this.player.scaleY;
    this.player.setFlipX(flipped);
    this.player.setPosition(this.x+(flipped?-offsetX:offsetX),this.y+offsetY);
    this.plazaName?.setPosition(this.x,this.y+this.localPlazaNameOffset());
    this.positionPlazaHearts(this.player,this.plazaHearts);
    this.rip?.setPosition(this.x,this.y);
  }
  notifyState() {
    if (!this.player) return;
    this.onUpdate?.(
      this.state, Math.round(this.x), Math.round(this.y),
      this.facing, this.player.flipX
    );
  }
  visibleFrameTop(ctx,width,height) {
    const pixels=ctx.getImageData(0,0,width,height).data;
    for (let y=0;y<height;y++) {
      for (let x=0;x<width;x++) {
        if (pixels[(y*width+x)*4+3]>32) return y;
      }
    }
    return height/2;
  }
  positionPlazaHearts(sprite,hearts) {
    if (!hearts) return;
    const top=this.frameTop.get(sprite.texture.key) ?? 0;
    const y=sprite.y+(top-sprite.height*sprite.originY)*sprite.scaleY-6;
    hearts.setPosition(sprite.x,Math.max(32,y));
  }
  createAnimationAssets(data, prefix, frameKeys, animKeys) {
    const scene=this.scene;
    for (const [kind, info] of Object.entries(data.animations)) {
      const key=prefix+kind;
      const {image,width,height,columns}=info.image ? info : data;
      const sheet=document.createElement('canvas');
      sheet.width=width;
      sheet.height=height;
      const ctx=sheet.getContext('2d',{willReadFrequently:true});
      const frames=Array.from({length:info.count},(_,i)=>{
        const index=info.start+i;
        const frameKey=key+'-frame-'+index;
        ctx.clearRect(0,0,width,height);
        ctx.drawImage(image,(index%columns)*width,Math.floor(index/columns)*height,width,height,0,0,width,height);
        this.frameTop.set(frameKey,this.visibleFrameTop(ctx,width,height));
        scene.textures.addCanvas(frameKey,this.cloneCanvas(sheet))
          .setFilter(Phaser.Textures.FilterMode.NEAREST);
        frameKeys.push(frameKey);
        return info.perFrame ? {key:frameKey,duration:info.durations[i]} : {key:frameKey};
      });
      const timeConfig=info.perFrame?{duration:1}:{frameRate:info.fps};
      const loops = kind==='idle' || kind==='walk' || (kind==='special' && data.specialLoop);
      scene.anims.create({key,frames,...timeConfig,repeat:loops?-1:0});
      animKeys.push(key);
    }
  }
  roomDemoData(image, ranges) {
    const size=48;
    const fps={idle:4,walk:8,special:4,attack:10,damage:10,death:10};
    const animations=Object.fromEntries(Object.entries(ranges).map(([type,[start,count]])=>[
      type,{start,count,fps:fps[type]}
    ]));
    return {image,width:size,height:size,anchorX:24,anchorY:39,columns:image.width/size,animations,sourceFacing:'right',specialLoop:true};
  }
  enterPublicPlaza(image, ranges, character) {
    this.checkRoomAvailability();
    const demo=this.roomDemoData(image,ranges);
    const frames=[], animations=[];
    this.createAnimationAssets(demo,'plaza-demo-',frames,animations);
    this.plazaDemo={data:demo,frames,animations};
    this.setRoomBackground('room-plaza');
    this.plazaCombat={hp:PLAZA_MAX_HP,sequence:0,nextAttackAt:0,flashMs:0};
    this.nextAttackAt=0;
    if (character && character!==this.frameData) {
      this.plazaPreviousData=this.frameData;
      this.install(character);
    }
  }
  leavePublicPlaza() {
    this.setRoomBackground('room-lobby');
    this.plazaCombat=null;
    this.plazaName?.destroy();
    this.plazaName=null;
    this.plazaHearts?.destroy();
    this.plazaHearts=null;
    for (const key of this.plazaPlayers?.keys() ?? []) this.showPlazaPlayer(key,null);
    if (!this.plazaDemo) return;
    for (const key of this.plazaDemo.animations) this.scene.anims.remove(key);
    for (const key of this.plazaDemo.frames) {
      this.frameTop.delete(key);
      this.scene.textures.remove(key);
    }
    this.plazaDemo=null;
    const previous=this.plazaPreviousData ?? this.frameData;
    this.plazaPreviousData=null;
    this.install(previous);
  }
  checkRoomAvailability() {
    if (this.roomPreviousData || this.plazaDemo) throw new Error('현재 방에서 나온 뒤 다시 입장해 주세요.');
    if (!this.scene || !this.player) throw new Error('광장을 불러오는 중입니다. 잠시 뒤 다시 시도해 주세요.');
  }
  enterTestRoom(image, ranges) {
    this.checkRoomAvailability();
    this.roomPreviousData=this.frameData;
    this.setRoomBackground('room-private');
    this.install(this.roomDemoData(image,ranges));
    this.plazaCombat={hp:PLAZA_MAX_HP,sequence:0,nextAttackAt:0,flashMs:0};
    this.setPlazaNickname('나');
  }
  leaveTestRoom() {
    this.plazaCombat=null;
    this.plazaName?.destroy();this.plazaName=null;
    this.plazaHearts?.destroy();this.plazaHearts=null;
    this.setRoomBackground('room-lobby');
    this.showRoomPlayer(null);
    if (this.roomPreviousData) {
      const previous=this.roomPreviousData;
      this.roomPreviousData=null;
      this.install(previous);
    }
  }
  createPlazaName(x,y,nickname) {
    return this.createScreenLabel(x,y+PLAZA_NAME_OFFSET,nickname);
  }
  setPlazaNickname(nickname) {
    this.plazaName?.destroy();
    this.plazaName=this.createPlazaName(this.x,this.y,nickname);
    this.plazaHearts?.destroy();
    this.plazaHearts=this.createPlazaHearts(this.x,this.y,this.plazaCombat.hp);
    this.positionSprite();
    this.plazaName.setPosition(this.x,this.y+this.localPlazaNameOffset());
  }
  heartText(hp) {
    return Number.isInteger(hp) && hp>=0 && hp<=PLAZA_MAX_HP
      ? '♥'.repeat(hp)+'♡'.repeat(PLAZA_MAX_HP-hp) : '';
  }
  createPlazaHearts(x,y,hp) {
    return this.createScreenLabel(x,y,this.heartText(hp),'hearts');
  }
  positionRemotePlazaLabels(remote,x,y) {
    remote.label.setPosition(x,y+remote.nameOffset);
    this.positionPlazaHearts(remote.sprite,remote.hearts);
  }
  updatePlazaHealth() {
    this.plazaHearts?.setText(this.heartText(this.plazaCombat.hp));
    this.notifyState();
  }
  createCombatObjects() {
    const image=this.scene.textures.get('combat-art').getSourceImage();
    for(const [key,x,y,width,height] of [['training-dummy',210,78,560,790],['rip',950,100,625,770]]) {
      const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
      const ctx=canvas.getContext('2d');ctx.imageSmoothingEnabled=false;
      ctx.drawImage(image,x,y,width,height,0,0,width,height);
      this.scene.textures.addCanvas(key,canvas).setFilter(Phaser.Textures.FilterMode.NEAREST);
      if(key==='training-dummy') {
        const white=this.cloneCanvas(canvas),whiteCtx=white.getContext('2d');
        whiteCtx.globalCompositeOperation='source-in';whiteCtx.fillStyle='#fff';
        whiteCtx.fillRect(0,0,width,height);
        this.scene.textures.addCanvas('training-dummy-white',white).setFilter(Phaser.Textures.FilterMode.NEAREST);
      }
    }
    this.dummy=this.scene.add.image(TRAINING_DUMMY.x,TRAINING_DUMMY.y,'training-dummy')
      .setOrigin(.5,1).setScale(240/790).setDepth(1).setVisible(false);
  }
  createRip(x,y) {
    return this.scene.add.image(x,y,'rip').setOrigin(.5,1).setScale(150/770).setDepth(2);
  }
  requestAttack() {
    const now=Date.now();
    if(!this.player||this.dead||now<this.nextAttackAt) return false;
    this.nextAttackAt=now+PLAZA_ATTACK_COOLDOWN;
    this.resetInactivity();
    this.startOneShot('attack');
    if(this.plazaCombat) {
      const combat=this.plazaCombat;
      combat.nextAttackAt=this.nextAttackAt;
      combat.strike={id:++combat.sequence,x:Math.round(this.x/WIRE_SCALE),y:Math.round(this.y/WIRE_SCALE),flip:this.facing==='left'};
      this.hitTrainingDummy(combat.strike);
      this.onCombatChange?.();
    }
    return true;
  }
  startPlazaAttack() {return this.requestAttack();}
  hitTrainingDummy(strike) {
    if(this.spaceKey!=='room-plaza') return false;
    if(!attackHits({x:strike.x*WIRE_SCALE,y:strike.y*WIRE_SCALE,flip:strike.flip},TRAINING_DUMMY)) return false;
    this.dummyFlashMs=DUMMY_FLASH_MS;
    this.dummy.setTexture('training-dummy-white');
    return true;
  }
  receiveStrike(strike) {
    this.hitTrainingDummy(strike);
    return this.takePlazaStrike(strike);
  }
  takePlazaStrike(strike) {
    const combat=this.plazaCombat;
    if(!combat||this.dead||combat.hp<=0||!attackHits({x:strike.x*WIRE_SCALE,y:strike.y*WIRE_SCALE,flip:strike.flip},this)) return false;
    combat.hp--;
    this.resetInactivity();
    if(combat.hp===0) this.beginDeath();
    else if(this.frameData.animations.damage) {
      this.oneShot=null;this.startOneShot('damage');
    } else combat.flashMs=HIT_FLASH_MS;
    this.updatePlazaHealth();
    this.onCombatChange?.();
    return true;
  }
  beginDeath() {
    if(this.dead) return;
    this.dead=true;this.moving=false;this.oneShot=null;
    if(this.plazaCombat) this.plazaCombat.flashMs=0;
    this.player.clearTint();
    this.deathMs=deathDuration(this.frameData.animations.death);
    if(this.deathMs>0) {
      this.oneShot='death';this.state='';this.playAnimation('death');
    } else this.finishLocalDeath();
  }
  finishLocalDeath() {
    if(!this.dead) return;
    this.deathMs=0;this.oneShot=null;this.state='RIP';this.animationType='death';
    this.player.anims.stop();this.player.setVisible(false);
    this.rip??=this.createRip(this.x,this.y);
    this.plazaHearts?.element?.setAttribute('hidden','');
    this.notifyState();
  }
  revivePlazaPlayer() {
    if(!this.dead) return;
    this.dead=false;this.oneShot=null;this.deathMs=0;this.nextAttackAt=0;
    this.rip?.destroy();this.rip=null;
    this.player.anims.stop();this.player.clearTint();this.player.setAlpha(1).setVisible(true);
    this.plazaHearts?.element?.removeAttribute('hidden');
    if(this.plazaCombat) Object.assign(this.plazaCombat,{hp:PLAZA_MAX_HP,nextAttackAt:0,flashMs:0});
    this.resetInactivity();this.state='';this.playAnimation('idle');
    if(this.plazaCombat) this.updatePlazaHealth();else this.notifyState();
    this.onCombatChange?.();
  }
  localPlazaNameOffset() {return PLAZA_NAME_OFFSET;}
  placePlazaPlayer(slot) {
    this.x=GAME_WIDTH/2+(slot%4-1.5)*144;
    this.y=GAME_HEIGHT/2+(Math.floor(slot/4)-.5)*144;
    this.constrainPlayer();
    this.positionSprite();
    this.notifyState();
  }
  plazaPose() {
    if (!this.plazaDemo || !this.player) return null;
    return {x:Math.round(this.x/WIRE_SCALE),y:Math.round(this.y/WIRE_SCALE),action:this.animationType,flip:this.facing==='left',hp:this.plazaCombat.hp};
  }
  setPlazaAppearance(id, data) {
    const remote=this.plazaPlayers?.get(id);
    if (!remote) return;
    const prefix='plaza-user-'+id+'-';
    const frames=[],animations=[];
    this.createAnimationAssets(data,prefix,frames,animations);
    remote.appearance={data,prefix,frames,animations};
    remote.action=null;
  }
  showPlazaPlayer(id, pose) {
    this.plazaPlayers ??= new Map();
    let remote=this.plazaPlayers.get(id);
    if (!pose) {
      remote?.sprite.destroy();
      remote?.label.destroy();
      remote?.hearts.destroy();
      remote?.rip?.destroy();
      if (remote?.appearance) {
        for (const key of remote.appearance.animations) this.scene.anims.remove(key);
        for (const key of remote.appearance.frames) {
          this.frameTop.delete(key);
          this.scene.textures.remove(key);
        }
      }
      this.plazaPlayers.delete(id);
      return;
    }
    const fallback=this.plazaDemo?.data ?? (this.roomPreviousData?this.frameData:null);
    if (!fallback) return;
    const appearance=remote?.appearance;
    const data=appearance?.data ?? fallback;
    const action=data.animations[pose.action] ? pose.action : 'idle';
    const key=(appearance?.prefix ?? (this.plazaDemo?'plaza-demo-':'dotit-'))+action;
    const info=data.animations[action];
    const {x,y}=standInSpace(this.spaceKey,pose.x*WIRE_SCALE,pose.y*WIRE_SCALE);
    const nickname=typeof pose.nickname==='string'
      ? pose.nickname.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu,'').trim().slice(0,16) || '상대'
      : '상대';
    if (!remote) {
      const sprite=this.scene.add.sprite(x,y,key+'-frame-'+info.start).setScale(spriteScale(4,this.view?.zoom ?? 1)).setDepth(1);
      sprite.on(Phaser.Animations.Events.ANIMATION_COMPLETE,animation=>{
        if(remote?.dead&&animation.key.endsWith('-death')) this.finishRemoteDeath(remote);
      });
      const label=this.createPlazaName(x,y,nickname);
      const hearts=this.createPlazaHearts(x,y,pose.hp);
      remote={sprite,label,hearts,targetX:x,targetY:y,vx:0,vy:0,age:0};
      this.plazaPlayers.set(id,remote);
    }
    remote.nameOffset=PLAZA_NAME_OFFSET;
    const priorHp=remote.hp;
    const changedSession=remote.session!==pose.session;
    remote.pose=pose;
    remote.hp=pose.hp;
    remote.session=pose.session;
    remote.sprite.setScale(spriteScale((appearance ? data.worldScale : 2)*WIRE_SCALE,this.view?.zoom ?? 1));
    remote.sprite.setOrigin(.5,appearance ? .5 : (data.anchorY??data.height)/data.height).setFlipX(pose.flip);
    if(remote.label.text!==nickname) remote.label.setText(nickname);
    remote.hearts.setText(this.heartText(pose.hp));
    if(pose.hp===0) {
      if(!remote.dead) {
        remote.dead=true;remote.flashMs=0;remote.sprite.clearTint();
        remote.hearts.element.setAttribute('hidden','');
        remote.deathMs=priorHp===undefined||changedSession?0:deathDuration(data.animations.death);
        if(remote.deathMs>0) remote.sprite.play((appearance?.prefix??(this.plazaDemo?'plaza-demo-':'dotit-'))+'death');
        else this.finishRemoteDeath(remote);
      }
    } else {
      if(remote.dead) {
        remote.dead=false;remote.deathMs=0;remote.rip?.destroy();remote.rip=null;
        remote.sprite.setVisible(true);remote.hearts.element.removeAttribute('hidden');remote.action=null;
      }
      if(priorHp!==undefined && pose.hp<priorHp) {
        if(data.animations.damage) remote.damageMs=deathDuration(data.animations.damage);
        else remote.flashMs=HIT_FLASH_MS;
      }
      const desired=remote.damageMs>0?'damage':action;
      if(remote.action!==desired || changedSession) {
        remote.sprite.play((appearance?.prefix??(this.plazaDemo?'plaza-demo-':'dotit-'))+desired);
        remote.action=desired;
      }
    }
    this.positionRemotePlazaLabels(remote,remote.sprite.x,remote.sprite.y);
    const receivedAt=Number.isFinite(pose.at) ? pose.at : Date.now();
    const sampleChanged=remote.sampleSession!==pose.session;
    if (sampleChanged) {
      remote.sprite.setPosition(x,y);
      this.positionRemotePlazaLabels(remote,x,y);
    }
    if (sampleChanged || receivedAt>= (remote.sampleAt ?? 0)) {
      const elapsed=Math.max(50,receivedAt-(remote.sampleAt ?? receivedAt));
      const dx=x-remote.targetX,dy=y-remote.targetY;
      const distance=Math.hypot(dx,dy);
      const speed=sampleChanged || pose.action!=='walk' || pose.hp===0 ? 0 : Math.min(PLAYER_SPEED/1000,distance/elapsed);
      remote.vx=distance ? dx/distance*speed : 0;
      remote.vy=distance ? dy/distance*speed : 0;
      remote.targetX=x;
      remote.targetY=y;
      remote.sampleAt=receivedAt;
      remote.sampleSession=pose.session;
      remote.age=0;
    }
  }
  updatePlazaPlayers(dt) {
    const blend=1-Math.exp(-dt/PLAZA_POSITION_SMOOTH_MS);
    for (const remote of this.plazaPlayers?.values() ?? []) {
      remote.age=Math.min(remote.age+dt,PLAZA_PREDICTION_MS);
      const targetX=remote.targetX+remote.vx*remote.age;
      const targetY=remote.targetY+remote.vy*remote.age;
      const dx=targetX-remote.sprite.x,dy=targetY-remote.sprite.y;
      const x=Math.abs(dx)<.1 ? targetX : remote.sprite.x+dx*blend;
      const y=Math.abs(dy)<.1 ? targetY : remote.sprite.y+dy*blend;
      const point=moveInSpace(this.spaceKey,remote.sprite,{x,y});
      remote.sprite.setPosition(point.x,point.y);
      remote.rip?.setPosition(point.x,point.y);
      this.tickCombatEffect(remote.sprite,remote,dt);
      if(remote.dead&&remote.deathMs>0) {
        remote.deathMs=Math.max(0,remote.deathMs-dt);
        if(remote.deathMs===0) this.finishRemoteDeath(remote);
      }
      if(remote.damageMs>0) {
        remote.damageMs=Math.max(0,remote.damageMs-dt);
        if(remote.damageMs===0) {remote.action=null;this.showPlazaPlayer([...this.plazaPlayers].find(([,r])=>r===remote)[0],remote.pose);}
      }
      this.positionRemotePlazaLabels(remote,point.x,point.y);
    }
  }
  finishRemoteDeath(remote) {
    remote.deathMs=0;remote.sprite.anims.stop();remote.sprite.setVisible(false);
    remote.rip??=this.createRip(remote.sprite.x,remote.sprite.y);
  }
  tickCombatEffect(sprite,combat,dt) {
    if(!combat?.flashMs) return;
    combat.flashMs=Math.max(0,combat.flashMs-dt);
    if(combat.flashMs>0&&Math.floor(combat.flashMs/50)%2===1) sprite.setTint(0xff5555);
    else sprite.clearTint();
  }
  roomPose() {
    const match=this.player?.texture?.key?.match(/^dotit-(\w+)-frame-(\d+)$/);
    if (!this.roomPreviousData || !match) return null;
    return {x:Math.round(this.x/WIRE_SCALE),y:Math.round(this.y/WIRE_SCALE),frame:Number(match[2]),flip:this.facing==='left',
      action:this.animationType,hp:this.plazaCombat.hp,...(this.plazaCombat.strike?{strike:this.plazaCombat.strike}:{})};
  }
  showRoomPlayer(pose) {
    this.showPlazaPlayer('room',pose?{...pose,nickname:'상대',session:'room'}:null);
  }
  cloneCanvas(source) {
    const c=document.createElement('canvas');c.width=source.width;c.height=source.height;
    const ctx=c.getContext('2d');ctx.imageSmoothingEnabled=false;ctx.drawImage(source,0,0);return c;
  }
  playAnimation(type) {
    if (!this.player || !this.frameData?.animations?.[type]) return;
    const label=type==='special'?'SPECIAL IDLE':type.toUpperCase();
    if (this.state === label && this.player.anims.isPlaying) return;
    this.state=label;
    this.animationType=type;
    this.player.play('dotit-'+type,true);
    this.positionSprite();
  }
  startOneShot(type) {
    if(!this.frameData?.animations?.[type]||!this.player) return false;
    if (this.dead || this.oneShot===type) return false;
    if (type==='attack' && this.oneShot==='damage' && !this.plazaCombat) return false;
    if (type==='death') this.dead=true;
    this.oneShot=type;
    // Inputs trigger one animation without queuing repeats.
    this.state='';
    this.playAnimation(type);
    this.notifyState();
    return true;
  }
  resetInactivity() {
    this.idleElapsedMs=0;
    this.nextSpecialMs=this.frameData?.specialDelayMs??30000;
    if(this.oneShot==='special') {
      this.player.anims.stop();
      this.oneShot=null;
    }
  }
  update(dt) {
    dt=Math.max(0,Math.min(dt,1000));
    this.updatePlazaPlayers(dt);
    this.tickCombatEffect(this.player,this.plazaCombat,dt);
    if(this.dummyFlashMs>0) {
      this.dummyFlashMs=Math.max(0,this.dummyFlashMs-dt);
      if(this.dummyFlashMs===0) this.dummy.setTexture('training-dummy');
    }
    this.updateCamera();this.renderScreenLabels();
    if(!this.player||!this.cursors||!this.frameData) return;
    if(this.dead&&this.deathMs>0) {
      this.deathMs=Math.max(0,this.deathMs-dt);
      if(this.deathMs===0) this.finishLocalDeath();
    }
    const editing=editingTarget(document.activeElement);
    const pressed=Phaser.Input.Keyboard.JustDown;
    const attackPressed=pressed(this.keys.J)&&!editing;
    const deathPressed=pressed(this.keys.L)&&!editing&&!this.plazaCombat&&Boolean(this.frameData.animations.death);
    const revivePressed=pressed(this.keys.R)&&!editing;
    if(this.dead) {
      if(revivePressed) this.revivePlazaPlayer();
      else return;
    } else if(deathPressed) {this.beginDeath();return;}
    const left=!editing&&(this.keys.A.isDown||this.cursors.left.isDown);
    const right=!editing&&(this.keys.D.isDown||this.cursors.right.isDown);
    const up=!editing&&(this.keys.W.isDown||this.cursors.up.isDown);
    const down=!editing&&(this.keys.S.isDown||this.cursors.down.isDown);
    const dx=Number(right)-Number(left),dy=Number(down)-Number(up);
    const moving=Boolean(dx||dy);this.moving=moving;
    if(moving) {
      const speed=PLAYER_SPEED*Math.min(dt,50)/1000,length=Math.hypot(dx,dy);
      Object.assign(this,moveInSpace(this.spaceKey,this,{x:this.x+dx/length*speed,y:this.y+dy/length*speed}));
      if(dx) this.setFacing(dx<0?'left':'right');
    }
    if(moving||attackPressed) this.resetInactivity();else this.idleElapsedMs+=dt;
    if(attackPressed) this.requestAttack();
    if(!this.oneShot) {
      if(!moving&&this.frameData.animations.special&&this.idleElapsedMs>=this.nextSpecialMs) {
        this.nextSpecialMs=this.idleElapsedMs+(this.frameData.specialRepeatMs??30000);
        this.startOneShot('special');
      } else this.playAnimation(moving?'walk':'idle');
    }
    this.positionSprite();this.updateCamera();this.renderScreenLabels();
    if(this.lastState!==this.state||this.lastX!==Math.round(this.x)||this.lastY!==Math.round(this.y)||
        this.lastFacing!==this.facing||this.lastFlip!==this.player.flipX) {
      this.notifyState();this.lastState=this.state;this.lastX=Math.round(this.x);this.lastY=Math.round(this.y);
      this.lastFacing=this.facing;this.lastFlip=this.player.flipX;
    }
  }
}
