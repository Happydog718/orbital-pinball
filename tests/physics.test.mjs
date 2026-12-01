import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../js/physics/world.js';
import { InputQueue } from '../js/input/inputQueue.js';
import { table } from '../js/config/tableLayout.js';
import { nearest } from '../js/physics/vector.js';

const EPS=0.02;
function moving(x,z,vx=0,vz=0) {
  const w=new World();
  w.plunger.ready=false;
  Object.assign(w.ball,{x,z,vx,vz});
  return w;
}
function run(w,count,input={},observe) {
  for(let i=0;i<count;i++) w.stepFixed(input,observe);
}
const hits=(w,type)=>w.events.filter(e=>e.type===type);
function frontClear(w) {
  const b=w.ball,f=w.flippers[0], c=nearest(b,f.a,f.b);
  const dx=b.x-c.x,dz=b.z-c.z;
  const clearance=c.t===0 || c.t===1 ? Math.hypot(dx,dz) : dx*Math.sin(f.angle)-dz*Math.cos(f.angle);
  assert.ok(clearance>=b.radius+f.radius-EPS,'ball crossed rubber');
}
test('tip strike stays in front throughout the stroke',()=>{
  const f=new World().flippers[0], gap=table.radius+f.radius;
  const w=moving(f.b.x+gap*Math.sin(f.angle),f.b.z-gap*Math.cos(f.angle));
  run(w,3,{leftFlipper:true},frontClear);
  assert.ok(hits(w,'flipper').length); assert.ok(w.ball.vz < -5);
});
test('outside the swept tip has no ghost impulse',()=>{
  const f=new World().flippers[0];
  const w=moving(f.a.x+f.length+f.radius+table.radius+0.06,f.a.z);
  run(w,3,{leftFlipper:true});
  assert.equal(hits(w,'flipper').length,0); assert.equal(w.ball.vx,0);
});
test('fast incoming shots at several offsets rebound on the front',()=>{
  const f=new World().flippers[0];
  for(const offset of [0.55,0.9,1.23]) {
    const w=moving(f.a.x+offset,f.a.z-0.64,0,30);
    run(w,3,{leftFlipper:true},frontClear);
    assert.ok(hits(w,'flipper').length); assert.ok(w.ball.vz<0);
  }
});
test('angled guide and outer wall keep the ball inside at the corner',()=>{
  const guide=table.walls.find(w=>w.id==='right-guide');
  const outer=table.walls.find(w=>w.id==='divider');
  const dx=guide.b.x-guide.a.x,dz=guide.b.z-guide.a.z,length=Math.hypot(dx,dz);
  for(const vx of [-24,-8,5]) {
    const w=moving(outer.a.x-0.8,guide.a.z-0.8,-vx,33);
    run(w,10,{},()=>{
      const b=w.ball;
      assert.ok(outer.a.x-b.x >= b.radius+outer.radius-EPS);
      assert.ok(((b.z-guide.a.z)*dx-(b.x-guide.a.x)*dz)/length>=b.radius+guide.radius-EPS);
      assert.ok(Number.isFinite(b.vx+b.vz));
    });
    assert.ok(hits(w,'wall').some(e=>e.entityId===guide.id));
  }
});
test('both raised flippers cradle a ball from their guide',()=>{
  for(const [index,x] of [[0,-3.5],[1,3.35]]) {
    const w=moving(x,4.5),f=w.flippers[index];
    run(w,480,{[f.id]:true});
    assert.equal(hits(w,'stuck_nudge').length,0);
    assert.ok(Math.hypot(w.ball.x-f.a.x,w.ball.z-f.a.z)<0.85);
    assert.ok(Math.hypot(w.ball.vx,w.ball.vz)<0.5);
  }
});
test('weak launch returns, retry clears gate, reverse approach rebounds',()=>{
  const w=new World();
  run(w,1,{plungerHeld:true});run(w,1,{plungerReleased:true});run(w,170);
  assert.ok(w.plunger.ready); assert.equal(w.game.ballNumber,1);
  run(w,32,{plungerHeld:true});run(w,1,{plungerReleased:true});
  let crossed=false,entered=false;
  run(w,110,{},()=>{
    if(w.ball.z<table.gate.a.z) crossed=true;
    if(crossed && w.ball.x<table.gate.a.x-table.radius && w.ball.z>table.gate.a.z) entered=true;
  });
  assert.ok(entered); assert.equal(hits(w,'plunger_launch').length,2);
  const reverse=moving(table.spawn.x,(table.gate.a.z + table.gate.b.z) / 2 - 0.42,0,14);
  run(reverse,2);
  assert.ok(reverse.events.some(e => e.entityId === 'gate'));
  assert.ok(reverse.ball.vx < 0);
  assert.ok(reverse.ball.vx * table.gate.normal.x + reverse.ball.vz * table.gate.normal.z > 0);
});
test('real frame loop preserves 4–9 ms taps at 30, 60 and 120 Hz',()=>{
  function replay(hz) {
    class ObservedWorld extends World {
      strokes = 0;
      stepFixed(input) {
        const f=this.flippers[0], before=f.angle;
        super.stepFixed(input);
        if(before===f.rest && f.angle<f.rest) this.strokes++;
      }
    }
    const w=new ObservedWorld(),queue=new InputQueue();
    const events=[0.004,0.009].flatMap((time,i)=>['plunger','leftFlipper'].map(action=>({time,action,pressed:i===0})));
    for(let i=1;i<=hz*3;i++) {
      while(events.length && events[0].time<=i/hz) queue.push(events.shift());
      w.advanceFrame(1/hz,queue);
    }
    assert.equal(w.strokes,1); assert.equal(hits(w,'plunger_launch').length,1);
    assert.equal(w.ticks,180); return w.ball;
  }
  const b=replay(30);
  for(const hz of [60,120]) {
    const other=replay(hz);
    for(const key of ['x','z','vx','vz']) assert.ok(Math.abs(b[key]-other[key])<1e-6);
  }
});
test('points, drain, next ball and three-ball game end',()=>{
  const w=moving(table.bumper.x,table.bumper.z+table.bumper.radius+table.radius+0.1,0,-20);
  run(w,2); assert.equal(w.game.score,100);
  const target=table.target;
  Object.assign(w.ball,{x:(target.a.x+target.b.x)/2,z:(target.a.z+target.b.z)/2+0.53,vx:0,vz:-20});
  run(w,2); assert.equal(w.game.score,600);
  for(let i=1;i<=3;i++) {
    assert.equal(w.game.ballNumber,i);
    w.plunger.ready=false; Object.assign(w.ball,{x:0,z:table.drainZ-0.01,vx:0,vz:10}); run(w,1);
    if(i<3) assert.ok(w.plunger.ready);
  }
  assert.ok(w.game.over); assert.equal(w.ball.active,false); assert.equal(hits(w,'drain').length,3);
});
test('changing shot timing from either cradle can reach both scoring elements',()=>{
  for(const [index,x,targetDelay,bumperDelay] of [[0,-3.5,13,22],[1,3.35,29,19]]) {
    for(const [expected,delay] of [['target',targetDelay],['bumper',bumperDelay]]) {
      const w=moving(x,4.5), held={ [w.flippers[index].id]:true };
      run(w,120,held); run(w,delay);
      w.events.length=0; run(w,100,held);
      assert.ok(hits(w,expected).length);
    }
  }
});

