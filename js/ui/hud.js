import { ranks } from '../game/ranks.js';
const ids = ['fps','score','ball','status','percent','charge','multiple','fuel','fuel-bar',
  'lock','mission','progress','objective','career','shield','message','hint','rank','mute','view'];
const ui = Object.fromEntries(ids.map(id => [id,document.getElementById(id)]));
const balls = [...document.querySelectorAll('#ball-icons i')];
const messages = {
  lock_ball:['锁球成功',6], multiball_start:['MULTIBALL',9], multiball_end:['多球结束',6],
  stuck_rescue:['虫洞回收',4], mission_complete:['任务完成',7], promotion:['晋升',8],
  plunger_launch: ['LIFTOFF', 1], rollover: ['通道点亮', 1], fuel: ['燃料补满', 2],
  bumper: ['弹柱命中', 1], target: ['击倒靶标', 2], slingshot: ['回弹器触发', 1],
  ramp_enter: ['进入超空间斜坡', 3], ramp_rollback: ['斜坡回滚', 3], ramp_exit: ['成功过坡', 4],
  wormhole_enter: ['虫洞捕获', 3], wormhole_eject: ['虫洞跃迁', 3], kickback: ['护盾回救', 4],
  tilt_warning: ['WARNING', 5], tilt: ['TILT', 6], drain: ['排水', 6], ball_save: ['BALL SAVED', 6]
};
let lastWorld, until = 0, priority = 0, message = '', missionAward = '';
function text(element,value) {
  if (element.textContent !== value) element.textContent = value;
}
export function setView(name) { text(ui.view,name); }
export function setMuted(muted) {
  ui.mute.setAttribute('aria-pressed', String(muted));
  ui.mute.firstChild.textContent = muted ? '已静音 ' : '静音 ';
}
export function renderHud(w,fps) {
  const game = w.game, p = w.plunger;
  if (w !== lastWorld) { lastWorld = w; until = priority = 0; missionAward=''; }
  for (const e of w.events) {
    if (e.phase === 'exit' || !messages[e.type]) continue;
    const [title,weight] = messages[e.type];
    if (e.type==='mission_complete') missionAward=e.meta.name+' +'+e.meta.points.toLocaleString('en-US');
    const label = e.type==='promotion' ? '任务完成 · 晋升'+e.meta.name :
      e.type==='mission_complete' ? e.meta.name+'完成' : title;
    if (w.time < until && weight < priority) continue;
    priority = weight; until = w.time + (weight >= 3 ? 1.4 : 0.65); message = e.meta.points ? label + ' +' + e.meta.points.toLocaleString('en-US') : label;
  }
  text(ui.message, game.over ? 'GAME OVER' : w.nudge.tilted ? 'TILT' :
    w.time < until ? message : p.ready ? 'READY' : 'IN ORBIT');
  let status = p.ready ? (p.charge ? '蓄力中' : '等待发射') : '飞行中';
  if (game.over) status = '本局结束 · 按 R 再来一局';
  else if (w.nudge.tilted) status = '机台断电 · 等待排水';
  else if (w.nudge.warningUntil>w.time) status = '摇台过猛';
  else if (game.multiball) status = '多球狂欢 · 场上 '+w.balls.length+' 球';
  else if (w.ball.capturedBy) status = '虫洞蓄能';
  else if (w.ball.layer) status = '超空间斜坡';
  else if (w.saveUntil>w.time) status = '救球保护 · '+Math.ceil(w.saveUntil-w.time)+' 秒';
  else if (p.ready && w.saveUsed) status = '已救球 · 可重新发射';
  if ((p.ready || game.over) && game.lastBonus && !w.saveUsed) {
    const bonus=game.lastBonus;
    status += bonus.tilted ? ' · TILT 取消结算奖励' : ' · 球奖 '+bonus.base+' × '+bonus.multiplier+' = '+bonus.points;
  }
  if (priority===8 && w.time<until && !game.over && !w.nudge.tilted) status=missionAward;
  text(ui.status,status);
  text(ui.fps,Math.round(fps)+' FPS');
  text(ui.score,String(game.score).padStart(6,'0'));
  text(ui.ball,game.ballNumber+' / 3');
  balls.forEach((icon,i)=>icon.classList.toggle('spent',game.over || i < game.ballNumber-1));
  text(ui.multiple,'×'+game.multiplier);
  text(ui.fuel,Math.ceil(game.fuel)+' / 6');
  ui['fuel-bar'].value = Math.ceil(game.fuel);
  text(ui.shield,w.nudge.tilted?'已断电':w.shieldActive?'已就绪':'待充能');
  text(ui.lock,game.multiball ? '狂欢 ×2' : game.lockedBalls+'/3 · '+(game.lockLit && !w.nudge.tilted ? '粉色锁球槽已点亮' : '过坡或完成任务点亮'));
  text(ui.rank,game.rankName);
  text(ui.mission,game.mission.current.name);
  text(ui.progress,game.mission.progress+' / '+game.mission.current.goal);
  text(ui.objective,game.mission.current.hint);
  const nextRank=ranks.find(rank=>rank.required>game.mission.completed);
  text(ui.career,nextRank ? '再完成 '+(nextRank.required-game.mission.completed)+' 项晋升'+nextRank.name :
    '累计完成 '+game.mission.completed+' 项');
  text(ui.percent,Math.round(p.charge*100)+'%');
  ui.charge.value = p.charge;
  ui.hint.hidden = !p.ready || game.over;
}
