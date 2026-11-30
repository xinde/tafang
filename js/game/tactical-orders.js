import { CellType } from './map.js?v=tactics';
import { Projectile } from './projectile.js?v=orders';
import { audio } from '../engine/audio.js';

export const ICE_MINE = {radiusInCells: 1.65, fuse: 3, slow: .5, slowSeconds: 2, damage: 22, extraDamage: 6, maxExtras: 3};
export const HUNT = {seconds: 4, arrows: 3, spacing: .26, damage: 10, pierce: 2, speed: 760};

/** 主动指令与 100 点能量技能各自计量。整备时部署的指令属于即将开打的一波。 */
export class TacticalOrders {
  constructor({tactics, waves, soldiers, map, economy, projectiles, effects}) {
    Object.assign(this, {tactics, waves, soldiers, map, economy, projectiles, effects});
    this.wave = 0;
    this.uses = 0;
    this.aim = null;
    this.mine = null;
    this.hunt = null;
    this.mover = null;
    this.chained = false;
    this.feedback = '';
    this.lastResult = '';
    this.pads = map.sites ?? Array.from({length: map.rows*map.cols}, (_,i) => [i%map.cols,Math.floor(i/map.cols)]);
    this.stats = {bursts:0, hits:0, chilled:0, marks:0, kills:0, moves:0, dodges:0};
  }

  get radius() { return this.map.cellSize * ICE_MINE.radiusInCells; }
  get focusTarget() { return this.hunt?.target.alive ? this.hunt.target : null; }
  get summary() {
    const {bursts,hits,marks,kills,moves,dodges} = this.stats;
    let active = '';
    if (bursts || this.stats.chilled) active = '冰雷减速 ' + this.stats.chilled + ' 次 · 爆裂命中 ' + hits + ' 次';
    if (marks) active = '点名 ' + marks + ' 次 · 击破 ' + kills + ' 名目标';
    if (moves) active = '移防 ' + moves + ' 次' + (dodges ? ' · 躲开首领冲击 ' + dodges + ' 次' : '');
    return [active,this.tactics.passiveResult].filter(Boolean).join(' · ');
  }

  syncWave() {
    if (this.hunt && !this.hunt.target.alive) this.finishHunt();
    const w = this.waves;
    const number = !this.tactics.choice || this.economy.isGameOver() || w.isVictory ? 0 :
      w.waveIndex + (w.isWaveInProgress() ? 0 : 1);
    if (number === this.wave) return;
    this.wave = number;
    this.uses = number ? 1 : 0;
    this.chained = false;
    this.mine = null;
    this.hunt = null;
    this.cancel();
  }

  cancel() {
    this.aim = null;
    this.mover = null;
    this.feedback = '';
  }

  visibleEnemies() {
    const width = this.map.cols * this.map.cellSize, height = this.map.rows * this.map.cellSize;
    return this.waves.getActive().filter(m => m.alive && m.x >= 0 && m.y >= 0 && m.x <= width && m.y <= height);
  }

  canAim() {
    if (!this.wave || this.aim || this.hunt) return false;
    if (this.mine) return this.mine.fuse === null;
    if (!this.uses) return false;
    if (this.tactics.choice === 'volley') return this.visibleEnemies().length > 0;
    if (this.tactics.choice === 'salvage') {
      return this.soldiers.getAll().some(s => s.alive) && this.pads.some(([c,r]) => this.map.canPlace(c,r));
    }
    return true;
  }

  begin() {
    this.syncWave();
    if (!this.canAim()) return false;
    this.aim = {shatter:'road', volley:'enemy', salvage:'guard'}[this.tactics.choice];
    this.feedback = '';
    return true;
  }

  // 可点击的目标也用于方向键逐个选择，避免要求键盘玩家在棋盘上逐格找人。
  aimPoints() {
    const size = this.map.cellSize;
    const cell = (col,row) => ({col,row,x:(col+.5)*size,y:(row+.5)*size});
    if (this.aim === 'enemy') return this.visibleEnemies().sort((a,b) => b.dist-a.dist)
      .map(m => ({x:m.x,y:m.y,col:Math.floor(m.x/size),row:Math.floor(m.y/size)}));
    if (this.aim === 'guard') return this.soldiers.getAll().filter(s=>s.alive).map(s=>cell(s.col,s.row));
    if (this.aim === 'pad') return this.pads.filter(([c,r])=>this.map.canPlace(c,r)).map(([c,r])=>cell(c,r));
    const road = [];
    if (this.aim === 'road') for (let n=0; n<this.map.getPathLength(); n+=size) {
      const p = this.map.getPathPosition(n), c = Math.floor(p.x/size), r = Math.floor(p.y/size);
      if (this.map.getCell(c,r) === CellType.PATH) road.push(cell(c,r));
    }
    return road;
  }

  enemyAt({x,y}) {
    let best = null, nearest = Infinity;
    for (const m of this.visibleEnemies()) {
      const d = Math.hypot(m.x-x, m.y-y);
      if (d <= Math.max(this.map.cellSize*.7, m.radiusPx+6) && d < nearest) { best = m; nearest = d; }
    }
    return best;
  }

  reject(reason) { this.feedback = reason; return false; }

