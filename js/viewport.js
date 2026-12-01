export const WORLD_WIDTH = 1920;
export const WORLD_HEIGHT = 1080;
// Preserve the existing database and peer protocol at the network boundary.
export const WIRE_SCALE = 2;
export const WORLD_BOUNDS = Object.freeze({left:56,right:1864,top:56,bottom:956});

export function viewportMetrics(cssWidth, cssHeight, devicePixelRatio=1) {
  const width=Math.max(1,Math.round(cssWidth));
  const height=Math.max(1,Math.round(cssHeight));
  const dpr=Number.isFinite(devicePixelRatio)&&devicePixelRatio>0 ? devicePixelRatio : 1;
  const pixelWidth=Math.max(1,Math.round(width*dpr));
  const pixelHeight=Math.max(1,Math.round(height*dpr));
  const zoom=Math.max(pixelWidth/WORLD_WIDTH,pixelHeight/WORLD_HEIGHT);
  const worldWidth=pixelWidth/zoom,worldHeight=pixelHeight/zoom;
  return {width,height,dpr,pixelWidth,pixelHeight,zoom,worldWidth,worldHeight,
    left:(WORLD_WIDTH-worldWidth)/2,top:(WORLD_HEIGHT-worldHeight)/2};
}

export function projectPoint(view,x,y) {
  return {x:(x-view.left)*view.zoom*view.width/view.pixelWidth,
    y:(y-view.top)*view.zoom*view.height/view.pixelHeight};
}

export function spriteScale(baseScale,zoom) {
  const physical=baseScale*zoom;
  const integer=Math.round(physical);
  // Snap only near an integer to avoid changing the authored character size.
  return integer>=1 && Math.abs(physical-integer)<.015 ? integer/zoom : baseScale;
}

