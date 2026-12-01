import { WORLD_WIDTH, WORLD_HEIGHT, WORLD_BOUNDS, WIRE_SCALE, viewportMetrics, projectPoint, spriteScale } from './viewport.js?v=1';


// Dot_it DEV-001 — Phaser scene for the local player.
const GAME_WIDTH = WORLD_WIDTH;
const GAME_HEIGHT = WORLD_HEIGHT;
const PLAZA_NAME_OFFSET = 72;
const PLAZA_PREDICTION_MS = 260;
const PLAZA_POSITION_SMOOTH_MS = 75;
const PLAYER_SPEED = 280;
const PLAZA_MAX_HP = 3;
const PLAZA_ATTACK_COOLDOWN = 450;
export class Playground {
  constructor(mount, onUpdate) {
    if (!window.Phaser) throw new Error('게임 엔진을 불러오지 못했습니다. 인터넷 연결 후 새로고침해 주세요.');
    this.onUpdate = onUpdate;
    this.mount=mount;
    this.expanded=false;
    this.screenLabels=new Set();
    this.movementBounds=WORLD_BOUNDS;
    this.frameData = null;
    this.frameKeys = [];
    this.frameTop = new Map();
    this.animKeys = [];
    this.player = null;
    this.state = 'IDLE';
    this.facing = 'right';
    this.oneShot = null;
    this.dead = false;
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
  }
  setRoomBackground(key) {
    this.background.setTexture(key);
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
    camera.centerOn(GAME_WIDTH/2,GAME_HEIGHT/2);
    const image=this.background.texture.getSourceImage();
    this.background.setScale(Math.max(view.worldWidth/image.width,view.worldHeight/image.height));
    this.updateRenderScales();
    this.renderScreenLabels();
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
    this.x=Phaser.Math.Clamp(this.x,WORLD_BOUNDS.left,WORLD_BOUNDS.right);
    this.y=Phaser.Math.Clamp(this.y,WORLD_BOUNDS.top,WORLD_BOUNDS.bottom);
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
    this.keys = scene.input.keyboard.addKeys('W,A,S,D,J,K,L,R');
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
      if (this.dead) return;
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
    const offsetY=((data.anchorY ?? data.height)-data.height/2+
      frame.height/2-(frame.anchorY ?? frame.height))*this.player.scaleY;
    this.player.setFlipX(flipped);
    this.player.setPosition(this.x+(flipped?-offsetX:offsetX),this.y+offsetY);
    this.plazaName?.setPosition(this.x,this.y+this.localPlazaNameOffset());
    this.positionPlazaHearts(this.player,this.plazaHearts);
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
    return {image,width:size,height:size,columns:image.width/size,animations,sourceFacing:'right',specialLoop:true};
  }
  enterPublicPlaza(image, ranges, character) {
    this.checkRoomAvailability();
    const demo=this.roomDemoData(image,ranges);
    const frames=[], animations=[];
    this.createAnimationAssets(demo,'plaza-demo-',frames,animations);
    this.plazaDemo={data:demo,frames,animations};
    this.setRoomBackground('room-plaza');
    this.plazaCombat={hp:PLAZA_MAX_HP,sequence:0,nextAttackAt:0,flashMs:0};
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
    this.install(this.roomDemoData(image,ranges));
    this.setRoomBackground('room-private');
  }
  leaveTestRoom() {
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
  startPlazaAttack() {
    const combat=this.plazaCombat;
    const now=Date.now();
    if (!combat || this.dead || now<combat.nextAttackAt || this.oneShot==='attack') return;
    combat.nextAttackAt=now+PLAZA_ATTACK_COOLDOWN;
    this.startOneShot('attack');
    combat.strike={id:++combat.sequence,x:Math.round(this.x/WIRE_SCALE),y:Math.round(this.y/WIRE_SCALE),flip:this.facing==='left'};
  }
  takePlazaStrike(strike) {
    const combat=this.plazaCombat;
    if (!combat || this.dead || combat.hp<=0) return false;
    const forward=(this.x-strike.x*WIRE_SCALE)*(strike.flip?-1:1);
    const vertical=Math.abs(this.y-strike.y*WIRE_SCALE);
    if (forward<0 || forward>168 || vertical>76) return false;
    combat.hp--;
    combat.flashMs=180;
    this.player.setTint(0xff7777);
    this.resetInactivity();
    if (combat.hp===0) {
      if (!this.startOneShot('death')) {
        this.dead=true;
        this.oneShot=null;
        this.player.anims.stop();
        this.player.setAlpha(.45);
        this.state='DEATH';
        this.animationType='death';
      }
    } else {
      this.startOneShot('damage');
    }
    this.updatePlazaHealth();
    return true;
  }
  revivePlazaPlayer() {
    this.dead=false;
    this.oneShot=null;
    this.player.anims.stop();
    this.player.clearTint();
    this.player.setAlpha(1);
    this.plazaCombat.hp=PLAZA_MAX_HP;
    this.plazaCombat.nextAttackAt=0;
    this.plazaCombat.flashMs=0;
    this.resetInactivity();
    this.playAnimation('idle');
    this.updatePlazaHealth();
  }
  localPlazaNameOffset() {
    return this.frameData.image && this.frameData.height===48 && this.frameData.width===48
      ? PLAZA_NAME_OFFSET : this.frameData.height/2*this.player.scaleY+8;
  }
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
    if (!this.plazaDemo) return;
    const appearance=remote?.appearance;
    const data=appearance?.data ?? this.plazaDemo.data;
    const action=data.animations[pose.action] ? pose.action : 'idle';
    const key=(appearance?.prefix ?? 'plaza-demo-')+action;
    const info=data.animations[action];
    const x=Phaser.Math.Clamp(pose.x*WIRE_SCALE,WORLD_BOUNDS.left,WORLD_BOUNDS.right);
    const y=Phaser.Math.Clamp(pose.y*WIRE_SCALE,WORLD_BOUNDS.top,WORLD_BOUNDS.bottom);
    const nickname=typeof pose.nickname==='string'
      ? pose.nickname.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu,'').trim().slice(0,16) || '상대'
      : '상대';
    if (!remote) {
      const sprite=this.scene.add.sprite(x,y,key+'-frame-'+info.start).setScale(spriteScale(4,this.view?.zoom ?? 1)).setDepth(1);
      const label=this.createPlazaName(x,y,nickname);
      const hearts=this.createPlazaHearts(x,y,pose.hp);
      remote={sprite,label,hearts,targetX:x,targetY:y,vx:0,vy:0,age:0};
      this.plazaPlayers.set(id,remote);
    }
    remote.nameOffset=appearance ? Math.max(24,(info.bottom+4)*WIRE_SCALE) : PLAZA_NAME_OFFSET;
    if (remote.action!==action || remote.session!==pose.session) {
      remote.sprite.setScale(spriteScale((appearance ? data.worldScale : 2)*WIRE_SCALE,this.view?.zoom ?? 1));
      remote.sprite.play(key);
      remote.action=action;
      remote.session=pose.session;
    }
    remote.sprite.setFlipX(pose.flip);
    if (remote.label.text!==nickname) remote.label.setText(nickname);
    const hearts=this.heartText(pose.hp);
    if (remote.hearts.text!==hearts) remote.hearts.setText(hearts);
    this.positionRemotePlazaLabels(remote,remote.sprite.x,remote.sprite.y);
    remote.sprite.setAlpha(pose.hp===0 && action!=='death' ? .45 : 1);
    const receivedAt=Number.isFinite(pose.at) ? pose.at : Date.now();
    const changedSession=remote.sampleSession!==pose.session;
    if (changedSession) {
      remote.sprite.setPosition(x,y);
      this.positionRemotePlazaLabels(remote,x,y);
    }
    if (changedSession || receivedAt>= (remote.sampleAt ?? 0)) {
      const elapsed=Math.max(50,receivedAt-(remote.sampleAt ?? receivedAt));
      const dx=x-remote.targetX,dy=y-remote.targetY;
      const distance=Math.hypot(dx,dy);
      const speed=changedSession || pose.action!=='walk' ? 0 : Math.min(PLAYER_SPEED/1000,distance/elapsed);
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
      const targetX=Phaser.Math.Clamp(remote.targetX+remote.vx*remote.age,WORLD_BOUNDS.left,WORLD_BOUNDS.right);
      const targetY=Phaser.Math.Clamp(remote.targetY+remote.vy*remote.age,WORLD_BOUNDS.top,WORLD_BOUNDS.bottom);
      const dx=targetX-remote.sprite.x,dy=targetY-remote.sprite.y;
      const x=Math.abs(dx)<.1 ? targetX : remote.sprite.x+dx*blend;
      const y=Math.abs(dy)<.1 ? targetY : remote.sprite.y+dy*blend;
      remote.sprite.setPosition(x,y);
      this.positionRemotePlazaLabels(remote,x,y);
    }
  }
  roomPose() {
    const match=this.player?.texture?.key?.match(/^dotit-(\w+)-frame-(\d+)$/);
    if (!this.roomPreviousData || !match) return null;
    return {x:Math.round(this.x/WIRE_SCALE),y:Math.round(this.y/WIRE_SCALE),frame:Number(match[2]),flip:this.player.flipX};
  }
  showRoomPlayer(pose) {
    if (!pose) {
      this.roomPlayer?.destroy();
      this.roomLabel?.destroy();
      this.roomPlayer=this.roomLabel=null;
      return;
    }
    if (!this.roomPreviousData) return;
    const suffix='-frame-'+pose.frame;
    const key=this.frameKeys.find(frame=>frame.endsWith(suffix));
    if (!key) return;
    const x=Phaser.Math.Clamp(pose.x*WIRE_SCALE,WORLD_BOUNDS.left,WORLD_BOUNDS.right);
    const y=Phaser.Math.Clamp(pose.y*WIRE_SCALE,WORLD_BOUNDS.top,WORLD_BOUNDS.bottom);
    if (!this.roomPlayer) {
      this.roomPlayer=this.scene.add.sprite(x,y,key).setScale(spriteScale(4,this.view?.zoom ?? 1)).setDepth(1);
      this.roomLabel=this.createScreenLabel(x,y-104,'상대','room');
    }
    this.roomPlayer.setTexture(key).setFlipX(pose.flip).setPosition(x,y);
    this.roomLabel.setPosition(x,y-104);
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
    this.renderScreenLabels();
    this.updatePlazaPlayers(dt);
    if (this.player) this.positionPlazaHearts(this.player,this.plazaHearts);
    if (!this.player || !this.cursors || !this.frameData) return;
    if (this.plazaCombat?.flashMs>0) {
      this.plazaCombat.flashMs=Math.max(0,this.plazaCombat.flashMs-dt);
      if (this.plazaCombat.flashMs===0) this.player.clearTint();
    }
    const editing=['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName);
    const pressed = Phaser.Input.Keyboard.JustDown;
    const attackPressed=pressed(this.keys.J)&&!editing;
    const damagePressed=pressed(this.keys.K)&&!editing&&!this.plazaCombat&&Boolean(this.frameData.animations.damage);
    const deathPressed=pressed(this.keys.L)&&!editing&&!this.plazaCombat&&Boolean(this.frameData.animations.death);
    const revivePressed=pressed(this.keys.R)&&!editing;
    if (this.dead) {
      if (!revivePressed || (!this.plazaCombat && this.oneShot)) return;
      if (this.plazaCombat) this.revivePlazaPlayer();
      else {
        this.dead=false;
        this.resetInactivity();
      }
    } else if (deathPressed) {
      this.startOneShot('death');
      return;
    }
    const left=!editing&&(this.keys.A.isDown||this.cursors.left.isDown);
    const right=!editing&&(this.keys.D.isDown||this.cursors.right.isDown);
    const up=!editing&&(this.keys.W.isDown||this.cursors.up.isDown);
    const down=!editing&&(this.keys.S.isDown||this.cursors.down.isDown);
    const dx=Number(right)-Number(left), dy=Number(down)-Number(up);
    const moving=Boolean(dx||dy);
    this.moving=moving;
    if (moving) {
      const length=Math.hypot(dx,dy);
      const speed=PLAYER_SPEED*Math.min(dt,50)/1000;
      this.x+=dx/length*speed;
      this.y+=dy/length*speed;
      this.constrainPlayer();
      if(dx)this.setFacing(dx<0?'left':'right');
    }
    // Input cancels special idle and restarts its inactivity countdown.
    if(moving||attackPressed||damagePressed) this.resetInactivity();
    else this.idleElapsedMs+=Math.max(0,Math.min(dt,1000));

    // Attack takes priority over SPECIAL, WALK and IDLE.
    if (damagePressed) this.startOneShot('damage');
    else if (attackPressed) {
      if (this.plazaCombat) this.startPlazaAttack();
      else this.startOneShot('attack');
    }
    if(!this.oneShot) {
      if(!moving&&this.frameData.animations.special&&this.idleElapsedMs>=this.nextSpecialMs) {
        this.nextSpecialMs=this.idleElapsedMs+(this.frameData.specialRepeatMs??30000);
        this.startOneShot('special');
      }else this.playAnimation(moving?'walk':'idle');
    }
    // During ATTACK, movement still changes position/facing but not the one-shot animation.
    this.positionSprite();
    if(this.lastState!==this.state||this.lastX!==Math.round(this.x)||
        this.lastY!==Math.round(this.y)||this.lastFacing!==this.facing||this.lastFlip!==this.player.flipX){
      this.notifyState();
      this.lastState=this.state;
      this.lastX=Math.round(this.x);this.lastY=Math.round(this.y);
      this.lastFacing=this.facing;this.lastFlip=this.player.flipX;
    }
  }
}