  select(point) {
    this.syncWave();
    if (!this.aim || !point) return false;
    const {col,row} = point;
    if (this.aim !== 'enemy' && (!Number.isInteger(col) || !Number.isInteger(row))) return this.reject('请点战场上的格子');
    switch (this.aim) {
      case 'road': {
        if (this.map.getCell(col,row) !== CellType.PATH) return this.reject('请点敌人经过的土路或桥面');
        // 未接敌的地雷可以换位，确认后才替换原地雷。
        const size = this.map.cellSize;
        this.mine = {x:(col+.5)*size,y:(row+.5)*size,fuse:null,touched:new Set()};
        this.uses = 0;
        this.lastResult = '';
        audio.play('place');
        break;
      }
      case 'enemy': {
        const target = this.enemyAt(point);
        if (!target) return this.reject('请点战场上的一名敌人');
        this.hunt = {target,remaining:HUNT.seconds,arrows:HUNT.arrows-1,nextArrow:HUNT.spacing};
        this.uses--;
        this.stats.marks++;
        this.lastResult = '';
        this.fireArrow(target);
        break;
      }
      case 'guard': {
        const unit = this.soldiers.getAt(col,row);
        if (!unit?.alive) return this.reject('先点要移防的守卫');
        this.mover = unit;
        this.aim = 'pad';
        this.feedback = '';
        return true;
      }
      case 'pad': {
        const unit = this.mover;
        if (!unit?.alive) { this.cancel(); return false; }
        const {x,y} = unit;
        if (!this.soldiers.relocate(unit,col,row,this.map)) return this.reject('请选另一个空石台');
        const dodged = this.waves.evadeBossStrikes(unit);
        this.uses--;
        this.stats.moves++;
        this.stats.dodges += dodged;
        this.lastResult = unit.weapon.name + '已移防' + (dodged ? '，避开首领冲击' : '，已就位');
        this.effects?.spawnTransfer(x,y,unit.x,unit.y);
        audio.play('place');
        break;
      }
    }
    this.cancel();
    return true;
  }

  fireArrow(target) {
    const b = this.map.baseCell, size = this.map.cellSize;
    this.projectiles.add(new Projectile({
      x:(b.col+.5)*size, y:(b.row+.5)*size-10, target, speed:HUNT.speed, damage:HUNT.damage,
      pierce:HUNT.pierce, radius:4, color:'#ffe7a2', hitSfx:'hit_arrow', weaponType:'support',
    }));
    audio.play('fire_arrow');
  }

  insideMine() {
    if (!this.mine) return [];
    return this.waves.getActive().filter(m=>m.alive && Math.hypot(m.x-this.mine.x,m.y-this.mine.y) <= this.radius);
  }

  detonate(automatic = false) {
    if (!this.mine || this.mine.fuse === null || !this.waves.isWaveInProgress()) return false;
    const targets = this.insideMine();
    if (!automatic && !targets.length) return false;
    const damage = ICE_MINE.damage + ICE_MINE.extraDamage * Math.min(ICE_MINE.maxExtras, Math.max(0,targets.length-1));
    for (const m of targets) {
      const dealt = m.takeDamage(damage);
      this.effects?.spawnDamage(m.x,m.y,dealt,'#befbff');
    }
    this.stats.bursts++;
    this.stats.hits += targets.length;
    this.lastResult = targets.length ? '碎冰引爆 · 命中 ' + targets.length + ' 名敌人' :
      '冰雷消散 · 此前已减速 ' + this.mine.touched.size + ' 名敌人';
    this.effects?.spawnShards(this.mine.x,this.mine.y,this.radius,targets.length);
    this.mine = null;
    audio.play('hit_magic');
    return true;
  }

  finishHunt() {
    const target = this.hunt.target;
    const killed = !target.alive && !target.reachedBase;
    this.hunt = null;
    if (killed) {
      this.stats.kills++;
      this.lastResult = '点名击破';
      if (!this.chained && this.waves.isWaveInProgress() && !this.economy.isGameOver()) {
        this.chained = true;
        this.uses = 1;
      }
    } else this.lastResult = target.reachedBase ? '目标已突围' : '集火结束';
  }

  update(dt) {
    this.syncWave();
    if (!this.wave || this.aim || !this.waves.isWaveInProgress()) return;
    if (this.mine) {
      const targets = this.insideMine();
      if (targets.length && this.mine.fuse === null) this.mine.fuse = ICE_MINE.fuse;
      for (const m of targets) {
        if (!this.mine.touched.has(m)) {
          m.applySlow(ICE_MINE.slow,ICE_MINE.slowSeconds);
          this.mine.touched.add(m);
          this.stats.chilled++;
        }
      }
      if (this.mine.fuse !== null) {
        this.mine.fuse -= dt;
        if (this.mine.fuse <= 1e-8) this.detonate(true);
      }
    }
    if (this.hunt) {
      const hunt = this.hunt;
      hunt.nextArrow -= Math.min(dt,hunt.remaining);
      while (hunt.arrows && hunt.nextArrow <= 1e-8) {
        this.fireArrow(hunt.target); hunt.arrows--; hunt.nextArrow += HUNT.spacing;
      }
      hunt.remaining -= dt;
      if (hunt.remaining <= 1e-8) this.finishHunt();
    }
  }
}