test('every launch strength returns to the spring or reaches the main field', () => {
  const stuck = [];
  for (let steps = 1; steps <= 48; steps++) {
    const w = new World();
    run(w, steps, { plungerHeld: true });
    run(w, 1, { plungerReleased: true });
    assert.equal(hits(w, 'plunger_launch').length, 1);
    let entered = false;
    for (let frame = 0; frame < 360 && !entered && !w.plunger.ready; frame++) {
      w.stepFixed({}, () => {
        const ball = w.ball;
        if (ball.x < table.gate.a.x - ball.radius && ball.z > table.gate.a.z + ball.radius) entered = true;
      });
    }
    assert.equal(w.game.ballNumber, 1);
    if (!entered && !w.plunger.ready) stuck.push(steps);
  }
  assert.deepEqual(stuck, []);
});

test('slow bumper contact kicks, scores and emits exactly one flash event', () => {
  const bumper = table.bumper;
  const w = moving(bumper.x - bumper.radius - table.radius, bumper.z, 0.3, 0);
  run(w, 3);
  assert.ok(w.ball.vx < -15);
  assert.equal(hits(w, 'bumper').length, 1);
  assert.equal(w.game.score, 100);
});

function place(w,x,z,vx=0,vz=0) {
  w.plunger.ready = false;
  Object.assign(w.ball,{x,z,vx,vz});
}
test('lane entry, stay, exit, flipper edge rotation and multiplier ladder',()=>{
  const w=new World();
  const [a,b,c]=table.lanes;
  for(let i=0;i<30;i++) {
    place(w,a.x,a.z); w.stepFixed();
  }
  const entries=()=>hits(w,'rollover').filter(e=>e.phase==='enter');
  assert.equal(entries().length,1);
  run(w,2,{rightFlipper:true});
  assert.deepEqual(w.game.lanes,[false,true,false]);
  run(w,2,{leftFlipper:true});
  assert.deepEqual(w.game.lanes,[true,false,false]);
  place(w,a.x,a.z+1);run(w,1);
  place(w,a.x,a.z);run(w,1);
  assert.equal(entries().length,2);
  for(const mult of [2,3,5,10,10]) {
    for(const l of [a,b,c]) {place(w,l.x,l.z);run(w,1);}
    assert.equal(w.game.multiplier,mult);assert.deepEqual(w.game.lanes,[false,false,false]);
  }
});
test('ramp climbs, reverses under gravity and rolls back through the entry',()=>{
  const r=table.ramp,w=moving(r.x,r.entryZ+0.03,0,-12);
  let peak=0,reversed=false;
  run(w,100,{},()=>{
    if(w.ball.layer===1) {
      peak=Math.max(peak,w.ball.rampT);
      if(w.ball.rampForward<0) reversed=true;
      assert.ok(w.ball.y>=w.ball.radius);
    }
  });
  assert.ok(peak>0.15 && peak<0.85);assert.ok(reversed);
  assert.equal(hits(w,'ramp_enter').length,1);
  assert.equal(hits(w,'ramp_rollback').length,1);assert.equal(w.ball.layer,0);
});
test('strong shot clears elevated bend, descends and exits towards flippers',()=>{
  const r=table.ramp,w=moving(r.x,r.entryZ+0.03,0,-27);
  let peak=0;
  for(let i=0;i<120 && !hits(w,'ramp_exit').length;i++) {
    w.stepFixed({},()=>peak=Math.max(peak,w.ball.y));
  }
  assert.ok(peak>w.ball.radius+r.height*0.99);
  assert.equal(hits(w,'ramp_exit').length,1);
  assert.equal(w.ball.layer,0); assert.ok(w.ball.vz>0 && w.ball.z>=r.exitZ);
  assert.equal(w.ball.y,w.ball.radius);assert.equal(w.game.score,2500);
});
test('wormhole captures slow entries for 0.8s and ejects once; fast balls pass',()=>{
  const h=table.hole,w=moving(h.x,h.z,0,2);
  run(w,1);assert.equal(w.ball.capturedBy,h.id);
  run(w,46);assert.equal(w.ball.capturedBy,h.id);assert.equal(w.ball.z,h.z);
  run(w,3);assert.equal(w.ball.capturedBy,null);assert.ok(w.ball.vz<0);
  run(w,4);assert.equal(hits(w,'wormhole_enter').length,1);
  assert.equal(hits(w,'wormhole_eject').length,1);
  const fast=moving(h.x,h.z,0,-20);run(fast,2);
  assert.equal(hits(fast,'wormhole_enter').length,0);
});
test('bumper separation and cooldown prevent repeated scoring; hits upgrade one bumper',()=>{
  const w=new World(), b=table.bumper;
  const touch=()=>place(w,b.x,b.z+b.radius+w.ball.radius-0.001,0,-0.3);
  touch();run(w,1);
  for(let i=0;i<2;i++){touch();run(w,1);}
  assert.equal(hits(w,'bumper').length,1);
  for(let i=0;i<4;i++){run(w,5);touch();run(w,1);}
  assert.equal(w.game.level(b.id),1);assert.equal(w.game.score,600);
  assert.equal(w.game.level(table.bumpers[1].id),0);
});
test('drop bank refills fuel, resets all three targets and arms one left kickback',()=>{
  const w=new World();w.game.fuel=2;
  for(const t of table.targets) {
    const x=(t.a.x+t.b.x)/2,z=(t.a.z+t.b.z)/2;
    const dx=t.b.x-t.a.x,dz=t.b.z-t.a.z,len=Math.hypot(dx,dz);
    const nx=-dz/len,nz=dx/len;
    place(w,x+nx*(w.ball.radius+t.radius),z+nz*(w.ball.radius+t.radius),-nx*8,-nz*8);
    run(w,1); assert.ok(w.game.fuel>5.9);
    if(t!==table.targets.at(-1)) assert.ok(w.game.downTargets.has(t.id));
  }
  assert.equal(w.game.downTargets.size,0); assert.ok(w.game.shield);
  place(w,-4.1,table.shield.a.z-0.02,0,5);run(w,1);
  assert.equal(hits(w,'kickback').length,1);assert.ok(!w.game.shield && w.ball.vz<0);
  w.game.fuel=1;place(w,table.fuel.x,table.fuel.z);run(w,1);assert.ok(w.game.fuel>5.9);
});
test('three nudge presses warn then tilt, disable flippers and powered hits until drain',()=>{
  const w=moving(0,2),q=new InputQueue();
  for(let i=0;i<3;i++) {
    q.push({time:i*0.1,action:'nudgeLeft',pressed:true});
    q.push({time:i*0.1+0.007,action:'nudgeLeft',pressed:false});
  }
  for(let i=0;i<18;i++) w.advanceFrame(1/60,q);
  assert.equal(hits(w,'tilt_warning').length,1);assert.ok(w.nudge.tilted);
  const b=table.bumper;
  place(w,b.x,b.z+b.radius+w.ball.radius,0,-1);
  run(w,5,{leftFlipper:true});
  assert.equal(w.flippers[0].angle,w.flippers[0].rest);assert.equal(hits(w,'bumper').length,0);
  place(w,0,table.drainZ-0.01,0,8);run(w,1);assert.ok(!w.nudge.tilted);
});
test('ball save starts at field entry, grants a free replay, and expires after 8s',()=>{
  for(const late of [false,true]) {
    const w=new World(); run(w,40,{plungerHeld:true});run(w,1,{plungerReleased:true});
    for(let i=0;i<120&&!w.enteredField;i++) w.stepFixed();
    assert.ok(w.enteredField && w.saveUntil>w.time+7.9);
    if(late) run(w,490,{leftFlipper:true,rightFlipper:true},()=>{
      if(!w.plunger.ready) place(w,0,2);
    });
    place(w,0,table.drainZ-0.02,0,8);run(w,1);
    assert.equal(hits(w,'ball_save').length,late?0:1);
    assert.equal(w.game.ballNumber,late?2:1);
    assert.ok(w.plunger.ready);
  }
});

