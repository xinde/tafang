import { test } from 'node:test';
import assert from 'node:assert/strict';
import stages from '../config/maps.json' with {type:'json'};
import patterns from '../config/waves.json' with {type:'json'};
import { GameMap } from '../js/game/map.js';
import { Soldier, SoldierManager, TargetMode } from '../js/game/soldier.js';
import { Monster, MonsterType } from '../js/game/monster.js';
import { WEAPONS } from '../js/game/weapon.js';
import { WaveManager, campaignWaves } from '../js/game/wave.js';
import { ProjectileManager } from '../js/game/projectile.js';
import { EffectManager } from '../js/game/effects.js';
import { UltimateManager } from '../js/game/ultimate.js';
import { BattleTactics } from '../js/game/tactics.js';
import { BossStrike, BOSS_WINDUP } from '../js/game/boss-strike.js';
import { Economy } from '../js/game/economy.js';
import { UpgradeManager } from '../js/game/upgrade.js';
import { ENEMY_INTEL } from '../js/scouting.js';

const map = new GameMap();
function enemy(type, x, y = 24) {
  const unit = new Monster(map, {...MonsterType[type], hp:1000});
  unit.x = x; unit.y = y; unit.dist = x;
  return unit;
}
function fire(guard, target, monsters, tactic) {
  const projectiles = new ProjectileManager(), effects = new EffectManager();
  guard._fire(target, {monsters,projectiles,effects,tactic});
  projectiles.update(3,monsters,effects);
  return effects.effects;
}
function charge(ultimate) { for (let i=0; i<25; i++) ultimate.onKill(); }

test('近卫吸引射程内普通敌方射击；范围外或阵亡后恢复正常选敌', () => {
  const archer = enemy('ARCHER', 20), guard = new Soldier(2,0,'sword'), arrow = new Soldier(1,0,'arrow');
  assert.equal(guard.hp,145);
  assert.equal(arrow.hp,100);
  const combat = {soldiers:[arrow,guard]};
  assert.equal(archer.acquireTarget(combat).target,guard);
  guard.x = 450;
  assert.equal(archer.acquireTarget(combat).target,arrow);
  guard.x = 80; guard.takeDamage(9999);
  assert.equal(archer.acquireTarget(combat).target,arrow);
});

test('专职索敌按单位特长选择，手动领头与最近仍覆盖默认行为', () => {
  const sniper = new Soldier(0,0,'sniper'), frost = new Soldier(0,0,'frost'), mage = new Soldier(0,0,'magic');
  const fast = enemy('FAST',45), brute = enemy('ARMORED',65), caster = enemy('MAGE',70), forward = enemy('NORMAL',90);
  const wave = [forward,fast,brute,caster];
  assert.equal(sniper.acquireTarget(wave),brute);
  assert.equal(mage.acquireTarget(wave),caster);
  assert.equal(frost.acquireTarget(wave),fast);
  fast.applySlow(.5,1);
  assert.equal(frost.acquireTarget(wave),forward);
  const second = enemy('ARCHER',40);
  caster.applySeal(WEAPONS.magic.seal);
  assert.equal(mage.acquireTarget([caster,second,forward]),second);
  assert.ok(sniper.setTargetMode(TargetMode.FIRST));
  assert.equal(sniper.acquireTarget(wave),forward);
  assert.ok(sniper.setTargetMode(TargetMode.NEAREST));
  assert.equal(sniper.acquireTarget(wave),fast);
  assert.ok(!new Soldier(0,0,'arrow').setTargetMode(TargetMode.SPECIALTY));
});

test('符印随实际命中生效，只削弱后发远射；续期不叠加，吸血在到期后恢复', () => {
  const mage = enemy('MAGE',70), guard = new Soldier(0,0,'magic'), plain = enemy('NORMAL',80);
  const projectiles = new ProjectileManager();
  mage._fireProjectile(guard,projectiles);
  fire(guard,mage,[mage]);
  assert.equal(mage.sealRemaining,2);
  mage._fireProjectile(guard,projectiles);
  assert.deepEqual(projectiles.getAll().map(p=>p.damage), [7,5]);
  assert.equal(mage.healOnKill,.15);
  mage.update(1); fire(guard,mage,[mage]); mage.update(1.9);
  assert.ok(mage.sealRemaining>0);
  assert.equal(mage.healOnKill,.15);
  mage.update(.11);
  assert.equal(mage.healOnKill,.30);
  fire(guard,plain,[plain]); assert.equal(plain.sealRemaining,0);
});

