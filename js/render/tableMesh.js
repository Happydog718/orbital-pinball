import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { table } from '../config/tableLayout.js';
import { rampFrame, rampLength } from '../physics/ramp.js';
const material = color => new T.MeshStandardMaterial({color, metalness: 0.25, roughness: 0.42});
function block(w,h,d,mat) { return new T.Mesh(new T.BoxGeometry(w,h,d),mat); }
function cylinder(radius,h,mat) { return new T.Mesh(new T.CylinderGeometry(radius,radius,h,40),mat); }
function rail(shape, mat, h) {
  const dx = shape.b.x-shape.a.x, dz = shape.b.z-shape.a.z;
  const group = new T.Group();
  const length = Math.hypot(dx,dz);
  const beam = block(length,h,shape.radius*2,mat);
  beam.position.x = length/2; group.add(beam);
  for (const x of [0,length]) {
    const cap = cylinder(shape.radius,h,mat); cap.position.x = x; group.add(cap);
  }
  group.rotation.y = -Math.atan2(dz,dx);
  group.position.set(shape.a.x,h/2,shape.a.z);
  return group;
}
// Print the orbital chart directly onto the playfield for offline rendering.
function deckPrint() {
  const c = document.createElement('canvas'); c.width=800; c.height=1440;
  const g = c.getContext('2d');
  const gradient = g.createLinearGradient(0,0,800,1440);
  gradient.addColorStop(0,'#142942'); gradient.addColorStop(0.55,'#122134');
  gradient.addColorStop(1,'#242638'); g.fillStyle=gradient; g.fillRect(0,0,c.width,c.height);
  g.strokeStyle='#23374a'; g.lineWidth=1;
  for(let x=0;x<800;x+=40) { g.beginPath(); g.moveTo(x,0); g.lineTo(x,1440); g.stroke(); }
  for(let y=0;y<1440;y+=40) { g.beginPath(); g.moveTo(0,y); g.lineTo(800,y); g.stroke(); }
  for(let i=0;i<480;i++){
    const x=(i*179+13)%800,y=(i*i*37+i*113)%1440;
    g.fillStyle=i%4?'#57768a':'#b0c9cb'; g.fillRect(x,y,i%5?1:3,i%5?1:3);
  }
  g.save(); g.translate(329,680); g.rotate(-0.47);
  for(const radius of [100,134,172,210]){
    g.beginPath(); g.ellipse(0,0,radius,radius*0.64,0,0,Math.PI*2);
    g.lineWidth=1.7; g.strokeStyle='#4b697b'; g.stroke();
  }
  const atmosphere=g.createRadialGradient(-26,-35,3,8,15,83);
  atmosphere.addColorStop(0,'#f5ce96'); atmosphere.addColorStop(0.54,'#cc865a');
  atmosphere.addColorStop(1,'#5b3543');
  g.fillStyle=atmosphere; g.beginPath(); g.arc(0,0,67,0,Math.PI*2); g.fill();
  g.save();g.clip();g.lineWidth=3;
  for(let i=-6;i<7;i++){
    g.beginPath(); g.moveTo(-72,i*13); g.bezierCurveTo(-43,i*13+12,13,i*13-16,72,i*13-4);
    g.strokeStyle=i%2?'#bc805c':'#d29b71';g.stroke();
  }
  g.restore();
  for(const [r,w,col] of [[112,7,'#d7ad81'],[123,2,'#f1d1aa']]){
    g.beginPath();g.ellipse(0,0,r,17,0,0,Math.PI);g.lineWidth=w;g.strokeStyle=col;g.stroke();
    g.beginPath();g.ellipse(0,0,r,17,0,Math.PI*1.72,Math.PI*2);g.stroke();
  }
  g.restore();
  function stencil(x,z,text,size,color) {
    g.fillStyle=color;g.font='bold '+size+'px monospace';g.textAlign='center';
    g.fillText(text,(x/table.width+0.5)*c.width,(z/table.length+0.5)*c.height);
  }
  stencil(table.lock.x,table.lock.z+0.89,'LOCK',17,'#e798d4');
  stencil(-0.9,2.7,'O R B I T A L',29,'#acb9b7');
  stencil(table.ramp.x,table.ramp.entryZ+0.78,'RAMP',14,'#81d0d7');
  stencil(table.fuel.x+0.55,table.fuel.z,'FUEL',13,'#87d6b3');
  for(const [i,l] of table.lanes.entries()) stencil(l.x,l.z+0.78,String(i+1),17,'#78bebc');
  for(let i=0;i<3;i++) stencil(table.ramp.x,table.ramp.entryZ+0.18+i*0.17,'⌃',19,'#68b8c1');
  for(let i=0;i<6;i++)stencil(table.fuel.x-0.23,table.fuel.z+(i-2.5)*0.17,'–',12,'#7fbaa5');
  for(const f of table.flippers) {
    for(let i=0;i<4;i++)stencil(f.a.x*0.42,f.a.z+0.55+i*0.34,f.a.x < 0 ? '╲' : '╱',21,'#bd825f');
  }
  const tex=new T.CanvasTexture(c); tex.colorSpace=T.SRGBColorSpace; return tex;
}
export function buildTable(scene, world) {
  const deck=block(table.width,0.28,table.length,material(0x294353));
  deck.position.y=-0.15; scene.add(deck);
  const print = new T.Mesh(new T.PlaneGeometry(table.width,table.length),
    new T.MeshBasicMaterial({map:deckPrint()}));
  print.rotation.x=-Math.PI/2; scene.add(print);
  const steel=material(0x81abb2), rubber=material(0xf3d6a2);
  steel.metalness=0.78; steel.roughness=0.27;
  // Bake immobile rails by material so every arch joint needn't draw separately.
  function batchRails(shapes, mat, height, lift, widthScale) {
    const geometries=[];
    for(const shape of shapes) {
      const group=rail({...shape,radius:shape.radius*widthScale},mat,height);
      group.position.y+=lift; group.updateMatrixWorld(true);
      for(const part of group.children) geometries.push(part.geometry.applyMatrix4(part.matrixWorld));
    }
    scene.add(new T.Mesh(mergeGeometries(geometries),mat));
    for(const geometry of geometries)geometry.dispose();
  }
  batchRails([...table.walls,...table.posts],steel,0.26,0,1);
  const neon=material(0x4fadb6);
  neon.emissive.setHex(0x48e2df); neon.emissiveIntensity=1.7;
  batchRails(table.walls,neon,0.02,0.261,0.30);
  const cabinet=block(table.width+0.36,0.62,table.length+0.4,material(0x233247));
  cabinet.position.y=-0.60; scene.add(cabinet);
  const foot=block(table.width+0.24,0.035,table.length+0.27,neon);
  foot.position.y=-0.46;scene.add(foot);
  scene.add(rail(table.gate,material(0x5cdbc2),0.12));
  const targets = table.targets.map(t => {
    const mesh = rail(t,material(0xffac53),0.46);
    scene.add(mesh); return mesh;
  });
  const bumperColors = [0x337ab7,0x29c9cd,0xff9145,0xf44947];
  const bumpers = table.bumpers.map(b => {
    const mesh = cylinder(b.radius,0.46,material(0x435568));
    mesh.position.set(b.x,0.23,b.z);
    const cap = cylinder(b.radius*0.82,0.12,material(bumperColors[0]));
    cap.position.y=0.25; mesh.add(cap);
    const ring = new T.Mesh(new T.TorusGeometry(b.radius*0.69,0.035,8,32),material(0x9ad3e1));
    ring.rotation.x = Math.PI/2; ring.position.y = 0.073; cap.add(ring);
    const center = new T.Mesh(new T.SphereGeometry(b.radius*0.42,24,12),steel);
    center.scale.y=0.48;
    center.position.y=0.29; mesh.add(center); scene.add(mesh);
    return cap;
  });
  const slings = table.slings.map(edges => edges.map((edge,index) => {
    const mesh = rail(edge,material(index ? 0x496773 : 0xe07c78),0.3);
    scene.add(mesh); return mesh;
  }));
  function lamp(x,z,radius,color) {
    const bulb = cylinder(radius,0.045,material(color));
    bulb.position.set(x,0.035,z); scene.add(bulb); return bulb;
  }
  const lanes = table.lanes.map(l=>lamp(l.x,l.z,l.radius*0.74,0x468e99));
  const fuel = Array.from({length:6},(_,i) =>
    lamp(table.fuel.x,table.fuel.z+(i-2.5)*0.17,0.076,0x43b997));
  const hole = lamp(table.hole.x,table.hole.z,table.hole.radius,0x9651d5);
  lamp(table.hole.x,table.hole.z,table.hole.radius*0.72,0x221436).position.y+=0.03;
  const lock = lamp(table.lock.x,table.lock.z,table.lock.radius,0x96419b);
  lamp(table.lock.x,table.lock.z,table.lock.radius*0.72,0x231426).position.y+=0.03;
  const lockLights = [-1,0,1].map(i=>lamp(table.lock.x+i*0.22,table.lock.z+0.57,0.076,0x69394e));
  const shield = rail(table.shield,material(0x60f9cc),0.08);
  scene.add(shield);
  // The transparent deck and both tubular rails sample the same path used by physics.
  const vertices=[], indices=[], rails=[[],[]];
  for(let i=0;i<=80;i++) {
    const f=rampFrame(rampLength*i/80);
    for(const [j,side] of [-1,1].entries()) {
      const offset=side*table.ramp.halfWidth;
      const x=f.x-f.tz*offset, z=f.z+f.tx*offset;
      vertices.push(x,f.height+0.025,z);
      rails[j].push(new T.Vector3(x,f.height+0.12,z));
    }
    const k=i*2;
    if(i) indices.push(k-2,k-1,k,k,k-1,k+1);
  }
  const surface=new T.BufferGeometry();
  surface.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  surface.setIndex(indices);surface.computeVertexNormals();
  scene.add(new T.Mesh(surface,new T.MeshStandardMaterial({color:0x73bcd0, emissive:0x194e63, roughness:0.15, metalness:0.32,
    transparent:true,opacity:0.3,depthWrite:false,side:T.DoubleSide})));
  for(const points of rails) scene.add(new T.Mesh(new T.TubeGeometry(
    new T.CatmullRomCurve3(points),80,0.035,6,false),neon));
  const paddles=world.flippers.map(f => {const mesh=rail(f,rubber,0.28); scene.add(mesh); return mesh;});
  const rampEntry = { id:table.ramp.id, x:table.ramp.x, z:table.ramp.entryZ };
  const missionLamps = [...table.targets,...table.bumpers,...table.lanes,table.hole,table.fuel,rampEntry].map(shape => {
    const x = shape.b ? (shape.a.x + shape.b.x)/2 : shape.x;
    const z = shape.b ? (shape.a.z + shape.b.z)/2 : shape.z;
    return {id:shape.id, bulb:lamp(x,z+(shape.radius || 0.16)+0.15,0.115,0x425962)};
  });
  const beacon=lamp(0,2.95,0.13,0xffbb6a);
  const spring=block(table.radius*2,0.27,0.6,material(0xe8a05a));
  scene.add(spring);
  const coilPath=[];
  for(let i=0;i<=72;i++){
    const angle=i*Math.PI/6;
    coilPath.push(new T.Vector3(Math.cos(angle)*0.14,Math.sin(angle)*0.14, i/72));
  }
  const coil=new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(coilPath),72,0.025,5,false),steel);
  scene.add(coil);
  const laneLight=new T.PointLight(0x53eadc,0,4.5);
  laneLight.position.set(table.lanes[1].x,1.15,table.lanes[1].z);scene.add(laneLight);
  const shieldLight=new T.PointLight(0x5cffc6,0,3.5);
  shieldLight.position.set(table.shield.a.x,0.7,table.shield.a.z);scene.add(shieldLight);
  return (w, flashes) => {
    const breath=0.8+0.2*Math.sin(w.time*3);
    laneLight.intensity=w.game.lanes.some(Boolean) ? 2.6*breath : 0;
    shieldLight.intensity=w.shieldActive ? 3*breath : 0;
    shield.children[0].material.emissive.setHex(0x42d9ae);
    shield.children[0].material.emissiveIntensity=1.8*breath;
    paddles.forEach((p,i)=>p.rotation.y=-w.flippers[i].angle);
    spring.position.set(table.spawn.x,0.135,table.spawn.z+table.radius+0.3+w.plunger.charge*0.4);
    coil.position.set(spring.position.x,0.16,spring.position.z+0.30);
    coil.scale.z=Math.max(0.03,table.drainZ-coil.position.z);
    const celebrating = w.time-w.game.promotionTime < 1.5;
    const pulse = 1.5 + Math.sin(w.time*8);
    beacon.material.emissive.setHex(w.nudge.tilted ? 0 : 0xffac54);
    beacon.material.emissiveIntensity=pulse;
    for(const {id,bulb} of missionLamps) {
      const lit = w.game.mission.guides(id) && !w.game.downTargets.has(id);
      bulb.material.emissive.setHex(w.nudge.tilted ? 0 : celebrating ? 0x88ffda : lit ? 0xffac54 : 0);
      bulb.material.emissiveIntensity = celebrating
        ? 1.6+1.5*Math.sin((w.time-w.game.promotionTime)*12-bulb.position.z*0.7) : pulse;
    }
    targets.forEach((mesh,i) => { mesh.visible=!w.game.downTargets.has(table.targets[i].id); });
    bumpers.forEach((cap,i) => {
      const id=table.bumpers[i].id;
      cap.material.color.setHex(bumperColors[w.game.level(id)]);
      const pulse=Math.max(0,(flashes.get(id) || 0)-w.time)/0.18;
      cap.material.emissive.copy(cap.material.color);
      cap.material.emissiveIntensity=0.5+3.0*pulse;
      cap.scale.setScalar(1+0.15*pulse);
    });
    slings.forEach(([face],i) => face.children[0].material.emissive.setHex(
      flashes.get(table.slings[i][0].id)>w.time ? 0xff6440 : 0));
    lanes.forEach((l,i)=>l.material.emissive.setHex(w.game.lanes[i] ||
      (w.time<w.game.laneFlashUntil && Math.floor(w.time*12)%2) ? 0x8fffe4 : 0));
    fuel.forEach((l,i)=>l.material.emissive.setHex(i<Math.ceil(w.game.fuel) ? 0x48e29a : 0));
    lock.material.emissive.setHex(w.game.lockLit && !w.nudge.tilted ? 0xff58cf : 0x482443);
    lock.material.emissiveIntensity=w.game.lockLit ? pulse : 0.5;
    lockLights.forEach((light,i)=>light.material.emissive.setHex(w.game.multiball || i<w.game.lockedBalls ? 0xff68bb : 0));
    const captured=w.balls.some(ball=>ball.capturedBy===table.hole.id);
    hole.material.emissive.setHex(captured ? 0xe5a3ff : 0x983aca);
    hole.material.emissiveIntensity=captured ? 2.6 : breath;
    shield.visible=w.shieldActive;
  };
}
