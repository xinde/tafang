// 从要评估的游戏仓库根目录运行。可用同一份脚本对照两个版本。
// 默认打印分难度的通关数；--json 输出每局的资源、伤亡和技能使用记录。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const gameModule = name => import(pathToFileURL(resolve('js/game', name + '.js')));
const [{ GameMap }, { Economy }, { Soldier, SoldierManager }, { WaveManager, campaignWaves },
  { ProjectileManager }, { WEAPONS }, { UpgradeManager }, { WeatherManager }, { UltimateManager, ULTIMATE_DEFS },
  { QuizBank, QuizGate }, { BattleTactics }, { StageChallenge }] = await Promise.all(
  ['map','economy','soldier','wave','projectile','weapon','upgrade','weather','ultimate','quiz','tactics','stage-challenge'].map(gameModule)
);
const { CONFIG } = await import(pathToFileURL(resolve('js/config.js')));
// 省略 --orders 可重跑旧版的被动战术对照，脚本也可在没有主动指令的旧检出中运行。
const OrderSystem = process.argv.includes('--orders') ? (await gameModule('tactical-orders')).TacticalOrders : null;
const config = name => JSON.parse(readFileSync(resolve('config', name + '.json'), 'utf8'));
const stages = config('maps').maps, formations = config('waves'), climate = config('weather'), questions = config('quiz');
const seedOption = process.argv.find(arg => arg.startsWith('--seeds='));
const seeds = seedOption ? seedOption.slice(8).split(',').map(Number) : [7, 29, 52];
assert.ok(seeds.length && seeds.every(Number.isSafeInteger), '使用 --seeds=7,29,52 指定整数种子');

const plans = [
  { id:'idle', name:'空场', units:[] },
  { id:'basic', name:'基础布防', units:['arrow','sword','cannon'], tactic:'volley', basic:true },
  { id:'volley', name:'连射前线', units:['arrow','sword','arrow','sniper','frost','cannon'], tactic:'volley' },
  { id:'shatter', name:'霜炮协同', units:['cannon','frost','cannon','sniper','arrow','sword'], tactic:'shatter' },
  { id:'arcane', name:'符印雷阵', units:['sword','magic','storm','sniper','cannon','frost'], tactic:'salvage' },
  { id:'raiders', name:'机动游击', units:['arrow','storm','sword','sniper','magic','cannon'], tactic:'salvage' },
  { id:'garrison', name:'纵深阻击', units:['cannon','sniper','frost','magic','cannon','sniper','storm','frost'], tactic:'shatter', reserve:true },
  { id:'siegebreak', name:'双弩破阵', units:['sniper','sniper','cannon','frost','magic','arrow','sniper'], tactic:'shatter', investFirst:true },
  { id:'cannons', name:'纯重炮', units:['cannon'], tactic:'shatter' },
  { id:'arrows', name:'纯弩手', units:['arrow'], tactic:'volley' },
];

function generator(seed) {
  let state = seed >>> 0;
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
}

