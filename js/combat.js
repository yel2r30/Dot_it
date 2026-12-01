export const MAX_HP=3;
export const ATTACK_COOLDOWN=450;
export const HIT_FLASH_MS=200;
export const DUMMY_FLASH_MS=150;
export const TRAINING_DUMMY=Object.freeze({x:1450,y:720,radiusX:46,radiusY:24});

export function attackHits(strike,target) {
  const forward=(target.x-strike.x)*(strike.flip?-1:1);
  return forward>=-(target.radiusX??0) && forward<=168+(target.radiusX??0) &&
    Math.abs(target.y-strike.y)<=76+(target.radiusY??0);
}

export function deathDuration(info) {
  if(!info) return 0;
  return info.perFrame ? info.durations.reduce((a,b)=>a+b,0) : info.count/info.fps*1000;
}

export function editingTarget(target) {
  return Boolean(target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]'));
}

export function gamePointerAttack(event,canvas) {
  return event.button===0 && event.target===canvas && !event.defaultPrevented;
}

export function gameKeyAction(event) {
  if(event.repeat||event.isComposing||event.ctrlKey||event.metaKey||event.altKey||editingTarget(event.target)) return null;
  if(event.code==='KeyJ'||event.key?.toLowerCase()==='j') return 'attack';
  if(event.code==='KeyR'||event.key?.toLowerCase()==='r') return 'revive';
  return null;
}
