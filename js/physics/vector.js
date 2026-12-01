export function clamp(value, lo, hi) { return Math.max(lo, Math.min(hi, value)); }
export function nearest(p, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const t = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
  return { x: a.x + dx * t, z: a.z + dz * t, t };
}
