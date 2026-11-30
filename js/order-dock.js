import { TACTICS } from './game/tactics.js?v=orders';

const byId = id => document.getElementById(id);
const prompts = {
  road: '选一处道路或桥面布雷', enemy: '点要集火的敌人', guard: '点要移防的守卫', pad: '点目的地空石台',
};
const ready = {
  shatter: '路口先布雷，敌群进圈后可手动引爆。',
  volley: '点一名敌人，城堡援射，射程内的守卫集中攻击。',
  salvage: '选守卫和空石台，直接移防，落地可开火。',
};

/** 选点时冻结模拟，鼠标、触摸及键盘共用相同的合法目标与提交入口。 */
export function initOrderDock(commands, input, {blocked, onAim}) {
  const dock = byId('tactic-dock'), button = byId('tactic-command'), cancelButton = byId('cancel-command');
  const detail = byId('command-detail'), note = byId('chosen-tactic'), canvas = byId('game-canvas'), announce = byId('command-announce');
  let keyboardIndex = -1;
  let lastAnnouncement = '';

  function refresh() {
    const choice = commands.tactics.choice;
    const hidden = !choice || !commands.wave;
    if (dock.hidden !== hidden) dock.hidden = hidden;
    if (hidden) { input.setOrderAim(null); return; }
    input.setOrderAim(commands.aim);
    canvas.classList.toggle('is-aiming', !!commands.aim);
    let label = TACTICS[choice].command, text = ready[choice];
    let usable = commands.canAim();
    if (commands.aim) {
      text = (commands.feedback || prompts[commands.aim]) + ' · 选点已暂停';
      label = '选点中';
    } else if (commands.mine) {
      if (commands.mine.fuse === null) { label = '调整雷位'; text = '冰雷就绪 · 首名敌人进圈后启动'; }
      else {
        const count = commands.insideMine().length;
        label = '引爆冰雷'; usable = count > 0;
        text = '圈内 ' + count + ' 名 · ' + (Math.ceil(commands.mine.fuse*10)/10).toFixed(1) + ' 秒后自动引爆';
      }
    } else if (commands.hunt) {
      text = '守卫集火中 · 剩余 ' + Math.ceil(commands.hunt.remaining) + ' 秒';
      label = '集火中';
    } else if (!commands.wave || !commands.uses) {
      label = '本波已用'; text = '下一波补充指令';
    } else if (choice === 'volley') {
      if (commands.chained) label = '再次点名';
      if (!usable) text = '敌人进场后可点名';
    } else if (choice === 'salvage' && !usable) text = '需要一名存活守卫和一座空石台';
    if (commands.lastResult && !commands.aim && !commands.mine && !commands.hunt) {
      if (!commands.uses) text = commands.lastResult;
      else if (usable) text = commands.lastResult + (choice === 'volley' && commands.chained ? ' · 可再追击一次' : ' · 本波指令就绪');
    }
    const line = ['第 ' + commands.wave + ' 波', TACTICS[choice].name, commands.tactics.passiveResult].filter(Boolean).join(' · ');
    if (note.textContent !== line) note.textContent = line;
    if (detail.textContent !== text) detail.textContent = text;
    if (button.textContent !== label) button.textContent = label;
    const disabled = blocked() || !usable || !!commands.aim;
    if (button.disabled !== disabled) button.disabled = disabled;
    if (button.hidden !== !!commands.aim) button.hidden = !!commands.aim;
    if (cancelButton.hidden !== !commands.aim) cancelButton.hidden = !commands.aim;
    if (dock.dataset.tactic !== choice) dock.dataset.tactic = choice;
    const announcement = commands.aim ? text : commands.lastResult;
    if (announcement !== lastAnnouncement) { announce.textContent = announcement; lastAnnouncement = announcement; }
  }

  function cancel() {
    if (!commands.aim) return;
    commands.cancel(); keyboardIndex = -1; refresh();
  }

  function activate() {
    if (blocked()) return;
    if (commands.aim) { cancel(); return; }
    if (commands.mine && commands.mine.fuse !== null) commands.detonate();
    else if (commands.begin()) {
      onAim(); keyboardIndex = -1;
      canvas.focus({preventScroll:true});
      const bounds = canvas.getBoundingClientRect();
      if (bounds.top < 0 || bounds.bottom > innerHeight - 36) canvas.scrollIntoView({block:'center'});
    }
    refresh();
  }

  function select(cell) {
    if (blocked() || !commands.aim) return;
    commands.select(cell); keyboardIndex = -1; refresh();
  }

  function key(event) {
    if (blocked() || !commands.tactics.choice) return false;
    const k = event.key.toLowerCase();
    if (k === 't') { activate(); return true; }
    if (!commands.aim) return false;
    if (k === 'escape') { cancel(); return true; }
    const points = commands.aimPoints();
    if (points.length && ['arrowleft','arrowright','arrowup','arrowdown'].includes(k)) {
      const step = k === 'arrowleft' || k === 'arrowup' ? -1 : 1;
      keyboardIndex = keyboardIndex < 0 ? (step > 0 ? 0 : points.length-1) : (keyboardIndex+step+points.length)%points.length;
      input.hoverCell = points[keyboardIndex];
    } else if (k === 'enter' && points.length && event.target===canvas) select(input.hoverCell || points[0]);
    else if (k === 'tab' || event.target !== canvas) return false;
    return true;
  }
  button.addEventListener('click',activate);
  cancelButton.addEventListener('click',cancel);
  return {refresh, cancel, select, key};
}
