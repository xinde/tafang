import { CellType } from '../game/map.js?v=tactics';
import { HUNT, ICE_MINE } from '../game/tactical-orders.js';

function corners(ctx, x, y, radius, color) {
  ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.beginPath();
  for (const [dx,dy] of [[-1,-1],[1,-1],[-1,1],[1,1]]) {
    ctx.moveTo(x+dx*(radius-7),y+dy*radius);
    ctx.lineTo(x+dx*radius,y+dy*radius);
    ctx.lineTo(x+dx*radius,y+dy*(radius-7));
  }
  ctx.stroke();
}

function iceField(ctx,x,y,radius,remaining,map) {
  ctx.save();
  ctx.beginPath(); ctx.arc(x,y,radius,0,Math.PI*2); ctx.clip();
  ctx.beginPath();
  for (const [i,p] of map.waypoints.entries()) {
    const cx = (p.col+.5)*map.cellSize, cy = (p.row+.5)*map.cellSize;
    if (i) ctx.lineTo(cx,cy); else ctx.moveTo(cx,cy);
  }
  ctx.lineJoin = 'round'; ctx.lineWidth = map.cellSize*.55; ctx.strokeStyle = '#99deeecc'; ctx.stroke();
  ctx.lineWidth = 2; ctx.strokeStyle = '#e1ffff'; ctx.setLineDash([6,7]); ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#70dbe928'; ctx.strokeStyle = '#c4fbff'; ctx.lineWidth = 3;
  ctx.setLineDash([10,5]); ctx.beginPath(); ctx.arc(x,y,radius,0,Math.PI*2); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
  if (remaining !== null) {
    ctx.lineWidth = 5; ctx.strokeStyle = '#64c6e8'; ctx.beginPath();
    ctx.arc(x,y,radius-5,-Math.PI/2,-Math.PI/2+2*Math.PI*Math.max(0,remaining/ICE_MINE.fuse)); ctx.stroke();
  }
  ctx.fillStyle = '#235a75'; ctx.strokeStyle = '#d8ffff'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(x,y-17); ctx.lineTo(x+10,y-2); ctx.lineTo(x,y+10); ctx.lineTo(x-10,y-2); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#8ef2ff'; ctx.fillRect(x-2,y-11,4,15);
}

export function drawOrderGround(renderer, commands, hover) {
  if (!commands.wave) return;
  const {ctx,cellSize:size} = renderer;
  ctx.save();
  if (commands.mine) iceField(ctx,commands.mine.x,commands.mine.y,commands.radius,commands.mine.fuse,commands.map);
  if (commands.aim === 'road') {
    ctx.strokeStyle = '#92ecedb0'; ctx.lineWidth = 4; ctx.setLineDash([8,8]);
    ctx.beginPath();
    for (const [i,p] of commands.map.waypoints.entries()) {
      const x = (p.col+.5)*size, y = (p.row+.5)*size;
      if (i===0) ctx.moveTo(x,y); else ctx.lineTo(x,y);
    }
    ctx.stroke(); ctx.setLineDash([]);
    if (hover && commands.map.getCell(hover.col,hover.row)===CellType.PATH) {
      iceField(ctx,(hover.col+.5)*size,(hover.row+.5)*size,commands.radius,null,commands.map);
    }
  } else if (commands.aim === 'pad' && hover && commands.map.canPlace(hover.col,hover.row)) {
    renderer.drawRoadCoverage(commands.map.coveredRoad(hover.col,hover.row,commands.mover.range));
    ctx.strokeStyle = '#ffe1a1'; ctx.lineWidth = 3; ctx.setLineDash([7,5]);
    ctx.beginPath(); ctx.moveTo(commands.mover.x,commands.mover.y);
    ctx.lineTo((hover.col+.5)*size,(hover.row+.5)*size); ctx.stroke();
  }
  ctx.restore();
}

export function drawSupportArrow(ctx, shot) {
  const angle = Math.atan2(shot._ty - shot.y, shot._tx - shot.x);
  ctx.save();
  ctx.translate(shot.x, shot.y);
  ctx.rotate(angle);
  ctx.fillStyle = '#9d703e';
  ctx.fillRect(-19, -3, 20, 6);
  ctx.fillStyle = '#ffe6a4';
  ctx.fillRect(-18, -1, 18, 2);
  ctx.beginPath();
  ctx.moveTo(6, 0);
  ctx.lineTo(-4, -5);
  ctx.lineTo(-4, 5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function drawOrderTargets(renderer, commands, hover) {
  if (!commands.aim && !commands.focusTarget) return;
  const {ctx,cellSize:size} = renderer;
  ctx.save();
  if (commands.aim === 'guard') {
    for (const s of commands.soldiers.getAll()) if (s.alive) corners(ctx,s.x,s.y,size*.47,'#ffe19b');
  } else if (commands.aim === 'pad') {
    const from = commands.mover;
    corners(ctx,from.x,from.y,size*.48,'#ffe19b');
    for (const p of commands.aimPoints()) corners(ctx,p.x,p.y,size*.35,'#c6edb1');
  } else if (commands.aim === 'enemy') {
    const pick = hover && commands.enemyAt(hover);
    for (const m of commands.visibleEnemies()) corners(ctx,m.x,m.y,m.radiusPx+5,pick===m?'#ffecaa':'#e9c783');
  }
  const prey = commands.focusTarget;
  if (prey) {
    corners(ctx,prey.x,prey.y,prey.radiusPx+7,'#ffe9a8');
    const y = prey.y-prey.radiusPx-13;
    ctx.fillStyle = '#503b32'; ctx.fillRect(prey.x-8,y-8,16,10);
    ctx.fillStyle = '#ffdc79'; ctx.fillRect(prey.x-6,y-5,12,2);
    ctx.fillRect(prey.x-2,y-6,4,10);
    ctx.lineWidth = 3; ctx.strokeStyle = '#ffdc79'; ctx.beginPath();
    ctx.arc(prey.x,prey.y,prey.radiusPx+10,-Math.PI/2,-Math.PI/2+Math.PI*2*commands.hunt.remaining/HUNT.seconds); ctx.stroke();
  }
  ctx.restore();
}
