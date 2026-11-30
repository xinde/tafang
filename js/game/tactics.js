export const TACTICS = {
  shatter: {
    name: '碎冰炮弹', portrait: 'frost', radiusScale: 1.75,
    command: '布置冰雷',
    action: '在路口埋雷。敌人入圈会挂霜，等它们挤在一起时引爆。',
    detail: '重炮命中挂霜目标会破冰，溅射半径扩大 75%，波及者也承受全伤。',
  },
  volley: {
    name: '连射弩', portrait: 'arrow', damageScale: 2,
    command: '点名集火',
    action: '点一名敌人，城堡放出三支援箭，射程内的守卫集火。及时击破可再点一名。',
    detail: '每名弩手连续命中同一目标时，第三箭造成双倍基础伤害。',
  },
  salvage: {
    name: '机动工坊', icon: 'hammer', refundRate: .8,
    command: '紧急移防',
    action: '把一名守卫移到空石台，保留耐久，落地即可开火。移防能躲开旧石台上的首领冲击。',
    detail: '主动出售返还 80%。每次波间整备的首次出售全额返还，方便调整阵形。',
  },
};

export class BattleTactics {
  constructor() { this.choice = null; this.lastFreeSale = 0; this.combos = 0; this.extraRefund = 0; }

  needsChoice(waves) {
    return !this.choice && waves.waveIndex === 2 && waves.maxWaves > 2 && !waves.isWaveInProgress();
  }

  choose(key, waves) {
    if (!Object.hasOwn(TACTICS, key) || !this.needsChoice(waves)) return false;
    this.choice = key;
    return true;
  }

  get refundRate() { return this.choice === 'salvage' ? TACTICS.salvage.refundRate : .5; }
  recordCombo(key) { if (this.choice === key) this.combos++; }

  get passiveResult() {
    if (this.choice === 'salvage') return this.extraRefund ? '出售多返 ' + this.extraRefund + ' 金' : '';
    if (!this.combos) return '';
    return (this.choice === 'shatter' ? '破冰联动 ' : '三连命中 ') + this.combos + ' 次';
  }
  hasFreeSale(waves) {
    return this.choice === 'salvage' && waves?.waveIndex > 0 && waves.waveIndex < waves.maxWaves &&
      !waves.isWaveInProgress() && this.lastFreeSale !== waves.waveIndex;
  }

  saleRefund(cost, waves) {
    let refund = Math.floor(cost * this.refundRate);
    if (this.hasFreeSale(waves)) {
      this.lastFreeSale = waves.waveIndex;
      refund = cost;
    }
    if (waves && this.choice === 'salvage') this.extraRefund += refund - Math.floor(cost*.5);
    return refund;
  }
}
