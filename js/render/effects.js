import * as T from 'three';

const CAPACITY = 120;
const sparkColors = { bumper: 0x72f7ff, slingshot: 0xff7455, target: 0xffbe68 };

export function buildEffects(scene) {
  const positions = new Float32Array(CAPACITY * 3);
  const colors = new Float32Array(CAPACITY * 3);
  const velocities = new Float32Array(CAPACITY * 3);
  const life = new Float32Array(CAPACITY);
  const geometry = new T.BufferGeometry();
  const position = new T.BufferAttribute(positions, 3).setUsage(T.DynamicDrawUsage);
  const color = new T.BufferAttribute(colors, 3).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('position', position);
  geometry.setAttribute('color', color);
  const sparks = new T.Points(geometry, new T.PointsMaterial({
    size: 0.09, vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false
  }));
  sparks.frustumCulled = false;
  scene.add(sparks);
  const light = new T.PointLight(0x72f7ff, 0, 4);
  scene.add(light);
  const tint = new T.Color();
  let cursor = 0, shake = 0;

  function burst(event, colorHex, radius) {
    tint.setHex(colorHex);
    const x = event.x - event.nx * radius, z = event.z - event.nz * radius;
    for (let k = 0; k < 10; k++) {
      const i = cursor, j = i * 3;
      cursor = (cursor + 1) % CAPACITY;
      const angle = Math.random() * 2 * Math.PI;
      const speed = 1 + Math.random() * 3;
      positions.set([x, 0.3, z], j);
      velocities.set([Math.cos(angle) * speed, speed, Math.sin(angle) * speed], j);
      life[i] = 0.18 + Math.random() * 0.19;
      color.setXYZ(i, tint.r * 4, tint.g * 4, tint.b * 4);
    }
    light.position.set(x, 0.9, z);
    light.color.copy(tint);
    light.intensity = 7;
  }

  return {
    reset() {
      life.fill(0); colors.fill(0); color.needsUpdate = true;
      light.intensity = shake = 0;
    },
    update(world, dt) {
      for (const event of world.events) {
        if (sparkColors[event.type]) burst(event, sparkColors[event.type], world.ball.radius);
        if (['nudge', 'tilt_warning', 'tilt'].includes(event.type) || event.impactSpeed > 13) shake = 0.042;
      }
      let visible = false;
      const fade = Math.exp(-dt * 5);
      for (let i = 0; i < CAPACITY; i++) {
        if (life[i] <= 0) continue;
        const j = i * 3;
        life[i] -= dt;
        velocities[j + 1] -= 9 * dt;
        for (let axis = 0; axis < 3; axis++) {
          positions[j + axis] += velocities[j + axis] * dt;
          colors[j + axis] *= life[i] > 0 ? fade : 0;
        }
        visible = true;
      }
      sparks.visible = visible;
      if (visible) { position.needsUpdate = true; color.needsUpdate = true; }
      light.intensity *= Math.exp(-dt * 16);
      shake *= Math.exp(-dt * 17);
      return shake;
    }
  };
}