function play(stage, plan, seed) {
  const map = new GameMap(stage), economy = new Economy(stage);
  const soldiers = new SoldierManager(), projectiles = new ProjectileManager(), tactics = new BattleTactics();
  const waves = new WaveManager(map, campaignWaves(formations, stage), {soldiers, tactics});
  const commands = OrderSystem ? new OrderSystem({tactics,waves,map,soldiers,projectiles,economy}) : null;
  const upgrades = new UpgradeManager(), goal = new StageChallenge(stage);
  const quiz = new QuizGate({bank:new QuizBank(questions), upgrades, economy});
  const ultimate = new UltimateManager({economy, soldiers, basePosition:map.getPathPosition(map.getPathLength())}, stage.difficulty);
  const weather = new WeatherManager({...climate, weathers:climate.weathers.filter(w => stage.weather.includes(w.key))});
  const weatherRng = generator(seed), quizRng = generator(seed + 1), skillRng = generator(seed + 2);
  const dt = CONFIG.FIXED_DT;
  const limit = stage.challenge.type === 'guards' && !plan.basic ? stage.challenge.target : stage.sites.length;
  const casts = {meteor:0,freeze:0,gold_rush:0,repair:0};
  const builtByType = {}, kills = {}, leaksByWave = {}, upgradeOrder = ['range','damage','fireRate','damage','range','fireRate'];
  let built = 0, lost = 0, spentUpgrades = 0, relocated = 0, firstMagicWave = null;
  let earnedFromRush = 0, ticks = 0, swappedAt = -1;
  function multipliers() {
    const w = weather.modifiers, u = upgrades.multipliers;
    return {damageMul:u.damageMul*w.damageMul, rangeMul:u.rangeMul*w.rangeMul, fireRateMul:u.fireRateMul*w.fireRateMul};
  }
  function recompute() {
    const buffs = multipliers();
    for (const unit of soldiers.getAll()) unit.recompute(buffs);
  }
  weather.setOnWeatherChange(recompute);
  upgrades.onChange(recompute);
  waves.setOnKill(m => {
    kills[m.key] = (kills[m.key] || 0) + 1;
    ultimate.onKill(m.key === 'boss');
    if (ultimate.isGoldRushActive) { economy.earn(m.reward); earnedFromRush += m.reward; }
  });

  // 布塔只使用玩家可预览的覆盖路段，优先路程前半段。点位分数透明且与随机数无关。
  const route = [];
  for (let pos = 0; pos < map.getPathLength(); pos += CONFIG.CELL_SIZE / 2) route.push(map.getPathPosition(pos));
  const positions = {};
  for (const type of new Set(plan.units)) {
    const weapon = WEAPONS[type];
    positions[type] = stage.sites.map(([col,row]) => {
      const x = (col + .5) * map.cellSize, y = (row + .5) * map.cellSize;
      let score = 0;
      for (const [i, point] of route.entries()) {
        if (Math.hypot(point.x-x, point.y-y) <= weapon.range) {
          const fraction = i / route.length;
          score += plan.reserve ? .72 + fraction : 1.3 - .55 * fraction;
        }
      }
      return {col,row,score};
    }).sort((a,b) => b.score-a.score);
  }

  function invest(sequence, reserveGold) {
    if (plan.basic || soldiers.getAll().length < 4) return;
    const key = sequence[spentUpgrades % sequence.length];
    if (upgrades.canBuy(key) && economy.gold >= upgrades.getCost(key) + reserveGold) {
      Math.random = quizRng;
      assert.ok(quiz.open(key,'standard'));
      quiz.submit(quiz.question.answer);
      assert.ok(quiz.lastResult.applied);
      quiz.tick(1);
      spentUpgrades++;
    }
  }
  function build() {
    if (!plan.units.length) return;
    if (plan.investFirst && waves.waveIndex >= 2) invest(['damage','fireRate','range'],15);
    while (soldiers.getAll().length < limit) {
      const type = plan.units[built % plan.units.length], weapon = WEAPONS[type];
      const unlock = type === 'magic' && !upgrades.magicUnlocked;
      const price = weapon.cost + (unlock ? upgrades.getMagicUnlockCost() : 0);
      if (!economy.canAfford(price)) break;
      const site = positions[type].find(s => map.canPlace(s.col,s.row));
      if (!site) break;
      if (unlock) assert.ok(upgrades.unlockMagic(economy));
      assert.ok(economy.spend(weapon.cost) && map.occupy(site.col,site.row));
      const unit = soldiers.add(new Soldier(site.col,site.row,type));
      unit.recompute(multipliers());
      if (type === 'magic' && firstMagicWave === null) firstMagicWave = waves.waveIndex;
      built++; builtByType[type] = (builtByType[type] || 0) + 1;
      goal.recordDeployment(soldiers.getAll().length);
    }
    invest(upgradeOrder,limit === 4 ? 15 : 35);
  }

  function cast(key) {
    if (!ultimate.activate(key,waves)) return;
    casts[key]++;
    if (key === 'freeze') waves.interruptBossStrikes();
  }
  function chooseSkill() {
    if (plan.basic || !ultimate.isReady || !waves.isWaveInProgress()) return;
    const monsters = waves.getActive(), defenders = soldiers.getAll();
    const advancing = plan.reserve && monsters.some(m => m.dist > map.getPathLength() * .65);
    if (waves.bossWarnings.length) cast('freeze');
    else if (economy.baseLives <= 5 || defenders.filter(s => s.hp < s.maxHp * .4).length >= 2) cast('repair');
    else if (plan.reserve && advancing) cast(monsters.length >= 3 ? 'meteor' : 'freeze');
    else if (plan.reserve) return;
    else if (plan.tactic === 'salvage' && waves.remainingEnemies >= 9 && economy.gold < 70 && waves.waveIndex < waves.maxWaves) cast('gold_rush');
    else if (monsters.length >= 4 || monsters.some(m => m.key === 'boss')) cast('meteor');
  }
  function issueOrder() {
    if (!commands || plan.basic || !plan.units.length) return;
    commands.syncWave();
    if (commands.mine) {
      if (commands.mine.fuse !== null && commands.insideMine().length >= 3) commands.detonate();
      return;
    }
    if (!commands.canAim()) return;
    if (tactics.choice === 'shatter') {
      commands.begin();
      const road = commands.aimPoints();
      // 纵深阵守回程，双弩把最后一枚拦截留给突围者，前线炮组在火力入口破冰。
      let ambush;
      if (plan.investFirst) ambush = road.at(-1);
      else if (plan.reserve) ambush = road[Math.floor(road.length * .7)];
      else ambush = road.find(p => soldiers.getAll().some(s => Math.hypot(s.x-p.x,s.y-p.y) <= s.range));
      commands.select(ambush || road[Math.floor(road.length / 3)]);
    } else if (tactics.choice === 'volley') {
      const targets = commands.visibleEnemies().sort((a,b) => Number(!!b.ranged)-Number(!!a.ranged) || b.dist-a.dist);
      if (targets.length && commands.begin()) commands.select(targets[0]);
    } else if (waves.isWaveInProgress()) {
      const enemies = waves.getActive().filter(m => m.alive);
      const threatened = waves.bossWarnings[0]?.targets[0];
      const unit = threatened || soldiers.getAll().find(s => s.alive && enemies.length && !s.acquireTarget(enemies));
      if (!unit) return;
      const empty = positions[unit.weapon.type].filter(s => map.canPlace(s.col,s.row));
      const dest = empty.find(p => enemies.some(m =>
        Math.hypot(m.x-(p.col+.5)*map.cellSize,m.y-(p.row+.5)*map.cellSize) <= unit.range)) || (threatened && empty[0]);
      if (dest && commands.begin() && commands.select(unit)) commands.select(dest);
    }
  }

  function prepare() {
    if (tactics.needsChoice(waves)) assert.ok(tactics.choose(plan.tactic || 'volley',waves));
    if (tactics.choice === 'salvage' && swappedAt !== waves.waveIndex && waves.waveIndex >= 2) {
      const unit = soldiers.getAll().find(s => s.hp < s.maxHp * .55);
      if (unit) {
        soldiers.removeAt(unit.col, unit.row); map.release(unit.col, unit.row);
        economy.refund(tactics.saleRefund(unit.cost,waves)); relocated++;
      }
      swappedAt = waves.waveIndex;
    }
    build();
    issueOrder();
    if (waves.waveIndex > 0 && plan.tactic === 'salvage' && ultimate.isReady &&
        ULTIMATE_DEFS.gold_rush.prepare && economy.gold < 70 && waves.waveIndex < waves.maxWaves - 1) cast('gold_rush');
    if (plan.basic && waves.waveIndex > 0) return; // 整备时间走满后由引擎自动开波。
    const bonus = waves.earlyBonus;
    if (waves.startNextWave(economy) && bonus > 0) goal.recordEarlyWave();
  }

  // 天气、答题、技能分别使用可复现的序列，阵容和技能改变不会消耗天气随机数。
  const originalRandom = Math.random;
  try {
    prepare();
    while (!economy.isGameOver() && !waves.isVictory && ticks < 60 * 900) {
      if (!plan.basic && ticks % 60 === 0) build();
      Math.random = weatherRng;
      weather.tick(dt);
      Math.random = skillRng;
      if (ticks % 15 === 0) issueOrder();
      chooseSkill();
      const monsters = waves.getActive(), live = waves.isWaveInProgress();
      commands?.update(dt);
      soldiers.update(dt,{monsters,projectiles,tactic:commands ? tactics : tactics.choice,focusTarget:commands?.focusTarget});
      projectiles.update(dt,monsters);
      const before = soldiers.getAll().length, previousLeaks = waves.leaks;
      waves.update(dt,economy,undefined,projectiles,weather.modifiers.monsterSpeedMul,ultimate.isFreezeActive);
      lost += before - soldiers.getAll().length;
      if (waves.leaks > previousLeaks) leaksByWave[waves.waveIndex] = (leaksByWave[waves.waveIndex] || 0) + waves.leaks - previousLeaks;
      goal.recordLeaks(waves.leaks);
      if (live && !waves.isWaveInProgress()) ultimate.endGoldRush();
      ultimate.update(dt,{monsters:waves.getActive(),economy,canvasW:map.cols*map.cellSize,canvasH:map.rows*map.cellSize});
      commands?.syncWave();
      if (!waves.isWaveInProgress() && !waves.isVictory && !economy.isGameOver()) prepare();
      ticks++;
    }
  } finally { Math.random = originalRandom; }
  assert.ok(economy.isGameOver() || waves.isVictory, '模拟未结算 '+stage.id);
  const won = !economy.isGameOver() && waves.isVictory;
  return {stage:stage.id,tier:stage.difficulty,plan:plan.id,seed,won,medal:goal.finish(won),wave:waves.waveIndex,
    lives:economy.baseLives,leaks:waves.leaks,leaksByWave,built,lost,builtByType,firstMagicWave,upgrades:spentUpgrades,
    casts,earnedFromRush,relocated,kills,seconds:Math.round(ticks*dt),
    ...(commands ? {orders:commands.stats,combos:tactics.combos} : {})};
}

