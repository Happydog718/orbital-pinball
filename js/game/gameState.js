import { table } from '../config/tableLayout.js';
import { MissionState } from './missions.js';
import { rankFor } from './ranks.js';
import { bonusContribution } from './scoring.js';
const multipliers = [1, 2, 3, 5, 10];
export class GameState {
  ballNumber = 1;
  score = 0;
  over = false;
  lanes = [false, false, false];
  multiplierIndex = 0;
  laneFlashUntil = 0;
  fuel = 6;
  downTargets = new Set();
  bumperHits = new Map();
  shield = false;
  lockedBalls = 0;
  lockLit = false;
  multiball = false;
  get ballsRemaining() { return this.over ? 0 : 4-this.ballNumber; }
  mission = new MissionState();
  bonusBase = 0;
  lastBonus = null;
  promotionTime = -Infinity;
  get rankName() { return rankFor(this.mission.completed).name; }
  get multiplier() { return multipliers[this.multiplierIndex] * (this.multiball ? 2 : 1); }
  level(id) { return Math.min(3, Math.floor((this.bumperHits.get(id) || 0) / 4)); }
  shiftLanes(right) {
    if (right) this.lanes.unshift(this.lanes.pop());
    else this.lanes.push(this.lanes.shift());
  }
  accept(type,id,phase,time,tilted = false) {
    if (phase === 'exit' || this.over) return;
    let missionEvent = type;
    let points = 0;
    switch (type) {
      case 'rollover': {
        this.lanes[table.lanes.findIndex(l => l.id === id)] = true;
        if (this.lanes.every(Boolean)) {
          missionEvent = 'lane_set';
          this.lanes.fill(false);
          this.multiplierIndex = Math.min(this.multiplierIndex+1,multipliers.length-1);
          this.laneFlashUntil = time + 0.4;
        }
        break;
      }
      case 'bumper':
        points = 100 * 2 ** this.level(id);
        this.bumperHits.set(id,(this.bumperHits.get(id) || 0) + 1);
        break;
      case 'target':
        if (this.mission.current.events.includes('refill')) missionEvent = 'refill';
        points = 500; this.fuel = 6; this.downTargets.add(id);
        if (this.downTargets.size === table.targets.length) {
          this.downTargets.clear(); this.shield = true;
        }
        break;
      case 'kickback': this.shield = false; break;
      case 'fuel': this.fuel = 6; missionEvent = 'refill'; break;
      case 'ramp_exit':
        if (!this.multiball) this.lockLit = true;
        points = 2500;
        break;
      case 'slingshot': points = 50; break;
      case 'drain':
        this.lastBonus = {base:this.bonusBase, multiplier:this.multiplier, tilted,
          points:tilted ? 0 : this.bonusBase * this.multiplier};
        this.score += this.lastBonus.points;
        this.bonusBase = 0;
        if (this.ballNumber === 3) this.over = true;
        else {
          this.ballNumber++;
          this.fuel = 6;
          this.multiplierIndex = 0;
        }
        break;
    }
    this.score += points * this.multiplier;
    this.bonusBase += bonusContribution(points);
    const task = this.mission.advance(missionEvent,id);
    if (!task) return;
    if (!this.multiball) this.lockLit = true;
    const frenzy = this.multiball ? 2 : 1;
    const taskPoints = task.reward * frenzy;
    this.score += taskPoints;
    if (missionEvent === 'lane_set' || missionEvent === 'refill') this.fuel = 6;
    const rank = rankFor(this.mission.completed);
    const promoted = rank.required === this.mission.completed;
    if (promoted) {
      this.score += rank.reward * frenzy;
      this.promotionTime = time;
    }
    return {task, taskPoints, promotion:promoted ? rank : null, promotionPoints:promoted ? rank.reward*frenzy : 0};
  }
}