test('continuous bumper contact cannot score again after the cooldown without separation',()=>{
  const b=table.bumper, w=moving(b.x,b.z+b.radius+table.radius);
  for(let i=0;i<160;i++) {
    Object.assign(w.ball,{x:b.x,z:b.z+b.radius+table.radius-0.0001,vx:0,vz:-1});
    w.time+=1/960;
    w.contact('bumper',b,0.65,w.ball,b.kick);
  }
  assert.equal(hits(w,'bumper').length,1);
  w.ball.z+=1; w.contact('bumper',b,0.65,w.ball,b.kick);
  Object.assign(w.ball,{z:b.z+b.radius+table.radius-0.0001,vz:-1});
  w.contact('bumper',b,0.65,w.ball,b.kick);
  assert.equal(hits(w,'bumper').length,2);
});
test('both slings kick on the inner face and stay passive during tilt',()=>{
  for(const [i,[face]] of table.slings.entries()) {
    const dx=face.b.x-face.a.x,dz=face.b.z-face.a.z,length=Math.hypot(dx,dz);
    const sign=i===0?1:-1, nx=sign*dz/length,nz=-sign*dx/length;
    for(const tilted of [false,true]) {
      const gap=face.radius+table.radius;
      const w=moving((face.a.x+face.b.x)/2+nx*gap,(face.a.z+face.b.z)/2+nz*gap,-4*nx,-4*nz);
      w.nudge.tilted=tilted;run(w,1);
      assert.equal(hits(w,'slingshot').length,tilted?0:1);
      const rebound=w.ball.vx*nx+w.ball.vz*nz;
      assert.ok(tilted ? rebound<5 : rebound>14);
    }
  }
});
test('kickback clears the outlane and keeps the original ball in play for three seconds', () => {
  const divider = table.walls.find(wall => wall.id === 'outlane-divider');
  for (const x of [-4.48, -4.38, -4.29, -4.20, -4.10]) {
    const w = moving(x, table.shield.a.z - 0.02, 0, 8);
    const originalBall = w.ball;
    w.game.shield = true;
    run(w, 1);
    assert.equal(hits(w, 'kickback').length, 1, 'kickback at x=' + x);
    assert.equal(w.game.shield, false);

    let reachedField = false;
    run(w, 180, {}, () => {
      const ball = w.ball;
      assert.equal(ball, originalBall, 'drain or free replay at x=' + x);
      if (ball.z < 2 && ball.x > divider.a.x) reachedField = true;
      if (reachedField) {
        assert.ok(ball.x >= divider.a.x || ball.z < divider.a.z, 'relapsed into outlane at x=' + x);
      }
    });
    assert.ok(reachedField, 'failed to reach open play at x=' + x);
    assert.equal(w.game.ballNumber, 1);
  }
});
test('slow ball beside left target bank rolls clear of the wall',()=>{
  const w=moving(-4.515,-0.305,0,0);
  run(w,55);assert.ok(w.ball.z>1);
});

