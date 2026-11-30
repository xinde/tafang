import { test } from 'node:test';
import assert from 'node:assert/strict';
import stages from '../config/maps.json' with {type:'json'};
import patterns from '../config/waves.json' with {type:'json'};
import { GameMap, CellType } from '../js/game/map.js';
import { WaveManager, campaignWaves } from '../js/game/wave.js';
import { SoldierManager, Soldier, TargetMode } from '../js/game/soldier.js';
import { Monster, MonsterType } from '../js/game/monster.js';
import { ProjectileManager } from '../js/game/projectile.js';
import { EffectManager } from '../js/game/effects.js';
import { Economy } from '../js/game/economy.js';
import { BattleTactics } from '../js/game/tactics.js';
import { TacticalOrders } from '../js/game/tactical-orders.js';
import { Input } from '../js/engine/input.js';

const dt = 1/60;
function arena(choice) {
  const stage = stages.maps[0], map = new GameMap(stage), economy = new Economy(stage);
  const soldiers = new SoldierManager(), tactics = new BattleTactics(), projectiles = new ProjectileManager(), effects = new EffectManager();
  const waves = new WaveManager(map,campaignWaves(patterns,stage),{soldiers,tactics});
  const cmd = new TacticalOrders({map,economy,soldiers,tactics,projectiles,waves,effects});
  const point = (col,row) => ({col,row,x:(col+.5)*map.cellSize,y:(row+.5)*map.cellSize});
  const pad = i => point(...stage.sites[i]);
  const addGuard = (i,type) => {
    const {col,row} = pad(i);
    assert.ok(map.occupy(col,row));
    return soldiers.add(new Soldier(col,row,type));
  };
  const addEnemy = (x,y,hp=100,type=MonsterType.NORMAL) => {
    const m = new Monster(map,{...type,hp});
    m.x=x; m.y=y; m.dist=x; waves.active.push(m);
    return m;
  };
  assert.equal(cmd.begin(), false);
  waves.waveIndex=2;
  if(choice) assert.ok(tactics.choose(choice,waves));
  cmd.syncWave();
  return {stage,map,economy,soldiers,tactics,projectiles,effects,waves,cmd,point,pad,addGuard,addEnemy};
}

test('冰雷可提前布置、取消和接敌前改位，同一波开打不会再发一枚', () => {
  const a=arena('shatter'),road=a.point(2,5);
  assert.equal(a.cmd.wave,3); assert.equal(a.cmd.uses,1);
  assert.ok(a.cmd.begin());assert.equal(a.cmd.select(a.pad(0)),false);
  assert.equal(a.cmd.select(a.point(a.map.baseCell.col,a.map.baseCell.row)),false);
  a.cmd.cancel();assert.equal(a.cmd.uses,1);
  assert.ok(a.cmd.begin());assert.ok(a.cmd.select(road));
  const first=a.cmd.mine;
  assert.ok(a.cmd.begin());a.cmd.cancel();assert.equal(a.cmd.mine,first);
  assert.ok(a.cmd.begin());assert.ok(a.cmd.select(a.point(3,5)));
  assert.notEqual(a.cmd.mine,first);assert.equal(a.cmd.uses,0);
  assert.ok(a.waves.startNextWave());a.cmd.update(dt);
  assert.equal(a.cmd.wave,3);assert.equal(a.cmd.uses,0);assert.equal(a.cmd.mine.fuse,null);
  assert.equal(a.cmd.detonate(),false);assert.equal(a.economy.gold,a.stage.startGold);
});

test('无霜晶和重炮也能聚怪并手动引爆，伤害按此时圈内敌人数结算', () => {
  const a=arena('shatter'),c=a.point(3,5);
  a.cmd.begin();a.cmd.select(c);a.waves.startNextWave();
  const x=a.addEnemy(c.x,c.y),y=a.addEnemy(c.x+20,c.y),z=a.addEnemy(c.x+40,c.y);
  const outside=a.addEnemy(c.x+100,c.y);
  a.cmd.update(.2);
  assert.equal(x.slowFactor,.5);assert.equal(y.hp,100);assert.equal(a.cmd.insideMine().length,3);
  assert.equal(a.cmd.begin(),false);
  assert.ok(a.cmd.detonate());assert.deepEqual([x.hp,y.hp,z.hp,outside.hp],[66,66,66,100]);
  assert.equal(a.cmd.detonate(),false);assert.equal(a.cmd.stats.hits,3);
  assert.equal(a.cmd.canAim(),false);
  assert.equal(a.effects.effects.filter(e=>e.kind==='shards'&&e.count===3).length,1);
});

test('大群结冰后的单体伤害封顶，爆裂按每个敌人的护甲分别减伤', () => {
  const game = arena('shatter');
  const center = game.point(3, 5);
  game.cmd.begin();
  game.cmd.select(center);
  game.waves.startNextWave();
  const pack = Array.from({length: 5}, (_, i) => game.addEnemy(center.x + i, center.y));
  const armor = game.addEnemy(center.x, center.y, 100, MonsterType.ARMORED);
  game.cmd.update(dt);
  assert.ok(game.cmd.detonate());
  assert.ok(pack.every(enemy => enemy.hp === 60));
  assert.equal(armor.hp, 60 + armor.armor);
  assert.equal(game.cmd.stats.chilled, 6);
});

