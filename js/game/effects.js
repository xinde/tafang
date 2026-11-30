/**
 * EffectManager：战斗可视化特效。
 * - 飘字伤害数字
 * - 炮击溅射冲击环
 * - 近战斩击弧光
 * - 怪兽死亡爆裂
 * 所有特效都是短生命周期纯视觉对象，update 推进、过期清除。
 * 绘制由 main 渲染循环调用 draw(renderer) 完成（复用 renderer 图元）。
 */
export class EffectManager {
  constructor() {
    /** @type {Array<object>} */
    this.effects = [];
  }

  /** 飘起的伤害数字 */
  spawnDamage(x, y, amount, color = '#ffd24a') {
    this.effects.push({
      kind: 'damage', x, y, amount: Math.round(amount), color,
      life: 0.7, maxLife: 0.7, vy: -34,
    });
  }

  /** 回血飘字（击杀回血或抢修），颜色绿、前缀 + */
  spawnHeal(x, y, amount) {
    this.effects.push({
      kind: 'heal', x, y, amount: Math.round(amount), color: '#58d968',
      life: 0.7, maxLife: 0.7, vy: -34,
    });
  }

  /** 炮击溅射冲击环 */
  spawnBlast(x, y, radius, color = '#e07b3a') {
    this.effects.push({
      kind: 'blast', x, y, radius, color,
      life: 0.28, maxLife: 0.28,
    });
  }

  /** 近战斩击弧光（从士兵朝目标方向的一小段弧） */
  spawnSlash(x, y, angle, color = '#e8d24a') {
    this.effects.push({
      kind: 'slash', x, y, angle, color,
      life: 0.16, maxLife: 0.16,
    });
  }

  spawnArc(x, y, endX, endY) {
    this.effects.push({kind:'arc', x, y, endX, endY, life:.15, maxLife:.15});
  }

  spawnShards(x, y, radius, count) {
    const life = count === undefined ? .48 : .85;
    this.effects.push({kind:'shards', x, y, radius, count, life, maxLife:life});
  }

  spawnTransfer(x, y, endX, endY) {
    this.effects.push({kind:'transfer', x, y, endX, endY, life:.55, maxLife:.55});
  }

  /** 怪兽死亡爆裂 */
  spawnDeath(x, y, color = '#e05555') {
    this.effects.push({
      kind: 'death', x, y, color,
      life: 0.4, maxLife: 0.4,
    });
  }

  /** 陨石撞击特效（大招） */
  spawnMeteor(x, y, radius) {
    this.effects.push({
      kind: 'meteor', x, y, radius, color: '#ff6020',
      life: 0.5, maxLife: 0.5,
    });
  }

  update(dt) {
    for (const e of this.effects) {
      e.life -= dt;
      if (e.kind === 'damage' || e.kind === 'heal') e.y += e.vy * dt;
    }
    for (let i = this.effects.length - 1; i >= 0; i--) {
      if (this.effects[i].life <= 0) this.effects.splice(i, 1);
    }
  }

  /** 用 renderer 图元绘制所有特效 */
  draw(renderer) {
    const ctx = renderer.ctx;
    for (const e of this.effects) {
      const t = Math.max(0, e.life / e.maxLife); // 1 -> 0
      ctx.save();
      ctx.globalAlpha = t;
      if (e.kind === 'damage') {
        ctx.fillStyle = e.color;
        ctx.font = 'bold 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`-${e.amount}`, e.x, e.y);
      } else if (e.kind === 'heal') {
        ctx.fillStyle = e.color;
        ctx.font = 'bold 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`+${e.amount}`, e.x, e.y);
      } else if (e.kind === 'blast') {
        const r = e.radius * (1 - t * 0.4);
        ctx.strokeStyle = e.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(e.x, e.y, r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (e.kind === 'slash') {
        const r = 22;
        ctx.strokeStyle = e.color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(e.x, e.y, r, e.angle - 0.7, e.angle + 0.7);
        ctx.stroke();
      } else if (e.kind === 'arc') {
        const dx = e.endX - e.x, dy = e.endY - e.y;
        ctx.beginPath(); ctx.moveTo(e.x, e.y);
        ctx.lineTo(e.x + dx * .4 - dy * .07, e.y + dy * .4 + dx * .07);
        ctx.lineTo(e.x + dx * .62 + dy * .06, e.y + dy * .62 - dx * .06);
        ctx.lineTo(e.endX, e.endY);
        ctx.lineWidth = 3; ctx.strokeStyle = '#f1f6a0'; ctx.stroke();
      } else if (e.kind === 'shards') {
        const r = e.radius * (1 - t * .8);
        ctx.strokeStyle = '#92e9f6'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(e.x,e.y,r,0,Math.PI*2); ctx.stroke();
        for (let i=0; i<8; i++) {
          ctx.save(); ctx.translate(e.x,e.y); ctx.rotate(i*Math.PI/4);
          ctx.fillStyle = i%2 ? '#d7fcff' : '#63b7e2';
          ctx.beginPath(); ctx.moveTo(r+7,0); ctx.lineTo(r-5,4);
          ctx.lineTo(r-13,0); ctx.lineTo(r-5,-4); ctx.closePath(); ctx.fill(); ctx.restore();
        }
        if (e.count !== undefined) {
          ctx.font = 'bold 20px sans-serif'; ctx.textAlign = 'center';
          ctx.lineWidth = 4; ctx.strokeStyle = '#163d4c'; ctx.fillStyle = '#dcfcff';
          const label = '碎冰 ×' + e.count, y = e.y - 24 - (1-t)*15;
          ctx.strokeText(label,e.x,y); ctx.fillText(label,e.x,y);
        }
      } else if (e.kind === 'transfer') {
        ctx.strokeStyle = '#ffe1a1'; ctx.lineWidth = 3; ctx.setLineDash([8,6]);
        ctx.beginPath(); ctx.moveTo(e.x,e.y); ctx.lineTo(e.endX,e.endY); ctx.stroke();
        ctx.setLineDash([]);
        for (const [x,y] of [[e.x,e.y],[e.endX,e.endY]]) {
          const r = 9+(1-t)*16;
          ctx.strokeRect(x-r,y-r,r*2,r*2);
        }
      } else if (e.kind === 'death') {
        const r = 6 + (1 - t) * 18;
        ctx.strokeStyle = e.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(e.x, e.y, r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (e.kind === 'meteor') {
        // 陨石撞击：多层扩散环 + 火光填充
        const r = e.radius * (1 - t * 0.5);
        const r2 = e.radius * 0.5 * (1 - t * 0.3);
        ctx.fillStyle = `rgba(255,96,32,${0.3 * t})`;
        ctx.beginPath();
        ctx.arc(e.x, e.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(255,160,60,${t})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(e.x, e.y, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = `rgba(255,220,100,${t * 0.8})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(e.x, e.y, r2, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}
