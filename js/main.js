import { SoundEngine } from './audio/soundEngine.js';
import { bindHighScores } from './ui/highscores.js';
import { table } from './config/tableLayout.js';
import { World } from './physics/world.js';
import { InputQueue } from './input/inputQueue.js';
import { bindControls } from './input/controls.js';
import { createScene } from './render/scene.js';
import { renderHud, setMuted, setView } from './ui/hud.js';
import { FIXED_DT } from './config/tableLayout.js';
let world = new World(), last = performance.now(), fps = 60;
const queue = new InputQueue();
function timestamp() {
  return world.ticks*FIXED_DT + world.accumulator + Math.min(0.05,(performance.now()-last)/1000);
}
function start() {
  const scene = createScene(document.querySelector('canvas'),world);
  const sound = new SoundEngine();
  const volume = document.getElementById('volume');
  let storage;
  try { storage=window.localStorage; } catch {}
  const checkHighScore=bindHighScores(storage);
  try {
    const stored=storage.getItem('orbital-volume');
    if (stored!==null && Number.isFinite(Number(stored))) volume.value=Number(stored);
    sound.muted=storage.getItem('orbital-muted')==='true';
  } catch {}
  function applyLevel() {
    sound.setLevel(Number(volume.value)/100,sound.muted);
    setMuted(sound.muted);
  }
  applyLevel();
  volume.addEventListener('pointerup',()=>volume.blur());
  volume.addEventListener('input',()=>{
    applyLevel();
    try { storage.setItem('orbital-volume',volume.value); } catch {}
  });
  const unlock = () => { if (sound.context?.state !== 'running') sound.unlock(); };
  window.addEventListener('keydown',unlock);
  window.addEventListener('pointerdown',unlock);
  function resetClock() { clearInput(); last=performance.now(); world.plunger.charge=0; }
  function restart() { world=new World(); resetClock(); }
  function camera() { setView(scene.nextView()); }
  function toggleMute() {
    sound.muted=!sound.muted; applyLevel();
    try { localStorage.setItem('orbital-muted',String(sound.muted)); } catch {}
  }
  const pauseScreen=document.getElementById('pause-screen');
  const help=document.getElementById('help');
  function openOverlay(dialog) {
    clearInput();
    dialog.showModal();
  }
  for (const dialog of [pauseScreen,help]) dialog.addEventListener('close',()=>{
    clearInput();
    last=performance.now();
    if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur();
  });
  pauseScreen.addEventListener('keydown',event=>{
    if (event.code==='KeyP' && !event.repeat) { event.preventDefault(); pauseScreen.close(); }
  });
  document.getElementById('show-help').addEventListener('click',()=>openOverlay(help));
  const pause=()=>openOverlay(pauseScreen);
  const clearInput = bindControls(queue,timestamp,{KeyP:pause,KeyR:restart,KeyC:camera,KeyM:toggleMute});
  for(const [id,action] of [['pause',pause],['restart',restart],['camera',camera],['mute',toggleMute]]) {
    document.getElementById(id).addEventListener('click',e=>{
      action();
      if (e.detail) e.currentTarget.blur();
    });
  }
  document.querySelectorAll('summary').forEach(summary=>summary.addEventListener('click', e => {
    if (e.detail) e.currentTarget.blur();
  }));
  window.addEventListener('blur',resetClock);
  document.addEventListener('visibilitychange',resetClock);
  function frame(now) {
    const dt=Math.max(0,(now-last)/1000); last=now;
    if(!document.hidden) {
      const paused=pauseScreen.open || help.open;
      if (!paused) world.advanceFrame(dt,queue);
      if(dt>0) fps+=0.06*(Math.min(240,1/dt)-fps);
      const promoted=world.events.some(event=>event.type==='promotion');
      for (const event of world.events) {
        if (event.phase==='exit' || (promoted && event.type==='mission_complete')) continue;
        let pitch=1;
        if (event.type==='bumper') pitch=1+0.18*world.game.level(event.entityId);
        if (event.type==='rollover') {
          const index=table.lanes.findIndex(lane=>lane.id===event.entityId);
          pitch=[1,2**(4/12),2**(7/12)][index];
        }
        sound.play(event.type,pitch);
      }
      scene.render(world,paused ? 0 : Math.min(dt,0.05));
      renderHud(world,fps);
      checkHighScore(world.game);
      world.events.length=0;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
try { start(); } catch(error) {
  document.querySelector('#status').textContent='球台启动失败，请检查浏览器 WebGL 支持。';
  throw error;
}