test('封印巫师击破守卫时由波次结算实际返血；近卫仍承受完整的首领冲击', () => {
  const soldiers = new SoldierManager(), economy = new Economy();
  const guard = soldiers.add(new Soldier(2,2,'sword'));
  const m = enemy('MAGE',guard.x,guard.y);
  m.hp = 300; m.applySeal(WEAPONS.magic.seal);
  const boss = enemy('BOSS',guard.x,guard.y);
  boss.applySeal(WEAPONS.magic.seal);
  const strike = new BossStrike(boss,'tide');
  strike.advance(2,[guard],null,false);
  strike.advance(BOSS_WINDUP,[guard],null,false);
  assert.equal(guard.hp,guard.maxHp-30);
  guard.takeDamage(9999); guard.killedBy = m;
  const waves = new WaveManager(map,patterns,{soldiers});
  waves.active.push(m);
  waves.update(.01,economy);
  assert.equal(m.hp,450);
});

test('炮弹主目标与普通溅射分别结算，碎冰溅射恢复全伤且额外覆盖外围', () => {
  const gun = new Soldier(0,0,'cannon');
  const main = enemy('NORMAL',55), near = enemy('NORMAL',80), edge = enemy('NORMAL',145);
  fire(gun,main,[main,near,edge]);
  assert.equal(main.hp,978);
  assert.ok(Math.abs(near.hp-984.6)<1e-8);
  assert.equal(edge.hp,1000);
  main.applySlow(.5,1);
  fire(gun,main,[main,near,edge],'shatter');
  assert.equal(edge.hp,978); assert.equal(main.consumeFrost(),false);
});

test('分散在 2.5 格间隔的四个目标可连锁，路径连接的是实际不同的敌人', () => {
  const targets = [60,180,300,420].map(x=>enemy('NORMAL',x));
  const events = fire(new Soldier(0,0,'storm'), targets[0],targets);
  assert.deepEqual(targets.map(m=>1000-m.hp),[9,6,4,3]);
  assert.deepEqual(events.filter(e=>e.kind==='arc').map(e=>[e.x,e.endX]),[[60,180],[180,300],[300,420]]);
});

test('穿甲弩只从实际穿透的护甲获得伤害，击穿上限为八点', () => {
  const sniper = new Soldier(0,0,'sniper');
  for (const [armor, damage] of [[0,42],[5,47],[8,50],[10,48]]) {
    const target = enemy('TANK',90);
    target.armor = armor;
    fire(sniper,target,[target]);
    assert.equal(1000-target.hp,damage);
  }
});

test('三次陨石主动寻找密集区；累计时间和帧拆分不改变次数，单独首领可存活', () => {
  function volley(steps) {
    const units = [100,160,215,640].map(x=>enemy('NORMAL',x));
    const ult = new UltimateManager(); charge(ult); ult.activate('meteor');
    let impacts=0;
    for(const dt of steps) impacts += ult.update(dt,{monsters:units})?.hits.length || 0;
    return {impacts, hp:units.map(m=>m.hp), active:ult.isActive};
  }
  const expected = {impacts:3,hp:[820,820,820,1000],active:false};
  assert.deepEqual(volley([3]),expected);
  assert.deepEqual(volley(Array(180).fill(1/60)),expected);
  const boss = new Monster(map,MonsterType.BOSS), ult = new UltimateManager();
  charge(ult); ult.activate('meteor'); ult.update(3,{monsters:[boss]});
  assert.equal(boss.hp,95);
});