test('冰雷自动引爆，离场敌人不受伤；新波不会继承旧地雷或剩余次数', () => {
  const a=arena('shatter'),c=a.point(3,5);a.cmd.begin();a.cmd.select(c);a.waves.startNextWave();
  const original=a.addEnemy(c.x,c.y);a.cmd.update(.1);original.x+=200;
  assert.equal(a.cmd.detonate(),false);
  const next=a.addEnemy(c.x,c.y);for(let i=0;i<175;i++)a.cmd.update(dt);
  assert.equal(original.hp,100);assert.equal(next.hp,78);assert.equal(a.cmd.stats.bursts,1);
  a.waves.spawning=false;a.waves.active.length=0;a.cmd.syncWave();assert.equal(a.cmd.uses,1);
  a.cmd.begin();a.cmd.select(c);a.waves.startNextWave();a.cmd.syncWave();assert.equal(a.cmd.uses,0);
  a.waves.spawning=false;a.waves.active.length=0;a.cmd.syncWave();assert.equal(a.cmd.mine,null);assert.equal(a.cmd.wave,5);
});

test('冰雷挂霜可以被重炮消耗，单个敌人入同一地雷只上一次霜', () => {
  const a=arena('shatter'),c=a.point(3,5),gun=a.addGuard(0,'cannon');
  a.cmd.begin();a.cmd.select(c);a.waves.startNextWave();
  const m=a.addEnemy(c.x,c.y);const far=a.addEnemy(c.x+85,c.y);
  a.cmd.update(dt);gun._fire(m,{projectiles:a.projectiles,tactic:a.tactics});
  a.projectiles.update(2,[m,far],a.effects);
  assert.equal(a.tactics.combos,1);assert.equal(far.hp,78);assert.equal(m.isSlowed,false);
  a.cmd.update(dt);assert.equal(m.isSlowed,false);
});

test('点名暂停选敌、不花能量；三支城堡援箭在没有弩手时也会真实命中', () => {
  const a=arena('volley');assert.equal(a.cmd.begin(),false);
  a.waves.startNextWave();
  const target=a.addEnemy(145,140,100), off=a.addEnemy(-50,140,20);
  assert.ok(a.cmd.begin());assert.equal(a.cmd.enemyAt(off),null);
  assert.equal(a.cmd.select({x:10,y:400}),false);a.cmd.cancel();assert.equal(a.cmd.uses,1);
  assert.ok(a.cmd.begin());assert.ok(a.cmd.select(target));assert.equal(a.cmd.focusTarget,target);
  assert.equal(a.projectiles.getAll().length,1);
  a.cmd.update(.6);assert.equal(a.projectiles.getAll().length,3);
  a.projectiles.update(3,a.waves.active,a.effects);assert.equal(target.hp,70);
  a.cmd.update(3.4);assert.equal(a.cmd.focusTarget,null);assert.equal(a.cmd.uses,0);
  assert.equal(a.tactics.combos,0);
});

test('点名最多追击一次，逃入城堡和超时击破都不返还次数', () => {
  const a=arena('volley');a.waves.startNextWave();
  const aims=[100,180,260].map(x=>a.addEnemy(x,150,8));
  a.cmd.begin();a.cmd.select(aims[0]);a.projectiles.update(2,a.waves.active);a.cmd.syncWave();
  assert.equal(a.cmd.uses,1);assert.equal(a.cmd.chained,true);
  a.cmd.begin();a.cmd.select(aims[1]);a.projectiles.update(2,a.waves.active);a.cmd.syncWave();
  assert.equal(a.cmd.uses,0);assert.equal(a.cmd.stats.kills,2);assert.equal(a.cmd.begin(),false);
  const b=arena('volley');b.waves.startNextWave();
  const runner=b.addEnemy(125,125);b.cmd.begin();b.cmd.select(runner);
  runner.reachedBase=true;runner.alive=false;b.cmd.syncWave();assert.equal(b.cmd.stats.kills,0);assert.equal(b.cmd.uses,0);
  const c=arena('volley');c.waves.startNextWave();
  const late=c.addEnemy(145,125);c.cmd.begin();c.cmd.select(late);c.cmd.update(4.1);
  late.takeDamage(1000);c.cmd.syncWave();assert.equal(c.cmd.stats.kills,0);assert.equal(c.cmd.uses,0);
});

test('临时标记优先于守卫的手动索敌，但只让在射程内的守卫转火', () => {
  const a=arena('volley'), guard=a.addGuard(0,'magic');
  guard.setTargetMode(TargetMode.NEAREST);a.waves.startNextWave();
  const first=a.addEnemy(guard.x+18,guard.y),mark=a.addEnemy(guard.x+80,guard.y);
  a.cmd.begin();a.cmd.select(mark);
  const update=()=>guard.update(dt,{monsters:a.waves.active,projectiles:a.projectiles,focusTarget:a.cmd.focusTarget});
  update();assert.equal(guard.target,mark);assert.equal(guard.targetMode,TargetMode.NEAREST);
  mark.x+=500;update();assert.equal(guard.target,first);
  mark.x-=500;a.cmd.update(4.01);update();assert.equal(guard.target,first);
});