test('bumper awards track its four levels and the lit lane multiplier',()=>{
  const w=new World(), b=table.bumper;
  w.game.multiplierIndex=1;
  let expected=0;
  for(let i=0;i<17;i++) {
    place(w,b.x,b.z+b.radius+w.ball.radius,0,-8);
    run(w,5);
    expected+=200 * 2 ** Math.min(3,Math.floor(i/4));
    assert.equal(w.game.score,expected);
  }
  assert.equal(w.game.level(b.id),3);
});
test('fuel drains on live time and refills once on passing the fuel lane',()=>{
  const w=moving(0,2);
  for(let i=0;i<490;i++) {
    place(w,0,2);
    w.stepFixed();
  }
  assert.equal(Math.ceil(w.game.fuel),5);
  place(w,table.fuel.x,table.fuel.z);run(w,10);
  assert.equal(Math.ceil(w.game.fuel),6);
  assert.equal(hits(w,'fuel').filter(e=>e.phase==='enter').length,1);
});

test('tilt disables an armed kickback and lets the ball drain during ball save', () => {
  const w = moving(-4.27, table.shield.a.z - 0.02, 0, 8);
  w.game.shield = true;
  w.nudge.tilted = true;
  w.saveUntil = 8;
  run(w, 40);
  assert.equal(hits(w, 'kickback').length, 0);
  assert.equal(hits(w, 'drain').length, 1);
  assert.equal(w.game.ballNumber, 2);
  assert.equal(w.nudge.tilted, false);
});

