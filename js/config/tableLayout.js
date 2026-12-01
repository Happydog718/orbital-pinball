export const FIXED_DT = 1 / 60;
export const SUBSTEPS = 16;
export const SUB_DT = FIXED_DT / SUBSTEPS;
export const gravity = 14;
export const maxSpeed = 42;
export const maxOmega = 22;
const point = (x, z) => ({ x, z });
const wall = (id, a, b, radius = 0.055) => ({ id, a, b, radius });
const left = point(-1.95, 6.45);
const right = point(1.95, 6.45);
const arch = Array.from({ length: 49 }, (_, i) => {
  const angle = Math.PI * i / 48;
  return point(4.85 * Math.cos(angle), -7.25 - 1.6 * Math.sin(angle));
});
// A continuous left boundary turns orbit shots inward, then leaves a side
// entrance for angled outlane shots. The long lower face guides kickbacks
// upward past the sling instead of reflecting them down the outlane.
const leftBoundary = [
  arch.at(-1), point(-3.85, -5.3), point(-4.85, -4.5),
  point(-4.85, 1.95), point(-4.34, 2.60), point(-4.85, 5.80), point(-4.85, 9)
];
const leftRails = ['arch-guide', 'arch-guide-return', 'left', 'outlane-guide',
  'outlane-guide-return', 'left-lower'].map((id, i) => wall(id, leftBoundary[i], leftBoundary[i + 1]));
const dividerTop = point(4.1, -6.3);
const gate = wall('gate', dividerTop, point(4.85, -6.8), 0.035);
const dx = gate.b.x - gate.a.x;
const dz = gate.b.z - gate.a.z;
const length = Math.hypot(dx, dz);
gate.normal = point(dz / length, -dx / length);

export const table = {
  width: 10, length: 18, radius: 0.28, drainZ: 8.95,
  spawn: point(4.48, 7.4),
  gate,
  walls: [
    ...leftRails,
    wall('right', arch[0], point(4.85, 9)),
    wall('divider', dividerTop, point(4.1, 9)),
    wall('left-guide', point(-3.78, 4.77862), left, 0.18),
    wall('outlane-divider', point(-3.78,4.77862), point(-3.78,6.92),0.10),
    wall('right-guide', point(3.865, 4.35398), right, 0.18),
    ...arch.slice(1).map((p, i) => wall('arch-' + i, arch[i], p))
  ],
  flippers: [
    { id: 'leftFlipper', a: left, rest: 0.48, raised: -0.52 },
    { id: 'rightFlipper', a: right, rest: Math.PI - 0.48, raised: Math.PI + 0.52 }
  ].map(f => ({ ...f, length: 1.45, radius: 0.18 })),
  bumpers: [
    point(0.55, -3.8), point(-0.82, -4.94), point(-2.19, -3.8), point(-0.82, -2.66)
  ].map((p, i) => ({ ...p, id: 'bumper_' + (i + 1), radius: i ? 0.53 : 0.68, kick: 16 })),
  targets: [
    wall('target_1', point(-3.2, -1.55), point(-2.2, -1.98), 0.16),
    wall('target_2', point(-3.69, -0.48), point(-3.33, -1.14), 0.13),
    wall('target_3', point(-3.89, 0.53), point(-3.81, -0.14), 0.13)
  ],
  lanes: [-2.6, -1.3, 0].map((x,i) => ({ id: 'lane_' + i, x, z: -6.55, radius: 0.46 })),
  posts: [-3.25,-1.95,-0.65,0.65].map((x,i) =>
    wall('post_' + i, point(x,-6.9), point(x,-6.27), 0.075)),
  slings: [
    [point(-3.2,2.7), point(-2.16,4.65), point(-3.18,3.55)],
    [point(2.32,2.65), point(1.73,4.55), point(2.54,3.25)]
  ].map(([a,b,c],i) => [
    wall('sling_' + i,a,b,0.085), wall('sling_back_' + i,b,c,0.085),
    wall('sling_base_' + i,c,a,0.085)
  ]),
  fuel: { id:'fuel', x:-3.74, z:1.88, radius:0.54 },
  lock: { id:'lock', x:-1.58, z:0.32, radius:0.46 },
  hole: { id:'wormhole', x:0.24, z:0.12, radius:0.52, maxSpeed:14, ejectVx:-11, ejectVz:-16 },
  shield: wall('kickback', point(-4.8,6.85), point(-3.78,6.85),0.05),
  ramp: { id:'hyperspace', x:1.83, entryZ:1.8, turnZ:-2.55, bend:0.73,
          exitZ:3.03, halfWidth:0.46, height:1.65, climbGravity:32 }
};
// Phase 1 callers address the first bumper and target directly.
table.bumper = table.bumpers[0];
table.target = table.targets[0];
