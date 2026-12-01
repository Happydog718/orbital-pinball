import { qualifies, readScores, saveScore } from '../game/scoring.js';

export function bindHighScores(storage) {
  const list = document.getElementById('highscores');
  const dialog = document.getElementById('entry-dialog');
  const pilot = document.getElementById('pilot');
  let finishedGame;
  function refresh() {
    const rows = readScores(storage);
    list.replaceChildren();
    for (const {name,score,rank} of rows) {
      const li = document.createElement('li');
      li.textContent = name+' · '+score.toLocaleString('en-US')+' · '+rank;
      list.append(li);
    }
    if (!rows.length) list.textContent='尚无记录';
    return rows;
  }
  document.getElementById('records').addEventListener('toggle',refresh);
  window.addEventListener('storage',refresh);
  document.getElementById('skip').addEventListener('click',()=>dialog.close());
  document.getElementById('entry-form').addEventListener('submit',event=>{
    event.preventDefault();
    try {
      saveScore(storage,pilot.value,finishedGame.score,finishedGame.rankName);
      refresh();dialog.close();
      document.getElementById('records').open=true;
    } catch { document.getElementById('save-error').textContent='浏览器未能保存成绩，可重试或跳过。'; }
  });
  refresh();
  return game=>{
    if (!game.over || finishedGame === game) return;
    finishedGame = game;
    if (!qualifies(game.score,refresh())) return;
    document.getElementById('result').textContent=game.score.toLocaleString('en-US')+' 分 · '+game.rankName;
    document.getElementById('save-error').textContent='';
    pilot.value=''; dialog.showModal(); pilot.focus();
  };
}