test('tilted targets, fuel lane, rollovers and ramp do not grant rewards', () => {
  const w = new World();
  w.game.fuel = 1;
  w.game.lanes = [true, true, false];
  w.nudge.tilted = true;
  const target = table.target;
  place(w, (target.a.x + target.b.x)/2, (target.a.z + target.b.z)/2 + 0.53, 0, -20);
  run(w, 2);
  assert.equal(w.game.score, 0);
  assert.equal(w.game.downTargets.size, 0);
  for (const sensor of [table.fuel, table.lanes[2]]) {
    place(w, sensor.x, sensor.z);
    run(w, 1);
  }
  assert.ok(w.game.fuel <= 1);
  assert.equal(w.game.multiplier, 1);
  assert.deepEqual(w.game.lanes, [true, true, false]);
  place(w, table.ramp.x, table.ramp.entryZ + 0.03, 0, -27);
  for (let i = 0; i < 120 && !hits(w, 'ramp_exit').length; i++) w.stepFixed();
  assert.equal(hits(w, 'ramp_exit').length, 1);
  assert.equal(w.game.score, 0);
});

test('free replay keeps fuel and multiplier, next numbered ball resets both', () => {
  const w = new World();
  w.game.fuel = 2;
  w.game.multiplierIndex = 3;
  w.game.score = 1234;
  w.saveUntil = 8;
  for (const saved of [true, false]) {
    place(w, 0, table.drainZ - 0.01, 0, 12);
    run(w, 1);
    assert.equal(w.game.score, 1234);
    assert.equal(w.game.ballNumber, saved ? 1 : 2);
    assert.equal(w.game.multiplier, saved ? 5 : 1);
    assert.equal(Math.ceil(w.game.fuel), saved ? 2 : 6);
    assert.equal(w.saveUsed, saved);
  }
});

