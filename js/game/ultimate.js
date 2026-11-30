/**
 * UltimateManager：玩家大招（手动技能）系统。
 *
 * 击杀怪兽积累能量，满后可手动释放一种战场技能：
 * - METEOR（陨石雨）：三次锁定密集敌群的范围打击
 * - FREEZE（全图冰冻）：所有怪物暂停移动 3 秒（冰冻状态）
 * - GOLD_RUSH（金币狂暴）：战中翻倍本波余下击杀赏金，整备时可预开给下一波
 * - REPAIR（战地抢修）：立即回满城堡和存活守卫的耐久，全部完好时保留能量。
 *
 * 能量上限 100，每次击杀 +4（BOSS +12）。满 100 后可释放。
 * 释放后能量清零，重新积累。
 *
 * 用法（main.js）：
 *   const ult = new UltimateManager();
 *   ult.onKill(monster.reward >= 50);  // 击杀时充能
 *   ult.update(dt, ctx);               // 推进大招持续效果
 *   ult.activate('meteor');            // 释放大招
 *   ult.energy                         // 当前能量值 0..100
 *   ult.isReady                        // 是否可释放
 */
export const UltimateType = {
  METEOR: 'meteor',
  FREEZE: 'freeze',
  GOLD_RUSH: 'gold_rush',
  REPAIR: 'repair',
};

export const ULTIMATE_DEFS = {
  [UltimateType.METEOR]: {
    key: UltimateType.METEOR,
    name: '陨石雨',
    label: '陨石',
    icon: '☄️',
    hotkey: 'Q',
    desc: '3 秒内落下 3 枚陨石，每枚打击最密集敌群，造成 60 点基础伤害',
    cost: 100,
    duration: 3.0,
  },
  [UltimateType.FREEZE]: {
    key: UltimateType.FREEZE,
    name: '全图冰冻',
    label: '冰冻',
    icon: '❄️',
    hotkey: 'W',
    desc: '冻结全场 3 秒，阻止新发射的敌方弹道并打断首领蓄力',
    cost: 100,
    duration: 3.0,
  },
  [UltimateType.GOLD_RUSH]: {
    key: UltimateType.GOLD_RUSH,
    name: '金币狂暴',
    prepare: true,
    label: '淘金',
    icon: '💰',
    hotkey: 'E',
    desc: '本波剩余击杀奖励翻倍，整备时可预开给下一波',
    cost: 100,
    duration: 0, // 无固定时长，波间自动结束
  },
  [UltimateType.REPAIR]: {
    key: UltimateType.REPAIR,
    name: '战地抢修',
    prepare: true,
    label: '抢修',
    icon: '✚',
    hotkey: 'R',
    desc: '立即回满城堡和所有存活守卫的耐久',
    cost: 100,
    duration: 0,
  },
};

const ENERGY_MAX = 100;
const ENERGY_PER_KILL = 4;
const ENERGY_PER_BOSS = 12;
const METEOR_INTERVAL = 1;
const METEOR_DAMAGE = 60;
const FREEZE_FACTOR = 0; // 完全停止

import { CONFIG } from '../config.js?v=balance';
const METEOR_RADIUS = CONFIG.CELL_SIZE * 1.5;

function strikeCluster(monsters, effects) {
  const live = monsters.filter(m => m.alive);
  if (!live.length) return null;
  let target = live[0], bestCount = 0;
  for (const center of live) {
    let count = 0;
    for (const m of live) if (Math.hypot(m.x-center.x, m.y-center.y) <= METEOR_RADIUS) count++;
    if (count > bestCount || (count === bestCount && center.dist > target.dist)) {
      target = center; bestCount = count;
    }
  }
  const {x,y} = target;
  for (const m of live) {
    if (Math.hypot(m.x-x, m.y-y) > METEOR_RADIUS) continue;
    const damage = m.takeDamage(METEOR_DAMAGE);
    effects?.spawnDamage(m.x,m.y,damage,'#ff8030');
  }
  effects?.spawnMeteor(x,y,METEOR_RADIUS);
  return {x,y,hitCount:bestCount};
}

export class UltimateManager {
  constructor(facilities = null, difficulty) {
    this.facilities = facilities;
    this.startEnergy = Object.hasOwn(CONFIG.START_ENERGY, difficulty) ? CONFIG.START_ENERGY[difficulty] : 0;
    this.energy = this.startEnergy;
    this.activeUltimate = null;       // 当前激活的大招类型
    this._timer = 0;                  // 大招剩余时长
    this._meteorTimer = 0;           // 陨石生成计时
    this._listeners = new Set();
  }

