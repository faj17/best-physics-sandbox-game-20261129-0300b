// TUMBLEFORGE — scene builders: the three challenges, free play, and the
// deterministic demo scenes the screenshots are taken from.
// One clear job: given a World, fill it with bodies for a named scene.

import { makeBody } from './physics.js';
import { MATERIALS, WORLD } from './config.js';
import { makeRng, range } from './rng.js';

function ground(world) {
  world.add(makeBody({
    type: 'box', x: WORLD.width / 2, y: WORLD.groundY + 40,
    w: WORLD.width + 200, h: 80, material: 'stone',
    density: 1, restitution: 0.1, friction: 0.9, isStatic: true, label: 'ground',
  }));
}

function platform(world, x, y, w, h = 22) {
  return world.add(makeBody({
    type: 'box', x, y, w, h, material: 'steel',
    density: 1, restitution: 0.1, friction: 0.7, isStatic: true, label: 'platform',
  }));
}

function crate(world, x, y, size = 54, material = 'wood', angle = 0) {
  const m = MATERIALS[material];
  return world.add(makeBody({
    type: 'box', x, y, w: size, h: size, material,
    density: m.density, restitution: m.restitution, friction: m.friction, angle,
  }));
}

function ball(world, x, y, r, material = 'rubber') {
  const m = MATERIALS[material];
  return world.add(makeBody({
    type: 'circle', x, y, r, material,
    density: m.density, restitution: m.restitution, friction: m.friction,
  }));
}

function plank(world, x, y, len, angle = 0, material = 'wood') {
  const m = MATERIALS[material];
  return world.add(makeBody({
    type: 'box', x, y, w: len, h: 14, material,
    density: m.density, restitution: m.restitution, friction: m.friction, angle,
  }));
}

// A Jenga-style tower with a golden crown block on top. Returns the crown.
// Every layer starts exactly touching the one below (54 crate, 68 with a plank
// floor), and the whole tower starts asleep: it is built at rest, as a real
// tower is, and only wakes when the player disturbs it — a tall stack left
// to settle itself walks apart on solver noise.
export function buildTower(world, seed = 7) {
  ground(world);
  const rng = makeRng(seed);
  const cx = 640;
  const rowMat = ['wood', 'wood', 'stone', 'wood', 'glass', 'wood', 'wood', 'stone', 'wood'];
  let y = WORLD.groundY - 27; // centre of the bottom crate row
  let lastY = y;
  const rows = 9;
  for (let row = 0; row < rows; row++) {
    for (let i = 0; i < 3; i++) {
      const x = cx + (i - 1) * 58 + range(rng, -1.5, 1.5);
      crate(world, x, y, 54, rowMat[row], range(rng, -0.015, 0.015));
    }
    lastY = y;
    if ((row === 2 || row === 5) && row < rows - 1) {
      plank(world, cx, y - 34, 190, 0);
      y -= 68;
    } else {
      y -= 54;
    }
  }
  const crown = crate(world, cx, lastY - 53, 52, 'gold');
  crown.label = 'crown';
  // A couple of loose balls waiting to be flung.
  ball(world, 180, WORLD.groundY - 26, 26);
  ball(world, 1100, WORLD.groundY - 26, 26, 'steel');
  sleepAll(world);
  return { crown };
}

// Freeze a freshly built scene at rest. Bodies wake on a real hit, on losing
// their support, on being grabbed, or on an explosion.
export function sleepAll(world) {
  for (const b of world.bodies) {
    if (!b.isStatic) { b.sleeping = true; b.sleepTimer = 0; b.vx = b.vy = b.angVel = 0; }
  }
}

// Two cliffs with a chasm between them; the ball must cross to the green pad.
export function buildBridge(world, seed = 11) {
  ground(world);
  // Chasm: carve visually by placing two static platforms over a pit.
  platform(world, 300, 560, 420);
  platform(world, 980, 560, 420);
  // A few starter planks on the left cliff.
  plank(world, 260, 520, 150, -0.1);
  plank(world, 330, 500, 150, 0.08);
  plank(world, 200, 540, 120, 0.15);
  ball(world, 300, 500, 26, 'steel');
  const target = { x: 980, y: 512, r: 46 };
  return { target };
}

// A firing range: golden ring on a stand, wind flag, a crate ready to launch.
export function buildBullseye(world, seed = 5) {
  ground(world);
  const rng = makeRng(seed);
  // A small pyramid to smash through on the way to the ring.
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 3 - row; i++) {
      crate(world, 900 + (i - (2 - row) / 2) * 58, WORLD.groundY - 27 - row * 56, 54, 'wood', range(rng, -0.02, 0.02));
    }
  }
  const target = { x: 1060, y: 300, r: 62 };
  crate(world, 180, WORLD.groundY - 27, 54, 'gold');
  ball(world, 120, WORLD.groundY - 26, 24);
  return { target };
}

export function buildFreeplay(world, seed = 3) {
  ground(world);
  const rng = makeRng(seed);
  for (let i = 0; i < 6; i++) {
    crate(world, 480 + i * 60, WORLD.groundY - 27 - (i % 2) * 56, 54, i % 2 ? 'stone' : 'wood');
  }
  plank(world, 640, WORLD.groundY - 140, 260, 0.06);
  ball(world, 200, WORLD.groundY - 26, 26);
  ball(world, 1080, WORLD.groundY - 26, 26, 'steel');
  return {};
}

// --- Deterministic demo scenes for screenshots (built, then stepped N frames) ---

export function demoCollapse(world) {
  // Assumes the tower scene is already built: wake the whole tower, then a
  // bomb at the tower's foot. Everything must be awake or the top would hang
  // in the air while the bottom flies out.
  const crown = world.bodies.find(b => b.label === 'crown');
  for (const b of world.bodies) { b.sleeping = false; b.sleepTimer = 0; }
  world.explode(560, WORLD.groundY - 60, 260, 2600);
  return { crown };
}

export function demoBridgeBuilt(world) {
  // Assumes the bridge scene is already built: planks laid, ball rolling over.
  const target = { x: 980, y: 512, r: 46 };
  const p1 = plank(world, 560, 556, 200, 0.02);
  const p2 = plank(world, 740, 556, 200, -0.02);
  world.pin(p1, 480, 556);
  world.pin(p2, 820, 556);
  const b = ball(world, 620, 510, 26, 'steel');
  b.vx = 260; b.vy = 0;
  return { target };
}

export function demoBullseyeHit(world) {
  // Assumes the bullseye scene is already built: crate flying into the ring.
  const target = { x: 1060, y: 300, r: 62 };
  const c = crate(world, 900, 260, 54, 'gold');
  c.vx = 420; c.vy = -260; c.angVel = 3;
  world.explode(900, 620, 200, 1200);
  return { target };
}

export { ground, platform, crate, ball, plank };
