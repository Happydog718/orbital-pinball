import { nearest } from './vector.js';
// Resolve only inside the finite, round-ended collider. Surface motion is
// evaluated at the contact, including tangential slip on the rotating rubber.
export function collide(ball, shape, restitution, previousBall, kick = 0) {
  const c = shape.b ? nearest(ball, shape.a, shape.b) : shape;
  const dx = ball.x - c.x, dz = ball.z - c.z;
  const distance = Math.hypot(dx, dz), gap = ball.radius + shape.radius;
  if (distance >= gap) return;
  let nx = distance ? dx / distance : 0, nz = distance ? dz / distance : -1;
  const omega = shape.omega || 0;
  if (omega && c.t > 0 && c.t < 1) {
    const sign = Math.sign(omega);
    const frontX = -sign * Math.sin(shape.angle), frontZ = sign * Math.cos(shape.angle);
    const oldSide = sign * (-(previousBall.x - shape.a.x) * Math.sin(shape.previous)
                          + (previousBall.z - shape.a.z) * Math.cos(shape.previous));
    if (oldSide > 0 && nx * frontX + nz * frontZ < 0) {
      nx = frontX; nz = frontZ;
    }
  }
  ball.x = c.x + nx * gap;
  ball.z = c.z + nz * gap;
  const surfaceX = omega ? -omega * (c.z + nz * shape.radius - shape.a.z) : 0;
  const surfaceZ = omega ? omega * (c.x + nx * shape.radius - shape.a.x) : 0;
  const rvx = ball.vx - surfaceX, rvz = ball.vz - surfaceZ;
  const vn = rvx * nx + rvz * nz;
  if (vn >= 0) return;
  const impulse = Math.max(kick, -vn * restitution) - vn;
  const tangent = -rvx * nz + rvz * nx;
  const friction = Math.sign(tangent) * Math.min(Math.abs(tangent), impulse * 0.09);
  ball.vx += impulse * nx + friction * nz;
  ball.vz += impulse * nz - friction * nx;
  return { nx, nz, impactSpeed: -vn };
}

// Equal-mass spheres on the same play surface. Separate an overlap even when
// the two velocities are already separating; only approaching balls get an impulse.
export function collideBalls(a,b) {
  const dx=b.x-a.x, dz=b.z-a.z, gap=a.radius+b.radius;
  const distance=Math.hypot(dx,dz);
  if (distance>=gap) return;
  const relativeX=a.vx-b.vx, relativeZ=a.vz-b.vz;
  const relativeSpeed=Math.hypot(relativeX,relativeZ);
  const nx=distance ? dx/distance : relativeSpeed ? relativeX/relativeSpeed : 1;
  const nz=distance ? dz/distance : relativeSpeed ? relativeZ/relativeSpeed : 0;
  const overlap=(gap-distance)/2;
  a.x-=nx*overlap; a.z-=nz*overlap;
  b.x+=nx*overlap; b.z+=nz*overlap;
  const impactSpeed=relativeX*nx+relativeZ*nz;
  if (impactSpeed<=0) return;
  const impulse=impactSpeed*(1+0.92)/2;
  a.vx-=impulse*nx; a.vz-=impulse*nz;
  b.vx+=impulse*nx; b.vz+=impulse*nz;
  return {nx,nz,impactSpeed};
}
