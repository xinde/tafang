export const TACTICS = {
  shatter: {
    name: '碎冰炮弹', portrait: 'frost', radiusScale: 1.75,
    detail: '重炮消耗目标的霜晶减速，溅射半径扩大 75%，波及的敌人也承受全伤。',
  },
  volley: {
    name: '连射弩', portrait: 'arrow', damageScale: 2,
    detail: '每名弩手连续命中同一目标时，第三箭造成双倍基础伤害。',
  },
  salvage: {
    name: '机动工坊', icon: 'hammer', refundRate: .8,
    detail: '主动出售返还 80%。每次波间整备的首次出售全额返还，方便调整阵形。',
  },
};

export class BattleTactics {
  constructor() { this.choice = null; this.lastFreeSale = 0; }

  needsChoice(waves) {
    return !this.choice && waves.waveIndex === 2 && waves.maxWaves > 2 && !waves.isWaveInProgress();
  }

  choose(key, waves) {
    if (!Object.hasOwn(TACTICS, key) || !this.needsChoice(waves)) return false;
    this.choice = key;
    return true;
  }

  get refundRate() { return this.choice === 'salvage' ? TACTICS.salvage.refundRate : .5; }
  hasFreeSale(waves) {
    return this.choice === 'salvage' && waves?.waveIndex > 0 && waves.waveIndex < waves.maxWaves &&
      !waves.isWaveInProgress() && this.lastFreeSale !== waves.waveIndex;
  }

  saleRefund(cost, waves) {
    if (this.hasFreeSale(waves)) {
      this.lastFreeSale = waves.waveIndex;
      return cost;
    }
    return Math.floor(cost * this.refundRate);
  }
}
