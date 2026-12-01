import * as T from 'three';
import { table } from '../config/tableLayout.js';

export function buildBall(scene) {
  const mesh = new T.Mesh(new T.SphereGeometry(table.radius, 32, 20),
    new T.MeshStandardMaterial({ color: 0xffffff, metalness: 0.97, roughness: 0.1, envMapIntensity: 1.6 }));
  scene.add(mesh);
  const count = 10;
  const path = Array.from({ length: count }, () => new T.Vector3());
  const positions = new T.BufferAttribute(new Float32Array(count * 6), 3);
  const geometry = new T.BufferGeometry();
  const indices = [];
  for (let i = 2; i < count * 2; i += 2) indices.push(i-2, i-1, i, i, i-1, i+1);
  geometry.setAttribute('position', positions);
  geometry.setIndex(indices);
  const ribbon = new T.Mesh(geometry, new T.MeshBasicMaterial({ color: 0x68e8ff,
    transparent: true, opacity: 0.32, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending }));
  ribbon.frustumCulled = false;
  scene.add(ribbon);
  let previousBall, length = 0;
  return ball => {
    if (!ball) {
      mesh.visible = ribbon.visible = false;
      previousBall = null;
      return;
    }
    mesh.visible = ball.active;
    mesh.position.set(ball.x, ball.y, ball.z);
    ribbon.visible = ball.active && !ball.capturedBy && Math.hypot(ball.vx, ball.vz) > 12;
    if (previousBall !== ball || !ribbon.visible || path[0].distanceTo(mesh.position) > 2) length = 0;
    previousBall = ball;
    if (!ribbon.visible) return;
    if (!length || path[0].distanceToSquared(mesh.position) > 0.003) {
      path.unshift(path.pop().copy(mesh.position));
      length = Math.min(count, length + 1);
    }
    for (let i = 0; i < length; i++) {
      const p = path[i], next = path[Math.min(i+1,length-1)], previous = path[Math.max(0,i-1)];
      const dx = next.x-previous.x, dz = next.z-previous.z;
      const width = 0.11 * (1-i/length) / (Math.hypot(dx,dz) || 1);
      positions.setXYZ(i*2, p.x+dz*width, p.y, p.z-dx*width);
      positions.setXYZ(i*2+1, p.x-dz*width, p.y, p.z+dx*width);
    }
    positions.needsUpdate = true;
    geometry.setDrawRange(0, Math.max(0,length-1)*6);
  };
}