test('冰冻阻止普通远程敌人继续开火，解冻后仍按原能力攻击', () => {
  const economy = new Economy(), soldiers = new SoldierManager(), projectiles = new ProjectileManager();
  soldiers.add(new Soldier(1,2,'arrow'));
  const wave = new WaveManager(map,patterns,{soldiers});
  const mage = new Monster(map,MonsterType.MAGE), archer = new Monster(map,MonsterType.ARCHER);
  wave.active.push(mage,archer);
  for(let i=0;i<180;i++) wave.update(1/60,economy,null,projectiles,1,true);
  assert.equal(projectiles.getAll().length,0); assert.equal(mage.dist+archer.dist,0);
  wave.update(1/60,economy,null,projectiles,1,false);
  assert.equal(projectiles.getAll().length,2);
});

test('开局能量因战役而异；整备可预开淘金与抢修，攻击技能需要活的敌人', () => {
  for(const [tier,energy] of Object.entries({'初阵':40,'进阶':20,'艰难':0,'决战':0})) {
    const ult = new UltimateManager(null,tier); assert.equal(ult.energy,energy);
    ult.onKill(); ult.reset(); assert.equal(ult.energy,energy);
  }
  const economy = new Economy(), soldiers = new SoldierManager();
  const waves = new WaveManager(map,patterns,{soldiers});
  const ult = new UltimateManager({economy,soldiers,basePosition:map.getPathPosition(map.getPathLength())});
  charge(ult);
  assert.equal(ult.canActivate('gold_rush',waves),false);
  waves.waveIndex=1;
  assert.equal(ult.activate('freeze',waves),false);
  assert.equal(ult.activate('meteor',waves),false);
  assert.equal(ult.energy,100);
  assert.ok(ult.activate('gold_rush',waves)); assert.ok(ult.isGoldRushActive);
  ult.endGoldRush(); charge(ult); economy.damageBase(3);
  assert.ok(ult.activate('repair',waves)); assert.equal(economy.baseLives,economy.maxLives);
});

test('机动工坊只在每段整备的首笔实际出售返全价，下一波重置且不会凭空获利', () => {
  const tactics = new BattleTactics(), waves = new WaveManager(map,patterns,{tactics});
  waves.waveIndex=2; assert.ok(tactics.choose('salvage',waves));
  assert.ok(tactics.hasFreeSale(waves));
  assert.equal(tactics.saleRefund(45,waves),45); assert.equal(tactics.saleRefund(45,waves),36);
  waves.startNextWave(); assert.equal(tactics.saleRefund(45,waves),36);
  waves.spawning=false; waves._queue=[];
  assert.ok(tactics.hasFreeSale(waves)); assert.equal(tactics.saleRefund(70,waves),70);
});

test('最低开局收入足以解锁并部署一名秘术师；三类强化仍分别消耗金币', () => {
  const econ = new Economy({startGold:Math.min(...stages.maps.map(s=>s.startGold))}), up = new UpgradeManager();
  assert.equal(up.getMagicUnlockCost(),55);
  assert.ok(up.unlockMagic(econ)); assert.ok(econ.spend(WEAPONS.magic.cost)); assert.equal(econ.gold,15);
  assert.equal(up.unlockMagic(econ),false);
  assert.deepEqual(['damage','fireRate','range'].map(k=>up.getCost(k)),[40,45,35]);
});

test('所有 78 波的敌情显示与实际入队的种类、数量及成长后的血量护甲一致', () => {
  const encountered = new Set();
  for(const stage of stages.maps) {
    const m = new GameMap(stage), waves = new WaveManager(m,campaignWaves(patterns,stage));
    for(let i=1;i<=waves.maxWaves;i++) {
      const preview=waves.scoutWave(i), actual=waves._buildWave(i);
      assert.deepEqual(preview.map(r=>r.key),[...new Set(actual.map(r=>r.key))]);
      for(const r of preview) {
        const group=actual.filter(c=>c.key===r.key);
        assert.equal(r.count,group.length);
        for(const member of group) assert.deepEqual([member.hp,member.armor,member.speed,member.ranged],[r.hp,r.armor,r.speed,r.ranged]);
        encountered.add(r.key);
      }
    }
    assert.deepEqual(waves.scoutWave(0),[]);
  }
  assert.equal(encountered.size,8);
  assert.deepEqual(new Set(Object.keys(ENEMY_INTEL)),encountered);
  assert.equal(Object.keys(WEAPONS).length,7);
});