  /** 订阅能量/状态变化 */
  onChange(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  _emit() {
    this._listeners.forEach((fn) => fn());
  }

  /** 当前能量比例 0..1 */
  get energyRatio() {
    return this.energy / ENERGY_MAX;
  }

  /** 是否满能量可释放 */
  get isReady() {
    return this.energy >= ENERGY_MAX && !this.activeUltimate;
  }

  /** 是否有大招进行中 */
  get isActive() {
    return this.activeUltimate !== null;
  }

  /** 击杀时充能 */
  onKill(isBoss = false) {
    if (this.activeUltimate) return; // 大招期间不充能
    this.energy = Math.min(ENERGY_MAX, this.energy + (isBoss ? ENERGY_PER_BOSS : ENERGY_PER_KILL));
    this._emit();
  }

  canActivate(type, waves) {
    if (!this.isReady || !ULTIMATE_DEFS[type]?.key) return false;
    if (waves) {
      if (!waves.waveIndex || waves.isVictory || this.facilities?.economy.isGameOver()) return false;
      if (!ULTIMATE_DEFS[type].prepare && !waves.getActive().some(m => m.alive)) return false;
    }
    if (type !== UltimateType.REPAIR) return true;
    if (!this.facilities) return false;
    const { economy, soldiers } = this.facilities;
    return !economy.isGameOver() && (economy.baseLives < economy.maxLives ||
      soldiers.getAll().some(s => s.alive && s.hp < s.maxHp));
  }

  _repairFacilities() {
    const { economy, soldiers, basePosition, effects } = this.facilities;
    const showRepair = (position, amount) => {
      if (!effects || !amount) return;
      effects.spawnHeal(position.x, position.y - 12, amount);
      effects.spawnBlast(position.x, position.y, CONFIG.CELL_SIZE * .62, '#99dca4');
    };
    showRepair(basePosition, economy.repairBase());
    for (const soldier of soldiers.getAll()) showRepair(soldier, soldier.heal(soldier.maxHp));
  }

  /**
   * 释放大招。
   * @param {string} type UltimateType
   * @returns {boolean} 是否成功释放
   */
  activate(type, waves) {
    if (!this.canActivate(type, waves)) return false;
    this.energy = 0;
    if (type === UltimateType.REPAIR) {
      this._repairFacilities();
    } else {
      this.activeUltimate = type;
      this._timer = ULTIMATE_DEFS[type].duration;
      this._meteorTimer = 0;
    }
    this._emit();
    return true;
  }

  /**
   * 推进大招状态。由 main.js 在 update 中调用。
   * @param {number} dt
   * @param {object} ctx { monsters, effects, economy, waves }
   * @returns {object|null} 本帧产生的指令（如 meteor hit），供 main 处理
   */
  update(dt, ctx) {
    if (!this.activeUltimate) return null;

    let result = null;

    if (this.activeUltimate === UltimateType.METEOR) {
      const elapsed = Math.min(dt, this._timer);
      const hits = [];
      this._meteorTimer -= elapsed;
      while (this._meteorTimer < -1e-8) {
        this._meteorTimer += METEOR_INTERVAL;
        const hit = strikeCluster(ctx.monsters, ctx.effects);
        if (hit) hits.push(hit);
      }
      if (hits.length) result = {type:'meteor', hits};
      this._timer -= elapsed;
      if (this._timer < 1e-8) this._end();
    } else if (this.activeUltimate === UltimateType.FREEZE) {
      // 全图冰冻用当前固定步长刷新视觉状态，冻结期内波次同时暂停敌方出手。
      this._timer = Math.max(0, this._timer - dt);
      for (const m of ctx.monsters) {
        if (m.alive) m.applySlow(FREEZE_FACTOR, Math.min(dt, this._timer));
      }
      if (this._timer < 1e-8) this._end();
    } else if (this.activeUltimate === UltimateType.GOLD_RUSH) {
      // 金币狂暴：无固定时长，波间结束时由 main 调用 endGoldRush()
      // 不自动结束
    }

    return result;
  }

  /** 结束金币狂暴（波间调用） */
  endGoldRush() {
    if (this.activeUltimate === UltimateType.GOLD_RUSH) {
      this._end();
    }
  }

  /** 金币狂暴是否激活（用于击杀奖励翻倍判定） */
  get isGoldRushActive() {
    return this.activeUltimate === UltimateType.GOLD_RUSH;
  }

  /** 冰冻是否激活（用于渲染全屏冰蓝色覆盖） */
  get isFreezeActive() {
    return this.activeUltimate === UltimateType.FREEZE;
  }

  /** 陨石雨是否激活（用于渲染全屏火光） */
  get isMeteorActive() {
    return this.activeUltimate === UltimateType.METEOR;
  }

  /** 当前大招剩余秒数 */
  get remaining() {
    return Math.max(0, this._timer);
  }

  _end() {
    this.activeUltimate = null;
    this._timer = 0;
    this._meteorTimer = 0;
    this._emit();
  }

  /** 重置（重新开始游戏时调用） */
  reset() {
    this.energy = this.startEnergy;
    this.activeUltimate = null;
    this._timer = 0;
    this._meteorTimer = 0;
    this._emit();
  }
}
