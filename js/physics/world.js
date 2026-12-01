import { table, FIXED_DT, SUB_DT, SUBSTEPS, gravity, maxSpeed } from '../config/tableLayout.js';
import { Flipper } from './flipper.js';
import { Plunger } from './plunger.js';
import { collide, collideBalls } from './collision.js';
import { GameState } from '../game/gameState.js';
import { Nudge } from './nudge.js';
import { enterRamp, stepRamp, syncRampPose } from './ramp.js';
import { nearest } from './vector.js';
// The arch alone contains 48 short rails. Reject distant rails before computing
// nearest points at each of the 960 physics substeps per second.
const wallBounds = table.walls.map(wall => {
  const gap=wall.radius+table.radius;
  return {wall, xMin:Math.min(wall.a.x,wall.b.x)-gap, xMax:Math.max(wall.a.x,wall.b.x)+gap,
    zMin:Math.min(wall.a.z,wall.b.z)-gap, zMax:Math.max(wall.a.z,wall.b.z)+gap};
});

export class World {
  constructor() {
    this.flippers = table.flippers.map(f => new Flipper(f));
    this.game = new GameState();
    this.saveUsed = false;
    this.nextBallId = 1;
    this.storedBalls = [];
    this.randomState = 0x2f6e2b1;
    this.events = [];
    this.ticks = 0; this.accumulator = 0; this.time = 0;
    this.spawn();
  }
  get shieldActive() { return this.game.shield && !this.nudge.tilted; }
  get ball() { return this.balls[0]; }
  newBall() {
    return { ...table.spawn, id:this.nextBallId++, vx:0, vz:0, radius:table.radius,
      y:table.radius, layer:0, active:true, gateClosed:false, capturedBy:null,
      capturedUntil:0, rampT:0, rampId:null, rest:null };
  }
  spawn() {
    this.balls = [this.newBall()];
    this.plunger = new Plunger();
    this.hitCooldowns = new Map();
    this.activeContacts = new Set();
    this.nudge = new Nudge();
    this.saveUntil = 0;
    this.enteredField = false;
  }
  emit(type, entityId, hit = {}, b = this.ball) {
    const previousScore = this.game.score;
    const hadShield = this.game.shield;
    const event = { type, entityId, ballId: b.id, time: this.time, x: b.x, z: b.z,
      phase: 'hit', nx: 0, nz: 0, impactSpeed: 0, meta: {}, ...hit };
    // Keep physical events observable even when the cabinet has cut scoring power.
    let completion;
    if (!this.nudge.tilted || type === 'tilt' || type === 'drain') {
      completion = this.game.accept(type, entityId, hit.phase, this.time, this.nudge.tilted);
    }
    event.meta.points = this.game.score - previousScore;
    this.events.push(event);
    if (!hadShield && this.game.shield) {
      this.events.push({...event, type:'shield_on', entityId:table.shield.id, meta:{points:0}});
    }
    if (completion) {
      const {task, taskPoints, promotion, promotionPoints} = completion;
      event.meta.points -= taskPoints + promotionPoints;
      this.events.push({...event, type:'mission_complete', meta:{name:task.name,points:taskPoints}});
      if (promotion) this.events.push({...event, type:'promotion', meta:{name:promotion.name,points:promotionPoints}});
    }
  }
  contact(type, shape, bounce, prev, kick, ball = this.ball) {
    const scored = ['bumper','slingshot','target'].includes(type);
    const key = ball.id + ':' + shape.id;
    let repeated = false;
    if (scored) {
      const c = shape.b ? nearest(ball,shape.a,shape.b) : shape;
      const gap = Math.hypot(ball.x-c.x,ball.z-c.z) - ball.radius - shape.radius;
      repeated = this.activeContacts.has(key);
      if (gap > 0.00001) this.activeContacts.delete(key);
      if (gap < 0) this.activeContacts.add(key);
    }
    const hit = collide(ball, shape, bounce, prev, kick);
    if (!hit || repeated || (!kick && hit.impactSpeed < 0.6)) return;
    if (this.time - (this.hitCooldowns.get(key) ?? -Infinity) < 0.05) return;
    this.hitCooldowns.set(key, this.time);
    this.emit(type, shape.id, hit, ball);
  }
  sensor(type, shape, inside, ball = this.ball) {
    const key = ball.id + ':' + shape.id;
    if (this.activeContacts.has(key) === inside) return false;
    if (inside) this.activeContacts.add(key);
    else this.activeContacts.delete(key);
    this.emit(type,shape.id,{phase:inside ? 'enter' : 'exit'},ball);
    return inside;
  }
  scanSensors(b) {
    const inside = s => Math.hypot(b.x-s.x,b.z-s.z) <= s.radius;
    for (const lane of table.lanes) this.sensor('rollover',lane,inside(lane),b);
    this.sensor('fuel',table.fuel,inside(table.fuel),b);
    const h = table.hole;
    if (this.sensor('wormhole_zone',h,inside(h),b) && Math.hypot(b.vx,b.vz) < h.maxSpeed) {
      Object.assign(b,{x:h.x,z:h.z,vx:0,vz:0,capturedBy:h.id});
      b.capturedUntil = this.time + 0.8;
      this.emit('wormhole_enter',h.id,{phase:'enter'},b);
    }
  }
  substep(input, first) {
    if (this.game.over) return;
    const pushX = first ? (input.nudgeX || 0)*4 : 0;
    const pushZ = first ? (input.nudgeZ || 0)*4 : 0;
    const action = this.nudge.step(SUB_DT, !this.plunger.ready && (pushX || pushZ), this.time);
    if (action) this.emit(action,'cabinet');
    for (const f of this.flippers) {
      const held = !!input[f.id] && !this.nudge.tilted;
      if (held && !f.held) this.game.shiftLanes(f.id === 'rightFlipper');
      if (held !== !!f.held) this.emit(held ? 'flipper_up' : 'flipper_down',f.id);
      f.held = held; f.update(held,SUB_DT);
    }
    const b = this.ball;
    if (this.plunger.ready && input.plungerHeld && this.plunger.charge === 0) this.emit('plunger_pull','plunger');
    if (this.plunger.update(b, { ...input, plungerReleased: first && input.plungerReleased }, SUB_DT))
      this.emit('plunger_launch', 'plunger');
    if (this.plunger.ready) return;
    this.game.fuel = Math.max(0,this.game.fuel - SUB_DT/8);
    const moving = this.balls;
    for (const ball of moving) {
      if (ball.active) this.stepBall(ball,action ? pushX : 0,action ? pushZ : 0);
    }
    for (let i=0;i<this.balls.length;i++) {
      for (let j=i+1;j<this.balls.length;j++) this.ballContact(this.balls[i],this.balls[j]);
    }
  }
  stepBall(b,pushX,pushZ) {
    if (b.capturedBy === table.lock.id) {
      if (this.time < b.capturedUntil) return;
      b.capturedBy = null;
      b.vx = b.releaseVx; b.vz = -15;
    }
    if (b.capturedBy) {
      b.rest=null;
      if (!this.nudge.tilted) {
        if (this.time < b.capturedUntil) return;
        b.vx = table.hole.ejectVx; b.vz = table.hole.ejectVz;
        this.emit('wormhole_eject',table.hole.id,{},b);
      }
      b.capturedBy = null;
    }
    if (b.layer === 1) {
      const exit = stepRamp(b,SUB_DT,pushX,pushZ);
      if (exit) {
        this.sensor('ramp_zone',table.ramp,false,b);
        this.emit(exit,table.ramp.id,{},b);
      } else this.watchRest(b);
      return;
    }
    b.vx += pushX; b.vz += pushZ;
    const prev = { x: b.x, z: b.z };
    b.vz += gravity * SUB_DT;
    b.x += b.vx * SUB_DT; b.z += b.vz * SUB_DT;
    if (enterRamp(b,prev)) {
      this.sensor('ramp_zone',table.ramp,true,b);
      this.emit('ramp_enter',table.ramp.id,{phase:'enter'},b);
      return;
    }
    for (const f of this.flippers) this.contact('flipper', f, f.omega ? 0.65 : 0.28, prev,0,b);
    for (const rail of wallBounds) {
      if (b.x>=rail.xMin && b.x<=rail.xMax && b.z>=rail.zMin && b.z<=rail.zMax)
        this.contact('wall',rail.wall,0.55,prev,0,b);
    }
    const gate = table.gate;
    const clearance = (prev.x - gate.a.x) * gate.normal.x + (prev.z - gate.a.z) * gate.normal.z;
    // Latch only once the entire ball has cleared the gate. A partial
    // crossing can reverse freely and return to the spring.
    if (clearance >= b.radius + gate.radius) b.gateClosed = true;
    if (b.gateClosed) this.contact('wall', gate, 0.55, prev,0,b);
    for (const post of table.posts) this.contact('wall',post,0.55,prev,0,b);
    const live = !this.nudge.tilted;
    for (const bumper of table.bumpers)
      this.contact(live ? 'bumper' : 'wall',bumper,0.65,prev,live ? bumper.kick : 0,b);
    for (const target of table.targets) {
      if (!this.game.downTargets.has(target.id)) this.contact(live ? 'target' : 'wall',target,0.58,prev,0,b);
      else this.activeContacts.delete(b.id + ':' + target.id);
    }
    for (const [i,edges] of table.slings.entries()) {
      const [face,...back] = edges;
      const side = (b.x-face.a.x)*(face.b.z-face.a.z) - (b.z-face.a.z)*(face.b.x-face.a.x);
      const active = live && (i === 0 ? side > 0 : side < 0);
      this.contact(active ? 'slingshot' : 'wall',face,0.55,prev,active ? 15 : 0,b);
      for (const edge of back) this.contact('wall',edge,0.55,prev,0,b);
    }
    if (live) this.scanSensors(b);
    if (live && this.game.lockLit && !this.game.multiball &&
        Math.hypot(b.x-table.lock.x,b.z-table.lock.z) <= table.lock.radius) {
      this.lockBall(b);
      return;
    }
    const shield = table.shield;
    if (this.shieldActive && prev.z < shield.a.z && b.z >= shield.a.z &&
        b.x >= shield.a.x && b.x <= shield.b.x) {
      // Send the ball back up the open outlane before it rejoins the table.
      const laneCenter = (shield.a.x + shield.b.x) / 2;
      b.vx = (laneCenter - b.x) * 6; b.vz = -24;
      this.emit('kickback',shield.id,{},b);
    }
    if (!this.enteredField && b.gateClosed && b.x < gate.a.x - b.radius) {
      this.enteredField = true;
      if (!this.saveUsed) this.saveUntil = this.time + 8;
    }
    const speed = Math.hypot(b.vx, b.vz);
    if (speed > maxSpeed) { b.vx *= maxSpeed / speed; b.vz *= maxSpeed / speed; }
    if (this.balls.length === 1) this.plunger.catchReturn(b);
    if (this.plunger.ready) b.gateClosed = false;
    if (b.z > table.drainZ) this.drainBall(b);
    else this.watchRest(b);
  }
  lockBall(b) {
    this.game.lockLit = false;
    b.active = false;
    this.storedBalls.push(b);
    this.game.lockedBalls = this.storedBalls.length;
    b.rest = null;
    this.emit('lock_ball',table.lock.id,{},b);
    this.activeContacts.clear();
    this.hitCooldowns.clear();
    if (this.storedBalls.length < 3) {
      this.balls = [this.newBall()];
      this.plunger = new Plunger();
      return;
    }
    this.balls = this.storedBalls;
    this.storedBalls = [];
    this.game.lockedBalls = 0;
    this.game.multiball = true;
    this.enteredField = true;
    this.saveUsed = true;
    this.saveUntil = 0;
    this.balls.forEach((ball,index)=>{
      Object.assign(ball,{active:true,x:table.lock.x,z:table.lock.z,vx:0,vz:0,gateClosed:true,
        capturedBy:table.lock.id,capturedUntil:this.time+index*0.16,releaseVx:(index-1)*6});
    });
    this.emit('multiball_start',table.lock.id,{},b);
  }
  drainBall(b) {
    if (this.balls.length > 1) {
      this.emit('multiball_drain','drain',{},b);
      b.active = false;
      this.balls = this.balls.filter(ball=>ball!==b);
      if (this.balls.length === 1) {
        this.game.multiball = false;
        this.emit('multiball_end','drain',{},b);
      }
      return;
    }
    const saved = this.time < this.saveUntil && !this.nudge.tilted;
    this.emit(saved ? 'ball_save' : 'drain','drain',{},b);
    this.saveUsed = saved;
    b.active = false;
    if (!this.game.over) this.spawn();
  }
  ballContact(a,b) {
    if (a.capturedBy || b.capturedBy || a.layer!==b.layer) return;
    let hit;
    if (a.layer===1) {
      if (a.rampId!==b.rampId) return;
      // Solve in rail coordinates so the next ramp integration retains the impulse.
      const local = ball=>({x:ball.rampS,z:ball.rampOffset,vx:ball.rampForward,vz:ball.rampSide,radius:ball.radius});
      const p=local(a), q=local(b);
      hit=collideBalls(p,q);
      if (!hit && p.x===a.rampS && p.z===a.rampOffset) return;
      for (const [ball,state] of [[a,p],[b,q]]) {
        ball.rampS=state.x; ball.rampOffset=state.z;
        ball.rampForward=state.vx; ball.rampSide=state.vz;
        syncRampPose(ball);
      }
    } else hit=collideBalls(a,b);
    if (hit) this.emit('ball_ball','ball_'+b.id,{...hit,meta:{otherBallId:b.id}},a);
  }
  watchRest(b) {
    const inShooter=b.x>table.gate.a.x && b.z>table.gate.a.z;
    const cradled=!b.layer && this.flippers.some(f=>{
      if (!f.held) return false;
      const p=nearest(b,f.a,f.b);
      return b.z<p.z && Math.hypot(b.x-p.x,b.z-p.z)<=b.radius+f.radius+0.02;
    });
    if (inShooter || cradled || b.capturedBy) { b.rest=null; return; }
    if (!b.rest || Math.hypot(b.x-b.rest.x,b.z-b.rest.z)>=0.05) {
      b.rest={x:b.x,z:b.z,since:this.time,nudged:false};
      return;
    }
    const age=this.time-b.rest.since;
    if (age>=6) {
      Object.assign(b,{x:table.hole.x,z:table.hole.z,y:b.radius,layer:0,rampId:null,
        vx:0,vz:0,rest:null,capturedBy:table.hole.id,capturedUntil:this.time+0.8});
      this.activeContacts.add(b.id + ':' + table.hole.id);
      this.emit('stuck_rescue',table.hole.id,{},b);
    } else if (age>=3.5 && !b.rest.nudged) {
      this.randomState=(Math.imul(this.randomState,1664525)+1013904223)>>>0;
      const dx=(this.randomState/4294967296-0.5)*4;
      if (b.layer===1) b.rampForward+=2; else { b.vx+=dx; b.vz-=2; }
      b.rest.nudged=true;
      this.emit('stuck_nudge','table',{},b);
    }
  }
  stepFixed(input = {}, observe) {
    for (let i = 0; i < SUBSTEPS; i++) {
      this.time = this.ticks * FIXED_DT + (i + 1) * SUB_DT;
      this.substep(input, i === 0);
      observe?.(this);
    }
    this.ticks++;
  }
  advanceFrame(dt, queue) {
    this.accumulator += Math.min(0.05, Math.max(0, dt));
    while (this.accumulator + 1e-12 >= FIXED_DT) {
      this.stepFixed(queue.consume((this.ticks + 1) * FIXED_DT));
      this.accumulator -= FIXED_DT;
    }
  }
}