test('power loss releases a captured ball under gravity and disables new captures', () => {
  const h = table.hole, w = moving(h.x, h.z, 0, 2);
  run(w, 1);
  assert.equal(w.ball.capturedBy, h.id);
  w.nudge.tilted = true;
  run(w, 60);
  assert.equal(w.ball.capturedBy, null);
  assert.ok(w.ball.z > h.z);
  place(w, h.x, h.z);
  run(w, 2);
  assert.equal(w.ball.capturedBy, null);
  assert.equal(hits(w, 'wormhole_eject').length, 0);
});

function firstOpeningContact(charge) {
  const w = new World();
  w.plunger.charge = charge;
  const divider = table.walls.find(wall => wall.id === 'outlane-divider');
  let first;
  let cursor = 0;
  function observe() {
    while (cursor < w.events.length && !first) {
      const event = w.events[cursor++];
      if (['rollover', 'bumper', 'target', 'flipper'].includes(event.type) && event.phase !== 'exit') {
        first = event.entityId;
      }
      if (event.type === 'ball_save' || event.type === 'drain') first = 'lost';
    }
    if (!first && w.ball.x < divider.a.x && w.ball.z >= divider.a.z) first = 'outlane';
  }
  w.stepFixed({plungerReleased:true}, observe);
  for (let i = 0; i < 360 && !first; i++) w.stepFixed({}, observe);
  assert.ok(w.enteredField, 'launch must leave the shooter lane');
  assert.ok(first && first !== 'outlane' && first !== 'lost', 'no playable contact at charge ' + charge);
  return first;
}

test('unassisted 50–100% openings reach play before the left outlane or a save', () => {
  for (let percent = 50; percent <= 100; percent += 5) firstOpeningContact(percent / 100);
  // Keyboard charging advances in fixed ticks; also cover every attainable strength in this range.
  for (let tick = 24; tick <= 48; tick++) firstOpeningContact(tick / 48);
});

test('medium-strength skill shots can open through each of the three rollover lanes', () => {
  const contacts = [18, 22, 24].map(ticks => firstOpeningContact(ticks / 48));
  assert.deepEqual(new Set(contacts), new Set(table.lanes.map(l => l.id)));
});

test('lower guide diverts wall-hugging shots while angled entries can still reach kickback', () => {
  const divider = table.walls.find(wall => wall.id === 'outlane-divider');
  const outer = table.walls.find(wall => wall.id === 'left');
  for (const speed of [4, 10, 20, 30]) {
    const w = moving(outer.a.x + outer.radius + table.radius, 1.2, 0, speed);
    for (let i = 0; i < 90 && w.ball.x <= divider.a.x; i++) {
      w.stepFixed();
      assert.ok(w.ball.z < divider.a.z);
    }
    assert.ok(w.ball.x > divider.a.x);
    assert.ok(w.events.some(e => e.entityId === 'outlane-guide'));
  }
  const w = moving(-3.5, 3.35, -8, 9);
  w.game.shield = true;
  run(w, 55);
  assert.equal(hits(w, 'kickback').length, 1);
  assert.equal(w.game.ballNumber, 1);
});

function qualifyAndLock(w) {
  const ramp=table.ramp;
  place(w,ramp.x,ramp.entryZ+0.03,0,-27);
  for (let i=0;i<120 && !w.game.lockLit;i++) w.stepFixed();
  assert.ok(w.game.lockLit,'passing the ramp lights LOCK');
  place(w,table.lock.x,table.lock.z,0,-3);
  w.stepFixed();
}

