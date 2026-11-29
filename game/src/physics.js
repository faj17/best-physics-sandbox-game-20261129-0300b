// TUMBLEFORGE — rigid-body physics engine (custom, no library).
// Circles and boxes with gravity, SAT collision, impulse + friction, springs,
// pins, sleep and explosions. Fixed timestep, deterministic for a given input.

import { WORLD } from './config.js';

let nextId = 1;

export function makeBody(opts) {
  const b = {
    id: nextId++,
    type: opts.type,                 // 'circle' | 'box'
    x: opts.x, y: opts.y,
    vx: opts.vx ?? 0, vy: opts.vy ?? 0,
    angle: opts.angle ?? 0, angVel: opts.angVel ?? 0,
    r: opts.r ?? 0,                  // circle radius
    w: opts.w ?? 0, h: opts.h ?? 0,  // box half extents stored as full w/h
    material: opts.material ?? 'wood',
    density: opts.density,
    restitution: opts.restitution,
    friction: opts.friction,
    isStatic: !!opts.isStatic,
    pinned: false,                   // pinned bodies never move
    sleeping: false,
    sleepTimer: 0,
    label: opts.label ?? '',
    color: opts.color ?? null,
    trail: [],                       // recent positions for fast bodies
  };
  const area = b.type === 'circle' ? Math.PI * b.r * b.r : b.w * b.h;
  b.mass = b.isStatic ? Infinity : Math.max(1, area * b.density * 0.004);
  b.invMass = b.isStatic ? 0 : 1 / b.mass;
  b.inertia = b.isStatic ? Infinity
    : b.type === 'circle' ? 0.5 * b.mass * b.r * b.r
    : (b.mass * (b.w * b.w + b.h * b.h)) / 12;
  b.invInertia = b.isStatic ? 0 : 1 / b.inertia;
  return b;
}

export function boxVerts(b) {
  const c = Math.cos(b.angle), s = Math.sin(b.angle);
  const hw = b.w / 2, hh = b.h / 2;
  const pts = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
  return pts.map(([px, py]) => ({ x: b.x + px * c - py * s, y: b.y + px * s + py * c }));
}

function boxAxes(b) {
  const c = Math.cos(b.angle), s = Math.sin(b.angle);
  return [{ x: c, y: s }, { x: -s, y: c }];
}

