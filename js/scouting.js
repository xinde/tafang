import { CONFIG } from './config.js';

export const ENEMY_INTEL = {
  normal: {name:'青泥怪', advice:'基础护甲为零。弩手守长道，近卫在转角补刀，可以把重炮留给后面的敌群。'},
  fast: {name:'快狼', advice:'血薄但跑得最快。霜晶选「优先快敌」，让弩手在它减速时连续命中。'},
  swarm: {name:'夜蝠', advice:'弱小成群。挤在一起时用重炮，队形拉开时用雷塔逐只跳击。'},
  tank: {name:'石像', advice:'血厚、移动慢，基础护甲低。弩手连续命中第三箭，或用霜晶延长集火时间。'},
  armored: {name:'铁卫', advice:'每次受击先扣护甲，轻弩连发容易吃亏。穿甲弩选「优先重甲」锁住它。'},
  archer: {name:'骷髅弓手', advice:'边走边射，射得比巫师快。用近卫引开普攻，或用秘术师封印压低箭伤。'},
  mage: {name:'巫师', advice:'射程远，击破守卫会回血。用秘术师减伤和压制吸血，后排集中输出。'},
  boss: {name:'领主', advice:'高血高甲，能远射、吸血并蓄力冲击两座守卫。用穿甲弩集火，蓄力时冰冻打断，冲击后可抢修。'},
};

const byId = id => document.getElementById(id);
export function initScouting(waves, level) {
  const dialog = byId('scout-dialog'), roster = byId('scout-roster');
  byId('btn-scout').addEventListener('click', () => {
    const index = Math.min(waves.maxWaves, waves.waveIndex + (waves.isWaveInProgress() ? 0 : 1));
    byId('scout-heading').textContent = '第 ' + index + ' 波 · ' + level.orders[index - 1].name;
    roster.replaceChildren();
    for (const unit of waves.scoutWave(index)) {
      const intel = ENEMY_INTEL[unit.key];
      const item = document.createElement('div');
      item.className = 'scout-unit';
      const stats = ['生命 ' + unit.hp, '护甲 ' + unit.armor, (unit.speed / CONFIG.CELL_SIZE).toFixed(1) + ' 格/秒'];
      if (unit.ranged) stats.push('射程 ' + Number((unit.ranged.range / CONFIG.CELL_SIZE).toFixed(2)) +
        ' 格，单发 ' + unit.ranged.damage + ' 伤');
      item.innerHTML = '<img width="35" height="35" alt="" src="assets/img/monster_' + unit.key + '.svg">' +
        '<div><b>' + intel.name + ' ×' + unit.count + '</b><small>' + stats.join(' · ') + '</small><p>' + intel.advice + '</p></div>';
      roster.append(item);
    }
    dialog.showModal();
  });
  return dialog;
}
