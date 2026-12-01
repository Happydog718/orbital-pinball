const bindings = { KeyZ:'leftFlipper', KeyA:'leftFlipper', ArrowLeft:'leftFlipper',
  Slash:'rightFlipper', KeyD:'rightFlipper', ArrowRight:'rightFlipper',
  KeyX:'nudgeLeft', Period:'nudgeRight', ArrowUp:'nudgeUp', KeyW:'nudgeUp',
  Space:'plunger', ArrowDown:'plunger', Enter:'plunger' };
export function bindControls(queue, timestamp, actions) {
  const down=new Set();
  function key(event) {
    if (!down.has(event.code) && event.target.closest?.('dialog,input,textarea,select')) return;
    if(actions[event.code]) {
      if(event.type==='keydown' && !event.repeat) actions[event.code]();
      return;
    }
    if(!down.has(event.code) && ['Space','Enter'].includes(event.code) &&
       event.target.closest?.('button,summary')) return;
    const action=bindings[event.code];
    if(!action) return;
    event.preventDefault();
    if(event.repeat) return;
    const held=()=>Array.from(down).some(code=>bindings[code]===action);
    const was=held();
    if(event.type==='keydown') down.add(event.code); else down.delete(event.code);
    if(was!==held()) queue.push({action,pressed:held(),time:timestamp()});
  }
  window.addEventListener('keydown',key); window.addEventListener('keyup',key);
  return ()=>{down.clear();queue.clear();};
}
