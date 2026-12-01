// All geometry is measured at the feet in the fixed 1920 x 1080 map.
const rectangle=(left,top,right,bottom)=>[[left,top],[right,top],[right,bottom],[left,bottom]];
export const SPACES={
  'room-plaza':{spawn:{x:960,y:620},floor:[rectangle(56,56,1864,956)],furniture:[]},
  'room-lobby':{
    spawn:{x:960,y:800},
    floor:[[[35,695],[720,674],[1180,674],[1880,700],[1880,956],[35,956]]],
    furniture:[
      {id:'sofa',walkable:true,polygon:[[45,602],[325,602],[400,720],[365,790],[50,790]]},
      {id:'bookcase',walkable:false,polygon:rectangle(20,230,230,600)},
      {id:'tree-and-gifts',walkable:false,polygon:[[320,650],[550,650],[575,735],[410,735]]},
      {id:'coffee-table',walkable:false,polygon:[[205,750],[440,750],[450,830],[205,830]]},
      {id:'bench',walkable:false,polygon:rectangle(1485,604,1730,720)},
      {id:'plant',walkable:false,polygon:rectangle(1790,590,1886,760)}
    ]
  },
  'room-private':{
    spawn:{x:960,y:700},
    floor:[[[95,430],[360,430],[445,400],[720,405],[1000,410],[1450,430],[1825,490],
      [1825,755],[1720,902],[1110,925],[1110,956],[810,956],[810,925],[210,902],[90,755]]],
    furniture:[
      {id:'bed',walkable:true,polygon:[[125,310],[345,310],[355,530],[120,530]]},
      {id:'cushion-chair',walkable:true,polygon:[[540,330],[680,330],[730,410],[530,430]]},
      {id:'desk',walkable:false,polygon:rectangle(1450,375,1740,485)},
      {id:'side-table',walkable:false,polygon:rectangle(80,550,285,700)},
      {id:'bookcase',walkable:false,polygon:rectangle(1730,160,1880,490)},
      {id:'fireplace',walkable:false,polygon:rectangle(795,240,1100,408)}
    ]
  }
};

export function insidePolygon(x,y,polygon) {
  let inside=false;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++) {
    const [ax,ay]=polygon[j],[bx,by]=polygon[i];
    const cross=(x-ax)*(by-ay)-(y-ay)*(bx-ax);
    if(Math.abs(cross)<1e-7 && x>=Math.min(ax,bx)-1e-7 && x<=Math.max(ax,bx)+1e-7 &&
        y>=Math.min(ay,by)-1e-7 && y<=Math.max(ay,by)+1e-7) return true;
    if((ay>y)!==(by>y) && x<(bx-ax)*(y-ay)/(by-ay)+ax) inside=!inside;
  }
  return inside;
}

export function canStand(space,x,y) {
  const map=SPACES[space] ?? SPACES['room-lobby'];
  if(!Number.isFinite(x)||!Number.isFinite(y)||x<56||x>1864||y<56||y>956) return false;
  const allowed=map.floor.some(p=>insidePolygon(x,y,p)) ||
    map.furniture.some(f=>f.walkable&&insidePolygon(x,y,f.polygon));
  return allowed&&!map.furniture.some(f=>!f.walkable&&insidePolygon(x,y,f.polygon));
}

export function standInSpace(space,x,y) {
  const map=SPACES[space] ?? SPACES['room-lobby'];
  x=Math.max(56,Math.min(1864,Number.isFinite(x)?x:map.spawn.x));
  y=Math.max(56,Math.min(956,Number.isFinite(y)?y:map.spawn.y));
  if(canStand(space,x,y)) return {x,y};
  let nearest=map.spawn,best=Infinity;
  const consider=(cx,cy)=>{
    if(!canStand(space,cx,cy)) return;
    const distance=(x-cx)**2+(y-cy)**2;
    if(distance<best) {nearest={x:cx,y:cy};best=distance;}
  };
  for(const p of [...map.floor,...map.furniture.map(f=>f.polygon)]) {
    for(let i=0;i<p.length;i++) {
      const [ax,ay]=p[i],[bx,by]=p[(i+1)%p.length];
      const length=(bx-ax)**2+(by-ay)**2;
      const t=Math.max(0,Math.min(1,((x-ax)*(bx-ax)+(y-ay)*(by-ay))/length));
      const cx=ax+(bx-ax)*t,cy=ay+(by-ay)*t;
      for(const dx of [-1,0,1]) for(const dy of [-1,0,1]) consider(cx+dx,cy+dy);
    }
  }
  return {x:nearest.x,y:nearest.y};
}

export function moveInSpace(space,from,to) {
  let {x,y}=standInSpace(space,from.x,from.y);
  const count=Math.max(1,Math.ceil(Math.hypot(to.x-x,to.y-y)/4));
  const dx=(to.x-x)/count,dy=(to.y-y)/count;
  for(let i=0;i<count;i++) {
    if(canStand(space,x+dx,y+dy)) {x+=dx;y+=dy;}
    else {
      if(canStand(space,x+dx,y)) x+=dx;
      if(canStand(space,x,y+dy)) y+=dy;
    }
  }
  return {x,y};
}
