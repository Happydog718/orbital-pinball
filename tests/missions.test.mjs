import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../js/physics/world.js';
import { table } from '../js/config/tableLayout.js';
import { missions } from '../js/game/missions.js';
import { ranks } from '../js/game/ranks.js';
import { readScores, saveScore, qualifies, highScoreKey } from '../js/game/scoring.js';

function complete(w) {
  const task=w.game.mission.current;
  for (let i=0;i<task.goal;i++) {
    const type=task.events[0]==='refill'?'fuel':task.events[0];
    w.emit(type,task.ids[i%task.ids.length]);
  }
}
test('five missions cycle in order; each pays once and promotions stop at fleet commander',()=>{
  const w=new World();
  for (let i=0;i<20;i++) {
    const task=missions[i%5];
    assert.equal(w.game.mission.current,task);
    complete(w);
    const reward=w.events.findLast(e=>e.type==='mission_complete');
    assert.equal(reward.meta.points,task.reward);
    assert.equal(w.game.mission.completed,i+1);
    assert.equal(w.game.mission.progress,0);
  }
  assert.deepEqual(w.events.filter(e=>e.type==='promotion').map(e=>e.meta.name),ranks.slice(1).map(r=>r.name));
  assert.equal(w.game.rankName,'舰队司令');
  assert.equal(w.events.reduce((sum,e)=>sum+e.meta.points,0),w.game.score);
});
test('guide lights and distinct target progress ignore repeats, exits and tilted hits',()=>{
  const w=new World(), [a,b,c]=table.targets;
  w.emit('target',a.id); w.emit('target',a.id);
  w.emit('target',b.id,{phase:'exit'});
  w.nudge.tilted=true;w.emit('target',c.id);
  assert.equal(w.game.mission.progress,1);
  assert.equal(w.game.mission.guides(a.id),false);
  assert.equal(w.game.mission.guides(b.id),true);
  w.nudge.tilted=false;w.emit('target',b.id);w.emit('target',c.id);
  assert.equal(w.game.mission.current,missions[1]);
  assert.equal(w.game.mission.progress,0);
  w.game.fuel=1;
  for (const lane of table.lanes) w.emit('rollover',lane.id,{phase:'enter'});
  assert.equal(w.game.mission.completed,2);assert.equal(w.game.fuel,6);
  w.emit('wormhole_zone',table.hole.id);w.emit('wormhole_eject',table.hole.id);
  assert.equal(w.game.mission.progress,0);
  complete(w);
  w.emit('ramp_rollback',table.ramp.id);
  assert.equal(w.game.mission.progress,0);
});
test('bonus uses pre-drain multiplier and raw playfield points, skips tilt and free saves',()=>{
  const w=new World();w.game.multiplierIndex=3;
  w.emit('bumper',table.bumper.id);w.emit('ball_save','drain');
  assert.equal(w.game.score,500);assert.equal(w.game.bonusBase,10);
  w.emit('drain','drain');assert.equal(w.game.lastBonus.points,50);
  assert.equal(w.game.score,550);assert.equal(w.game.multiplier,1);
  w.emit('target',table.target.id);w.nudge.tilted=true;
  w.emit('drain','drain');assert.equal(w.game.lastBonus.points,0);
  assert.equal(w.game.bonusBase,0);assert.equal(w.game.score,1050);
  w.nudge.tilted=false;w.emit('bumper',table.bumper.id);w.emit('drain','drain');
  assert.equal(w.game.score,1160);assert.ok(w.game.over);
});
test('top ten survives re-reading, orders scores, trims names and handles malformed records',()=>{
  const data=new Map(), storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
  data.set(highScoreKey,'broken');assert.deepEqual(readScores(storage),[]);
  for (let i=1;i<=12;i++) saveScore(storage,' Pilot '+i+' ',i*100,ranks[2].name);
  const best=readScores(storage);
  assert.equal(best.length,10);assert.equal(best[0].name,'Pilot 12');
  assert.equal(best[0].rank,'中尉');assert.equal(best.at(-1).score,300);
  assert.equal(qualifies(300,best),false);
  assert.deepEqual(saveScore(storage,'late',50,'少尉'),best);
});

test('zero never qualifies even when leaderboard slots are empty',()=>{
  for (const rows of [[],[{score:30}]]) {
    assert.equal(qualifies(0,rows),false);
    assert.equal(qualifies(1,rows),true);
  }
});
