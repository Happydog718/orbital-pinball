import { table, gravity } from '../config/tableLayout.js';
import { clamp } from './vector.js';
const r = table.ramp;
const straight = r.entryZ - r.turnZ;
const turnEnd = straight + Math.PI * r.bend;
export const rampLength = turnEnd + r.exitZ - r.turnZ;

// Arc-length coordinates follow the two straight rails and their semicircular bend.
export function rampFrame(s) {
  let x = r.x, z = r.entryZ - s, tx = 0, tz = -1;
  if (s > turnEnd) {
    x += 2 * r.bend; z = r.turnZ + s - turnEnd; tz = 1;
  } else if (s > straight) {
    const angle = (s - straight) / r.bend;
    x += r.bend * (1 - Math.cos(angle)); z = r.turnZ - r.bend * Math.sin(angle);
    tx = Math.sin(angle); tz = -Math.cos(angle);
  }
  const t = clamp(s / rampLength, 0, 1);
  const height = r.height * Math.sin(Math.PI * t);
  const slope = r.height * Math.PI / rampLength * Math.cos(Math.PI * t);
  return { x, z, tx, tz, height, slope };
}

export function enterRamp(b, prev) {
  if (prev.z < r.entryZ || b.z >= r.entryZ || b.vz >= 0) return false;
  const fraction = (r.entryZ - prev.z) / (b.z - prev.z);
  const offset = prev.x + fraction * (b.x - prev.x) - r.x;
  if (Math.abs(offset) > r.halfWidth - b.radius) return false;
  Object.assign(b, { layer:1, rampId:r.id, rampS:r.entryZ-b.z, rampT:0,
    rampOffset:offset, rampForward:-b.vz, rampSide:b.vx });
  return true;
}

export function stepRamp(b, dt, pushX, pushZ) {
  const f = rampFrame(b.rampS);
  b.rampForward += pushX*f.tx + pushZ*f.tz + (gravity*f.tz - r.climbGravity*f.slope)*dt;
  b.rampSide += -pushX*f.tz + pushZ*f.tx + gravity*f.tx*dt;
  b.rampS += b.rampForward*dt;
  b.rampOffset += b.rampSide*dt;
  const limit = r.halfWidth - b.radius;
  if (Math.abs(b.rampOffset) > limit) {
    b.rampOffset = clamp(b.rampOffset,-limit,limit);
    b.rampSide *= -0.45;
  }
  syncRampPose(b);
  if (b.rampS > 0 && b.rampS < rampLength) return;
  b.layer = 0; b.rampId = null; b.y = b.radius;
  return b.rampS <= 0 ? 'ramp_rollback' : 'ramp_exit';
}

export function syncRampPose(b) {
  const next = rampFrame(b.rampS);
  b.rampT = clamp(b.rampS/rampLength,0,1);
  b.x = next.x - next.tz*b.rampOffset; b.z = next.z + next.tx*b.rampOffset;
  b.y = b.radius + next.height;
  b.vx = next.tx*b.rampForward - next.tz*b.rampSide;
  b.vz = next.tz*b.rampForward + next.tx*b.rampSide;
}