function project(verts, ax) {
  let min = Infinity, max = -Infinity;
  for (const v of verts) {
    const d = v.x * ax.x + v.y * ax.y;
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return { min, max };
}

export class World {
  constructor() {
    this.bodies = [];
    this.springs = [];   // {a, b, ax, ay (local anchor on a), bx, by, rest, k, damping}
    this.pins = [];      // {body, x, y} world anchor points
    this.gravityScale = 1;
    this.time = 0;
    this.impacts = [];   // {x, y, strength} filled each step for sound/particles
    this.shake = 0;
  }

  add(body) {
    if (this.bodies.length >= WORLD.maxBodies) this.bodies.shift();
    this.bodies.push(body);
    return body;
  }

  remove(body) {
    const i = this.bodies.indexOf(body);
    if (i >= 0) this.bodies.splice(i, 1);
    this.springs = this.springs.filter(s => s.a !== body && s.b !== body);
    this.pins = this.pins.filter(p => p.body !== body);
    // Bodies that were resting on the removed one must wake and fall.
    for (const b of this.bodies) {
      if (Math.abs(b.x - body.x) < 120 && Math.abs(b.y - body.y) < 120) b.sleeping = false;
    }
  }

  // True when the point (x, y) rests on the ground plane or inside any body.
  supportsAt(x, y) {
    if (y >= WORLD.groundY - 2) return true;
    for (const b of this.bodies) {
      if (b.type === 'circle') {
        const dx = x - b.x, dy = y - b.y;
        if (dx * dx + dy * dy <= (b.r + 2) * (b.r + 2)) return true;
      } else {
        const c = Math.cos(-b.angle), s = Math.sin(-b.angle);
        const lx = (x - b.x) * c - (y - b.y) * s;
        const ly = (x - b.x) * s + (y - b.y) * c;
        if (Math.abs(lx) <= b.w / 2 + 2 && Math.abs(ly) <= b.h / 2 + 2) return true;
      }
    }
    return false;
  }

  // A sleeping body whose support is gone (erased, exploded, slid away) wakes.
  checkSleepSupport(b) {
    if (b.type === 'circle') {
      if (!this.supportsAt(b.x, b.y + b.r + 3)) { b.sleeping = false; b.sleepTimer = 0; }
    } else {
      const verts = boxVerts(b);
      let lowest = -Infinity, lx = 0;
      for (const v of verts) if (v.y > lowest) { lowest = v.y; lx = v.x; }
      if (!this.supportsAt(lx, lowest + 3)) { b.sleeping = false; b.sleepTimer = 0; }
    }
  }

  clearDynamic() {
    this.bodies = this.bodies.filter(b => b.isStatic);
    this.springs = [];
    this.pins = [];
  }

  bodyAt(x, y) {
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i];
      if (b.isStatic) continue;
      if (b.type === 'circle') {
        const dx = x - b.x, dy = y - b.y;
        if (dx * dx + dy * dy <= b.r * b.r) return b;
      } else {
        const c = Math.cos(-b.angle), s = Math.sin(-b.angle);
        const lx = (x - b.x) * c - (y - b.y) * s;
        const ly = (x - b.x) * s + (y - b.y) * c;
        if (Math.abs(lx) <= b.w / 2 && Math.abs(ly) <= b.h / 2) return b;
      }
    }
    return null;
  }

  explode(x, y, radius, power) {
    for (const b of this.bodies) {
      if (b.isStatic || b.pinned) continue;
      const dx = b.x - x, dy = b.y - y;
      const d = Math.hypot(dx, dy) || 1;
      if (d > radius + (b.type === 'circle' ? b.r : Math.max(b.w, b.h) / 2)) continue;
      const fall = 1 - d / (radius + 80);
      // Impulse scaled so a crate (~10 mass) leaves at a few hundred px/s, never tunnels.
      const imp = (power * fall) / b.mass * 3;
      b.vx += (dx / d) * imp;
      b.vy += (dy / d) * imp - imp * 0.3;
      b.angVel += (Math.random() - 0.5) * 6 * fall;
      b.sleeping = false;
    }
    this.shake = Math.min(18, this.shake + 12);
  }

  addSpring(a, b, rest, k = 0.12) {
    const s = { a, b, rest, k };
    this.springs.push(s);
    // A spring only pulls an awake body; wake both ends.
    a.sleeping = false;
    b.sleeping = false;
    return s;
  }

  pin(body, x, y) {
    body.pinned = true;
    body.vx = body.vy = body.angVel = 0;
    this.pins.push({ body, x, y });
  }

  unpin(body) {
    body.pinned = false;
    this.pins = this.pins.filter(p => p.body !== body);
  }

  step(dt) {
    this.time += dt;
    this.impacts.length = 0;
    const g = WORLD.gravity * this.gravityScale;

    for (const b of this.bodies) {
      if (b.isStatic || b.pinned || b.sleeping) continue;
      b.vy += g * dt;
      const drag = Math.max(0, 1 - WORLD.airDrag * dt);
      b.vx *= drag;
      b.vy *= drag;
      b.angVel *= Math.max(0, 1 - WORLD.angularDrag * dt);
    }

    // Springs as soft constraints (a few relaxation passes).
    for (let iter = 0; iter < 3; iter++) {
      for (const s of this.springs) {
        const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y;
        const d = Math.hypot(dx, dy) || 0.0001;
        const diff = (d - s.rest) / d;
        const w1 = s.a.invMass, w2 = s.b.invMass;
        const sum = w1 + w2;
        if (sum === 0) continue;
        const f = diff * s.k;
        s.a.x += dx * f * (w1 / sum);
        s.a.y += dy * f * (w1 / sum);
        s.b.x -= dx * f * (w2 / sum);
        s.b.y -= dy * f * (w2 / sum);
      }
    }

    for (const b of this.bodies) {
      if (b.isStatic || b.pinned || b.sleeping) continue;
      // Speed cap: nothing tunnels through the floor, however hard it is hit.
      const sp = Math.hypot(b.vx, b.vy);
      if (sp > 1400) { b.vx *= 1400 / sp; b.vy *= 1400 / sp; }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.angle += b.angVel * dt;
    }

    // Collisions, several solver passes for stable stacks.
    for (let iter = 0; iter < WORLD.solverIterations; iter++) {
      this.collideAll();
    }

    // Ground + walls as static planes.
    for (const b of this.bodies) {
      if (b.isStatic || b.pinned) continue;
      this.constrainBounds(b);
    }

    // Sleep: calm bodies freeze so towers stay put.
    for (const b of this.bodies) {
      if (b.isStatic || b.pinned) continue;
      if (b.sleeping) {
        // A body whose support vanished must wake up and fall.
        this.checkSleepSupport(b);
        continue;
      }
      const speed = Math.hypot(b.vx, b.vy);
      if (speed < WORLD.sleepSpeed && Math.abs(b.angVel) < 0.15) {
        b.sleepTimer += dt;
        if (b.sleepTimer > WORLD.sleepTime) {
          b.sleeping = true;
          b.vx = b.vy = b.angVel = 0;
        }
      } else {
        b.sleepTimer = 0;
      }
      // Motion trails for fast balls (rendering only).
      if (b.type === 'circle' && speed > 320) {
        b.trail.push({ x: b.x, y: b.y });
        if (b.trail.length > 14) b.trail.shift();
      } else if (b.trail.length) {
        b.trail.shift();
      }
    }
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 30);
  }

  constrainBounds(b) {
    const floor = WORLD.groundY;
    if (b.type === 'circle') {
      if (b.y + b.r > floor) {
        b.y = floor - b.r;
        if (b.vy > 0) { this.noteImpact(b.x, floor, Math.abs(b.vy)); b.vy = -b.vy * b.restitution; }
        b.vx *= 1 - b.friction * 0.2;
        b.angVel *= 0.98;
      }
      if (b.x - b.r < 0) { b.x = b.r; b.vx = Math.abs(b.vx) * b.restitution; }
      if (b.x + b.r > WORLD.width) { b.x = WORLD.width - b.r; b.vx = -Math.abs(b.vx) * b.restitution; }
      if (b.y - b.r < 0) { b.y = b.r; b.vy = Math.abs(b.vy) * b.restitution; }
    } else {
      const verts = boxVerts(b);
      let lowest = -Infinity;
      for (const v of verts) lowest = Math.max(lowest, v.y);
      if (lowest > floor) {
        const dy = lowest - floor;
        b.y -= dy;
        if (b.vy > 0) { this.noteImpact(b.x, floor, Math.abs(b.vy)); b.vy = -b.vy * b.restitution; }
        b.vx *= 1 - b.friction * 0.2;
        b.angVel *= 0.9;
      }
      let minX = Infinity, maxX = -Infinity;
      for (const v of verts) { minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x); }
      if (minX < 0) b.x -= minX;
      if (maxX > WORLD.width) b.x -= (maxX - WORLD.width);
    }
  }

  noteImpact(x, y, speed) {
    if (speed > 140) this.impacts.push({ x, y, strength: Math.min(1, speed / 900) });
  }

  collideAll() {
    const list = this.bodies;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        if (a.isStatic && b.isStatic) continue;
        if (a.pinned && b.pinned) continue;
        this.collidePair(a, b);
      }
    }
  }

  collidePair(a, b) {
    if (a.type === 'circle' && b.type === 'circle') return this.circleCircle(a, b);
    if (a.type === 'box' && b.type === 'box') return this.boxBox(a, b);
    const circle = a.type === 'circle' ? a : b;
    const box = a.type === 'box' ? a : b;
    return this.circleBox(circle, box);
  }

  // Impulse at a contact point, with restitution and Coulomb friction.
  // `correct` applies the positional (Baumgarte-style) correction as well;
  // a second contact point of the same pair resolves velocity only, so the
  // pair is not pushed apart twice.
  resolve(a, b, nx, ny, pen, px, py, correct = true) {
    const ra = { x: px - a.x, y: py - a.y };
    const rb = { x: px - b.x, y: py - b.y };
    const rvx = (b.vx + -b.angVel * rb.y) - (a.vx + -a.angVel * ra.y);
    const rvy = (b.vy + b.angVel * rb.x) - (a.vy + a.angVel * ra.x);
    const vn = rvx * nx + rvy * ny;
    // Positional correction (split by inverse mass, slop 0.1px, full strength).
    const totalInv = a.invMass + b.invMass;
    if (totalInv === 0) return;
    if (correct) {
      const corr = Math.max(pen - 0.1, 0) / totalInv;
      a.x -= nx * corr * a.invMass;
      a.y -= ny * corr * a.invMass;
      b.x += nx * corr * b.invMass;
      b.y += ny * corr * b.invMass;
    }
    if (vn > 0) return; // separating
    // Restitution only for a real impact: settling contacts must not bounce.
    const e = Math.abs(vn) > 80 ? Math.min(a.restitution, b.restitution) : 0;
    const raCn = ra.x * ny - ra.y * nx;
    const rbCn = rb.x * ny - rb.y * nx;
    const kn = totalInv + raCn * raCn * a.invInertia + rbCn * rbCn * b.invInertia;
    let jn = -(1 + e) * vn / kn;
    const jx = jn * nx, jy = jn * ny;
    this.applyImpulse(a, -jx, -jy, ra);
    this.applyImpulse(b, jx, jy, rb);
    // Friction.
    const tx = -ny, ty = nx;
    const vt = rvx * tx + rvy * ty;
    const mu = Math.sqrt(a.friction * b.friction);
    const raCt = ra.x * ty - ra.y * tx;
    const rbCt = rb.x * ty - rb.y * tx;
    const kt = totalInv + raCt * raCt * a.invInertia + rbCt * rbCt * b.invInertia;
    let jt = -vt / kt;
    jt = Math.max(-jn * mu, Math.min(jn * mu, jt));
    this.applyImpulse(a, -jt * tx, -jt * ty, ra);
    this.applyImpulse(b, jt * tx, jt * ty, rb);
    const impact = Math.abs(vn);
    if (impact > 160) this.noteImpact(px, py, impact);
    // A gentle resting contact must not wake a sleeping body: waking on every
    // touch makes a tall stack jitter itself apart as bodies doze and wake.
    // Only a real hit wakes it; loss of support is caught by the step's check.
    if (impact > 60) {
      if (a.sleeping) a.sleeping = false;
      if (b.sleeping) b.sleeping = false;
    }
  }

  applyImpulse(b, jx, jy, r) {
    if (b.invMass === 0) return;
    b.vx += jx * b.invMass;
    b.vy += jy * b.invMass;
    b.angVel += b.invInertia * (r.x * jy - r.y * jx);
  }

  circleCircle(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const dist = Math.hypot(dx, dy);
    const pen = a.r + b.r - dist;
    if (pen <= 0) return;
    const nx = dist > 0.001 ? dx / dist : 1;
    const ny = dist > 0.001 ? dy / dist : 0;
    this.resolve(a, b, nx, ny, pen, a.x + nx * a.r, a.y + ny * a.r);
  }

  circleBox(circle, box) {
    const c = Math.cos(-box.angle), s = Math.sin(-box.angle);
    const dx = circle.x - box.x, dy = circle.y - box.y;
    const lx = dx * c - dy * s;
    const ly = dx * s + dy * c;
    const hw = box.w / 2, hh = box.h / 2;
    const cx = Math.max(-hw, Math.min(hw, lx));
    const cy = Math.max(-hh, Math.min(hh, ly));
    const ddx = lx - cx, ddy = ly - cy;
    const distSq = ddx * ddx + ddy * ddy;
    if (distSq > circle.r * circle.r) return;
    // Normal points from the circle toward the box (resolve's a -> b direction).
    const wc = Math.cos(box.angle), ws = Math.sin(box.angle);
    let nx, ny, pen, px, py;
    if (distSq > 0.0001) {
      const d = Math.sqrt(distSq);
      // Closest point on the box, in world coordinates.
      px = box.x + cx * wc - cy * ws;
      py = box.y + cx * ws + cy * wc;
      nx = (px - circle.x) / d;
      ny = (py - circle.y) / d;
      pen = circle.r - d;
    } else {
      // Circle centre inside the box: push out along the smallest axis.
      const ox = hw - Math.abs(lx), oy = hh - Math.abs(ly);
      if (ox < oy) { nx = (lx > 0 ? -1 : 1) * wc; ny = (lx > 0 ? -1 : 1) * ws; pen = ox + circle.r; }
      else { nx = (ly > 0 ? 1 : -1) * ws; ny = (ly > 0 ? -1 : 1) * wc; pen = oy + circle.r; }
      px = circle.x; py = circle.y;
    }
    this.resolve(circle, box, nx, ny, pen, px, py);
  }

  boxBox(a, b) {
    const vertsA = boxVerts(a), vertsB = boxVerts(b);
    const axes = [...boxAxes(a), ...boxAxes(b)];
    let minOverlap = Infinity, minAxis = null;
    for (const ax of axes) {
      const pa = project(vertsA, ax), pb = project(vertsB, ax);
      const overlap = Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min);
      if (overlap <= 0) return;
      if (overlap < minOverlap) { minOverlap = overlap; minAxis = ax; }
    }
    // Normal must point from a to b.
    let nx = minAxis.x, ny = minAxis.y;
    const dx = b.x - a.x, dy = b.y - a.y;
    if (dx * nx + dy * ny < 0) { nx = -nx; ny = -ny; }
    // Contact point: average of the vertices of each box that lie inside the other,
    // plus the points where the two boxes' edges cross. Edge crossings matter most:
    // a wide plank resting on crates touches them along its bottom edge, and no
    // vertex of either body is inside the other there — without the crossings the
    // contact would land at the bodies' midpoint and lever the stack apart.
    const inside = [];
    const inBox = (p, box) => {
      const cc = Math.cos(-box.angle), ss = Math.sin(-box.angle);
      const lx = (p.x - box.x) * cc - (p.y - box.y) * ss;
      const ly = (p.x - box.x) * ss + (p.y - box.y) * cc;
      return Math.abs(lx) <= box.w / 2 + 1 && Math.abs(ly) <= box.h / 2 + 1;
    };
    for (const v of vertsA) if (inBox(v, b)) inside.push(v);
    for (const v of vertsB) if (inBox(v, a)) inside.push(v);
    const segHit = (p1, p2, p3, p4) => {
      const d = (p2.x - p1.x) * (p4.y - p3.y) - (p2.y - p1.y) * (p4.x - p3.x);
      if (Math.abs(d) < 1e-9) return null;
      const t = ((p3.x - p1.x) * (p4.y - p3.y) - (p3.y - p1.y) * (p4.x - p3.x)) / d;
      const u = ((p3.x - p1.x) * (p2.y - p1.y) - (p3.y - p1.y) * (p2.x - p1.x)) / d;
      if (t < 0 || t > 1 || u < 0 || u > 1) return null;
      return { x: p1.x + t * (p2.x - p1.x), y: p1.y + t * (p2.y - p1.y) };
    };
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        const hit = segHit(vertsA[i], vertsA[(i + 1) % 4], vertsB[j], vertsB[(j + 1) % 4]);
        if (hit) inside.push(hit);
      }
    }
    let px, py;
    if (inside.length) {
      // Two contact points, at the ends of the contact face: a single point in
      // the middle cannot resist rotation, so a tall stack slowly leans and
      // walks. The first point also does the positional correction.
      const tx = -ny, ty = nx;
      let pMin = inside[0], pMax = inside[0];
      let dMin = Infinity, dMax = -Infinity;
      for (const p of inside) {
        const d = p.x * tx + p.y * ty;
        if (d < dMin) { dMin = d; pMin = p; }
        if (d > dMax) { dMax = d; pMax = p; }
      }
      if (dMax - dMin > 6) {
        this.resolve(a, b, nx, ny, minOverlap, pMin.x, pMin.y, true);
        this.resolve(a, b, nx, ny, minOverlap, pMax.x, pMax.y, false);
        return;
      }
      px = inside.reduce((s, v) => s + v.x, 0) / inside.length;
      py = inside.reduce((s, v) => s + v.y, 0) / inside.length;
    } else {
      px = (a.x + b.x) / 2;
      py = (a.y + b.y) / 2;
    }
    this.resolve(a, b, nx, ny, minOverlap, px, py);
  }
}