const results = [];
for (const stage of stages) for (const plan of plans) for (const seed of seeds) results.push(play(stage,plan,seed));
if (process.argv.includes('--verify')) {
  const mixed = new Set(['volley','shatter','arcane','raiders','garrison','siegebreak']);
  assert.ok(results.filter(r=>r.plan==='idle').every(r=>!r.won), '空场应当失守');
  assert.ok(results.filter(r=>r.plan==='basic' && r.tier==='初阵').every(r=>r.won), '初阵应允许基础布防通关');
  for (const stage of stages) {
    const runs = results.filter(r=>r.stage===stage.id && mixed.has(r.plan));
    assert.ok(new Set(runs.filter(r=>r.won).map(r=>r.plan)).size >= 2, stage.title + ' 缺少不同的过关路线');
    for (const seed of seeds) assert.ok(runs.some(r=>r.seed===seed && r.medal), stage.title + ' 勋章未获验证，种子 ' + seed);
  }
}
if (process.argv.includes('--json')) console.log(JSON.stringify(results));
else {
  const tiers = [...new Set(stages.map(s=>s.difficulty))];
  console.table(plans.map(plan => {
    const row = {阵容:plan.name};
    for (const tier of tiers) {
      const runs = results.filter(r=>r.plan===plan.id && r.tier===tier);
      row[tier] = runs.filter(r=>r.won).length + '/' + runs.length;
    }
    return row;
  }));
}