test('移防是一次合法的换位：保留实体、耐久、强化、索敌、造价和守卫数', () => {
  const a=arena('salvage'),guard=a.addGuard(0,'sniper'),occupied=a.addGuard(1,'sword');
  guard.takeDamage(32);guard.setTargetMode(TargetMode.NEAREST);guard.recompute({rangeMul:1.2,damageMul:1.3,fireRateMul:1});
  guard._cooldown=1.8;
  const origin=a.pad(0),dest=a.pad(3),gold=a.economy.gold,range=guard.range;
  assert.ok(a.cmd.begin());assert.equal(a.cmd.select(dest),false);
  assert.ok(a.cmd.select(origin));assert.equal(a.cmd.select(occupied),false);
  assert.equal(a.cmd.select(a.point(2,5)),false);a.cmd.cancel();
  assert.equal(a.cmd.uses,1);assert.equal(a.soldiers.getAt(origin.col,origin.row),guard);
  a.cmd.begin();a.cmd.select(origin);assert.ok(a.cmd.select(dest));
  assert.equal(a.soldiers.getAt(dest.col,dest.row),guard);assert.equal(a.soldiers.getAll().length,2);
  assert.ok(a.map.canPlace(origin.col,origin.row));assert.equal(a.map.getCell(dest.col,dest.row),CellType.OCCUPIED);
  assert.deepEqual([guard.x,guard.y,guard.hp,guard.range,guard.targetMode,guard._cooldown],
    [dest.x,dest.y,guard.maxHp-32,range,TargetMode.NEAREST,0]);
  assert.equal(a.economy.gold,gold);assert.ok(a.tactics.hasFreeSale(a.waves));
  assert.equal(a.cmd.begin(),false);assert.equal(a.cmd.stats.moves,1);
});

test('移防撤掉旧石台的首领标记，另一名守卫仍吃冲击', () => {
  const a=arena('salvage'),one=a.addGuard(0,'arrow'),two=a.addGuard(1,'arrow');
  a.waves.waveIndex=3;a.addEnemy(100,200,1000,MonsterType.BOSS);
  a.waves.update(1.6,a.economy,a.effects);
  assert.equal(a.waves.bossWarnings[0].targets.length,2);a.cmd.syncWave();
  assert.ok(a.cmd.begin());assert.ok(a.cmd.select(one));assert.ok(a.cmd.select(a.pad(4)));
  assert.deepEqual(a.waves.bossWarnings[0].targets,[two]);assert.equal(a.cmd.stats.dodges,1);
  const replacement=a.addGuard(0,'sword');a.waves.update(2,a.economy,a.effects);
  assert.equal(one.hp,one.maxHp);assert.equal(two.hp,two.maxHp-30);assert.equal(replacement.hp,replacement.maxHp);
  assert.match(a.cmd.summary,/躲开首领冲击 1 次/);
});

test('结算、重试和未选战术的场景没有可残留的主动指令', () => {
  const a=arena('shatter');a.cmd.begin();a.cmd.select(a.point(2,5));
  a.waves.waveIndex=a.waves.maxWaves;a.cmd.syncWave();
  assert.equal(a.cmd.mine,null);assert.equal(a.cmd.wave,0);assert.equal(a.cmd.begin(),false);
  const b=arena(null);assert.equal(b.cmd.summary,'');assert.equal(b.cmd.begin(),false);
  const c=arena('salvage');c.addGuard(0,'arrow');c.cmd.begin();c.cmd.select(c.pad(0));
  c.economy.damageBase(c.economy.maxLives);c.cmd.syncWave();assert.equal(c.cmd.mover,null);assert.equal(c.cmd.aim,null);
});

test('触屏选路和选敌使用原始坐标，选塔保留吸附、长按指挥不触发出售', () => {
  const canvas={width:960,height:576,addEventListener(){}, getBoundingClientRect:()=>({left:0,top:0,width:960,height:576})};
  const input=new Input(canvas,{cellSize:48,cols:20,rows:12,sites:[{col:3,row:1}]});
  input.setSnapTargets([{col:3,row:1}]);
  assert.equal(input._clientToCell(193,72,{snap:true}).col,3);
  for(const mode of ['road','enemy']){
    input.setOrderAim(mode);
    assert.deepEqual(input._clientToCell(193,72,{snap:true}),{col:4,row:1,x:193,y:72});
  }
  input.setOrderAim('guard');
  input._handleTouchStart({touches:[{clientX:193,clientY:72}],preventDefault(){}});
  assert.equal(input.hoverCell.col,3);assert.equal(input._longPressTimer,null);
  let released;
  input.onCellClick(cell=>released=cell);
  input._handleTouchEnd({changedTouches:[{clientX:174,clientY:73}],preventDefault(){}});
  assert.equal(released.x,174);assert.equal(released.y,73);
  input.setOrderAim(null);assert.equal(input.hoverCell,null);
});