test('three earned locks release the original balls in order and cost exactly one turn',()=>{
  const w=new World(), ids=[];
  for (let i=0;i<3;i++) {
    ids.push(w.ball.id);
    qualifyAndLock(w);
    assert.equal(w.game.ballsRemaining,3);
    assert.equal(w.game.lockLit,false);
    if (i<2) {
      assert.equal(w.game.lockedBalls,i+1);
      assert.ok(w.plunger.ready);
      assert.equal(w.balls.length,1);
    }
  }
  assert.deepEqual(w.balls.map(b=>b.id),ids);
  assert.equal(w.game.lockedBalls,0);
  assert.equal(w.game.multiball,true);
  for (const expected of [1,2,3]) {
    assert.equal(w.balls.filter(b=>!b.capturedBy).length,expected);
    run(w,10);
  }
  const before=w.game.score;
  w.emit('bumper',table.bumper.id);
  assert.equal(w.game.score-before,200);
  for (const b of w.balls.slice(1)) Object.assign(b,{x:0,z:table.drainZ+0.1,vx:0,vz:1});
  w.stepFixed();
  assert.equal(w.game.ballsRemaining,3);
  assert.equal(w.game.multiball,false);
  assert.equal(w.game.multiplier,1);
  assert.equal(hits(w,'multiball_drain').length,2);
  assert.equal(hits(w,'drain').length,0);
  place(w,0,table.drainZ+0.1,0,1);
  w.stepFixed();
  assert.equal(hits(w,'drain').length,1);
  assert.equal(w.game.ballsRemaining,2);
  assert.ok(w.plunger.ready);
});

test('equal mass balls separate, conserve momentum and retain 92% relative normal speed',()=>{
  const w=moving(0,2,8,1), a=w.ball, b=w.newBall();
  Object.assign(b,{x:0.5,z:2,vx:-4,vz:1});
  b.layer=1; w.ballContact(a,b);assert.equal(a.vx,8);
  b.layer=0; w.ballContact(a,b);
  assert.ok(Math.abs(b.x-a.x-2*table.radius)<1e-9);
  assert.ok(Math.abs(a.vx+b.vx-4)<1e-9);
  assert.ok(Math.abs(b.vx-a.vx-12*0.92)<1e-9);
  assert.deepEqual([a.vz,b.vz],[1,1]);
  w.ballContact(a,b);
  assert.equal(hits(w,'ball_ball').length,1);
  assert.equal(hits(w,'ball_ball')[0].meta.otherBallId,b.id);
});

test('trapped ball receives one gentle pulse then relocates and exits the wormhole',()=>{
  const w=moving(0,2);
  // Hold the fixture in place after each substep to simulate an immovable obstruction.
  run(w,240,{},()=>Object.assign(w.ball,{x:0,z:2,vx:0,vz:0}));
  assert.equal(hits(w,'stuck_nudge').length,1);
  assert.equal(hits(w,'stuck_rescue').length,0);
  while (w.time<6.1 && !w.ball.capturedBy) w.stepFixed({},()=>{
    if (!w.ball.capturedBy) Object.assign(w.ball,{x:0,z:2,vx:0,vz:0});
  });
  assert.equal(w.ball.capturedBy,table.hole.id);
  run(w,60);
  assert.equal(hits(w,'stuck_rescue').length,1);
  assert.equal(hits(w,'wormhole_eject').length,1);
  assert.equal(hits(w,'wormhole_enter').length,0);
  const parked=new World();run(parked,420);
  assert.equal(hits(parked,'stuck_nudge').length,0);
});

test('three-ball motion produces identical trajectories at 60 and 120 render frames per second',()=>{
  const replay=hz=>{
    const w=new World(),queue=new InputQueue();
    for(let i=0;i<3;i++) qualifyAndLock(w);
    for(let i=0;i<hz*4;i++) w.advanceFrame(1/hz,queue);
    return [w.balls,w.game.score,w.events];
  };
  assert.deepEqual(replay(60),replay(120));
});

test('a secondary ball bounces off the right rail independently of the lead ball',()=>{
  const w=moving(0,2), second=w.newBall();
  Object.assign(second,{x:4.50,z:0,vx:2,vz:0});
  w.balls.push(second);
  run(w,1);
  assert.ok(second.vx<0);
  assert.equal(w.ball.vx,0);
  assert.ok(hits(w,'wall').some(e=>e.entityId==='right' && e.ballId===second.id));
});
