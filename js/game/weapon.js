import { CONFIG } from '../config.js?v=balance';

/**
 * 武器类型定义。每种武器决定士兵的 range/damage/fireRate/弹道行为。
 * combat 与 UI 都以此为单一数据源，新增武器只需在此加一项。
 *
 * 可选差异化能力字段（缺省即无该特性，向后兼容）：
 * - pierce  护甲穿透：结算伤害时忽略的护甲点数（克制 ARMORED/BOSS）。
 * - slow    减速：{ factor, duration }，命中后按比例减速目标若干秒（控制/辅助）。
 * - chain   链式：{ count, range, falloff }，弹道命中后跳跃攻击附近额外目标（对群）。
 */
export const WeaponType = {
  SWORD: 'sword',   // 近战剑：短程、高伤、即时光圈斩击，无弹道
  ARROW: 'arrow',   // 弓箭：远程、中伤、快攻速、快速追踪弹道
  CANNON: 'cannon', // 炮击：远程、高伤、慢攻速、范围溅射弹道
  MAGIC: 'magic',   // 秘术师：远程快速追踪弹，给远射单位施加符印
  SNIPER: 'sniper', // 狙击：超远程、单发高伤、护甲穿透，极慢攻速（克制硬甲/Boss）
  FROST: 'frost',   // 寒冰：中程低伤、命中减速，控制辅助
  STORM: 'storm',   // 雷霆：中程、链式闪电跳跃多目标，对群
};

export const WEAPONS = {
  [WeaponType.SWORD]: {
    type: WeaponType.SWORD,
    name: '近卫',
    tag: '近战',
    range: CONFIG.CELL_SIZE * 1.4,  // 攻击范围（像素）
    damage: 12,
    fireRate: 1.6,                  // 每秒攻击次数
    projectileSpeed: 0,             // 0 = 即时命中，无弹道
    aoe: 0,                         // 溅射半径（像素），0 = 单体
    color: '#e8d24a',
    cost: CONFIG.SOLDIER_COST,
    maxHp: 145,
    drawsFire: true,
    desc: '耐久 145，在敌方射程内优先承受远程普攻。适合在弯道保护后排。',
  },
  [WeaponType.ARROW]: {
    type: WeaponType.ARROW,
    name: '弩手',
    tag: '速射',
    range: CONFIG.CELL_SIZE * 3.5,
    damage: 7,
    fireRate: 2.2,
    projectileSpeed: 420,           // 像素/秒
    aoe: 0,
    color: '#4aa3e8',
    cost: CONFIG.SOLDIER_COST + 10,
    desc: '快速追击单个目标。适合追快狼，遇到厚甲可搭配穿甲弩。',
  },
  [WeaponType.CANNON]: {
    type: WeaponType.CANNON,
    name: '重炮',
    tag: '溅射',
    range: CONFIG.CELL_SIZE * 4.5,
    damage: 22,
    fireRate: 0.6,
    projectileSpeed: 220,
    aoe: CONFIG.CELL_SIZE * 1.2,    // 范围溅射
    splashFactor: .70,
    projRadius: 6,
    color: '#e07b3a',
    cost: CONFIG.SOLDIER_COST + 30,
    desc: '主目标承受全伤，附近敌人承受 70% 基础伤害。适合密集队列。',
  },
  [WeaponType.MAGIC]: {
    type: WeaponType.MAGIC,
    name: '秘术师',
    tag: '封印',
    range: CONFIG.CELL_SIZE * 4,
    damage: 10,
    fireRate: 2.0,
    projectileSpeed: 520,
    aoe: 0,
    color: '#b06ae0',
    cost: CONFIG.SOLDIER_COST + 25,
    seal: {duration: 2, shotFactor: .70, healFactor: .50},
    specialty: { key:'casters', label:'优先远敌' },
    desc: '符印持续 2 秒。敌方远射对守卫的伤害降低 30%，击破守卫时的回血减半。',
  },
  [WeaponType.SNIPER]: {
    type: WeaponType.SNIPER,
    name: '穿甲弩',
    tag: '穿甲',
    range: CONFIG.CELL_SIZE * 5.5,  // 全场最远
    damage: 42,                     // 单发高伤
    fireRate: 0.5,                  // 极慢攻速（2 秒一发）
    projectileSpeed: 720,           // 高速子弹
    aoe: 0,
    pierce: 8,                      // 覆盖战役后段铁卫和领主的成长护甲
    bonusPerArmor: 1,
    projRadius: 3,
    color: '#e04848',
    cost: CONFIG.SOLDIER_COST + 50,
    specialty: { key:'armor', label:'优先重甲' },
    desc: '每穿透 1 点实际护甲额外造成 1 伤，最多穿透 8 点。默认优先重甲，同甲优先高生命。',
    fireSfx: 'fire_cannon',
    hitSfx: 'hit_cannon',
  },
  [WeaponType.FROST]: {
    type: WeaponType.FROST,
    name: '霜晶',
    tag: '控制',
    range: CONFIG.CELL_SIZE * 3.0,
    damage: 5,                      // 低伤，定位控制辅助
    fireRate: 1.8,
    projectileSpeed: 380,
    aoe: 0,
    slow: { factor: 0.5, duration: 1.5 }, // 命中减速 50%，持续 1.5s
    projRadius: 4,
    color: '#5fd0e8',
    cost: CONFIG.SOLDIER_COST + 20,
    specialty: { key:'runners', label:'优先快敌' },
    desc: '减速 50%，持续 1.5 秒。优先拦住尚未减速的快敌，适合为炮塔争取时间。',
    fireSfx: 'fire_magic',
    hitSfx: 'hit_magic',
  },
  [WeaponType.STORM]: {
    type: WeaponType.STORM,
    name: '雷塔',
    tag: '连锁',
    range: CONFIG.CELL_SIZE * 3.0,
    damage: 9,
    fireRate: 1.4,
    projectileSpeed: 620,
    aoe: 0,
    chain: { count: 3, range: CONFIG.CELL_SIZE * 2.6, falloff: 0.7 },
    projRadius: 4,
    color: '#a8e04a',
    cost: CONFIG.SOLDIER_COST + 40,
    desc: '每跳最多跨 2.6 格，最多命中 4 个不同目标。适合蝠群和间隔较开的混编队。',
    fireSfx: 'fire_magic',
    hitSfx: 'hit_magic',
  },
};

export function getWeapon(type) {
  return WEAPONS[type] || WEAPONS[WeaponType.SWORD];
}
