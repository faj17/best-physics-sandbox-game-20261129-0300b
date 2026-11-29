// TUMBLEFORGE — game controller: loop, tools, challenges, scoring, shot mode.
// One clear job: wire the engine, the renderer, the input and the DOM together.

import { World, makeBody } from './physics.js';
import { MATERIALS, WORLD, TOOLS, CHALLENGES, SCORE } from './config.js';
import { drawWorld, makeParticles } from './render.js';
import { makeAudio } from './audio.js';
import { attachInput } from './input.js';
import * as scenes from './scenes.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = WORLD.width;
canvas.height = WORLD.height;

const audio = makeAudio();
const particles = makeParticles();

const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');
const seed = Number(params.get('seed') || 1);

const state = {
  tool: 'grab',
  challengeId: 'tower',
  score: 0,
  paused: false,
  slowmo: false,
  timeScale: 1,
  gravity: 1,
  aim: null,
  plankGhost: null,
  banner: null,
  bannerSub: null,
  bannerAge: 0,
  caption: null,
  target: null,
  crown: null,
  runner: null,
  hits: 0,
  won: false,
  bodies: 0,
  fps: 0,
  grabBody: null,
  grabPoint: null,
  springStart: null,
  launchStart: null,
  lastScoreTick: 0,
};

let world = new World();

const $ = (id) => document.getElementById(id);
const els = {
  score: $('score'), bodies: $('bodies'), fps: $('fps'),
  challengeName: $('challenge-name'), challengeGoal: $('challenge-goal'),
  hint: $('hint'), banner: null, toolButtons: [...document.querySelectorAll('[data-tool]')],
};

function setTool(id) {
  state.tool = id;
  state.aim = null;
  state.plankGhost = null;
  state.springStart = null;
  state.launchStart = null;
  for (const b of els.toolButtons) b.classList.toggle('active', b.dataset.tool === id);
  const tool = TOOLS.find(t => t.id === id);
  els.hint.textContent = tool ? `${tool.name}: ${tool.hint}` : '';
  audio.click();
}

function addScore(n, why) {
  state.score += n;
  els.score.textContent = String(state.score);
}

// --- Challenge setup ---

function loadChallenge(id) {
  world = new World();
  world.gravityScale = state.gravity;
  state.challengeId = id;
  state.target = null;
  state.crown = null;
  state.runner = null;
  state.hits = 0;
  state.won = false;
  state.banner = null;
  state.bannerAge = 0;
  particles.list.length = 0;
  if (id === 'tower') {
    const r = scenes.buildTower(world, 7);
    state.crown = r.crown;
  } else if (id === 'bridge') {
    const r = scenes.buildBridge(world, 11);
    state.target = r.target;
  } else if (id === 'bullseye') {
    const r = scenes.buildBullseye(world, 5);
    state.target = r.target;
  } else {
    scenes.buildFreeplay(world, 3);
  }
  const ch = CHALLENGES.find(c => c.id === id);
  els.challengeName.textContent = ch ? ch.name : 'Free Play';
  els.challengeGoal.textContent = ch ? ch.goal : 'Build anything. Break everything.';
  els.hint.textContent = ch ? ch.hint : 'Spawn parts from the toolbar and play.';
  $('challenge-select').value = id;
  updateHud();
}

function winChallenge(sub) {
  if (state.won) return;
  state.won = true;
  addScore(SCORE.challengeWin, 'challenge');
  state.banner = 'CHALLENGE COMPLETE!';
  state.bannerSub = sub || `+${SCORE.challengeWin} points`;
  state.bannerAge = 0;
  audio.win();
  particles.burst(640, 300, 80, '#f2c14e', 420);
  particles.burst(440, 340, 50, '#58d68d', 360);
  particles.burst(840, 340, 50, '#5dade2', 360);
}

function checkGoals() {
  if (state.won) return;
  if (state.challengeId === 'tower' && state.crown) {
    if (state.crown.y > WORLD.groundY - 42) {
      addScore(SCORE.crownDown, 'crown');
      winChallenge(`The crown hit the grass  +${SCORE.crownDown}`);
    }
  }
  if (state.challengeId === 'bridge' && state.target) {
    for (const b of world.bodies) {
      if (b.type === 'circle' && b.material === 'steel') {
        const d = Math.hypot(b.x - state.target.x, b.y - state.target.y);
        const speed = Math.hypot(b.vx, b.vy);
        if (d < state.target.r - 6 && speed < 120) {
          winChallenge('The steel ball rests in the target pad');
        }
      }
    }
  }
  if (state.challengeId === 'bullseye' && state.target) {
    for (const b of world.bodies) {
      if (b.type === 'circle' && !b.counted) {
        const d = Math.hypot(b.x - state.target.x, b.y - state.target.y);
        if (d < state.target.r) {
          b.counted = true;
          state.hits += 1;
          addScore(SCORE.bullseyeHit, 'hit');
          particles.burst(state.target.x, state.target.y, 40, '#f2c14e', 380);
          audio.win();
          if (state.hits >= 3) winChallenge(`${state.hits} rings hit  +${SCORE.bullseyeHit * 3}`);
          else {
            state.banner = `RING HIT ${state.hits}/3`;
            state.bannerSub = `+${SCORE.bullseyeHit} points — fire again!`;
            state.bannerAge = 0;
          }
        }
      }
    }
  }
}

// --- Spawning ---

function spawnBall(x, y, r = 26, material = 'rubber') {
  const m = MATERIALS[material];
  const b = world.add(makeBody({
    type: 'circle', x, y, r, material,
    density: m.density, restitution: m.restitution, friction: m.friction,
  }));
  particles.burst(x, y, 8, m.fill, 140);
  return b;
}

function spawnCrate(x, y, size = 54, material = 'wood') {
  const m = MATERIALS[material];
  return world.add(makeBody({
    type: 'box', x, y, w: size, h: size, material,
    density: m.density, restitution: m.restitution, friction: m.friction,
  }));
}

function spawnPlank(x0, y0, x1, y1) {
  const dx = x1 - x0, dy = y1 - y0;
  const len = Math.max(60, Math.min(340, Math.hypot(dx, dy)));
  const angle = Math.atan2(dy, dx);
  const m = MATERIALS.wood;
  const b = world.add(makeBody({
    type: 'box', x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: len, h: 14, material: 'wood',
    density: m.density, restitution: m.restitution, friction: m.friction, angle,
  }));
  return b;
}

function rollBall() {
  // The bridge challenge's runner: a steel ball pushed off the left cliff.
  const b = spawnBall(300, 500, 26, 'steel');
  b.vx = 240;
  b.label = 'runner';
  state.runner = b;
  audio.click();
}

// --- Input handlers ---

function pointerDown(p) {
  const body = world.bodyAt(p.x, p.y);
  if (state.tool === 'grab') {
    if (body) {
      state.grabBody = body;
      state.grabPoint = p;
      body.sleeping = false;
      body.vx = body.vy = 0;
    }
    return body;
  }
  if (state.tool === 'ball') { spawnBall(p.x, p.y); audio.click(); return null; }
  if (state.tool === 'crate') { spawnCrate(p.x, p.y); audio.click(); return null; }
  if (state.tool === 'wheel') { spawnBall(p.x, p.y, 30, 'steel'); audio.click(); return null; }
  if (state.tool === 'bomb') {
    world.explode(p.x, p.y, 260, 2600);
    particles.burst(p.x, p.y, 60, '#ff9f43', 480);
    particles.burst(p.x, p.y, 30, '#5b5b5b', 260);
    audio.boom();
    return null;
  }
  if (state.tool === 'erase') {
    if (body && !body.isStatic) {
      particles.burst(body.x, body.y, 24, '#cccccc', 260);
      world.remove(body);
      audio.click();
    }
    return null;
  }
  if (state.tool === 'pin') {
    if (body && !body.isStatic) {
      if (body.pinned) world.unpin(body);
      else world.pin(body, body.x, body.y);
      audio.click();
    }
    return null;
  }
  if (state.tool === 'spring') {
    state.springStart = body ? { body, x: p.x, y: p.y } : { body: null, x: p.x, y: p.y };
    return body;
  }
  if (state.tool === 'plank' || state.tool === 'launch') {
    state.launchStart = p;
    return null;
  }
  return body;
}

function pointerMove(p, downPos, downBody) {
  if (state.tool === 'grab' && state.grabBody) {
    state.grabPoint = p;
    return;
  }
  if (state.tool === 'plank' && state.launchStart) {
    const dx = p.x - state.launchStart.x, dy = p.y - state.launchStart.y;
    state.plankGhost = {
      x: (state.launchStart.x + p.x) / 2,
      y: (state.launchStart.y + p.y) / 2,
      angle: Math.atan2(dy, dx),
      len: Math.max(60, Math.min(340, Math.hypot(dx, dy))),
    };
    return;
  }
  if (state.tool === 'launch' && state.launchStart) {
    state.aim = { x0: state.launchStart.x, y0: state.launchStart.y, x1: p.x, y1: p.y };
  }
}

function pointerUp(p, downPos, downBody) {
  if (state.tool === 'grab') {
    if (state.grabBody) {
      // Fling: keep the velocity built up while dragging.
      state.grabBody = null;
      state.grabPoint = null;
    }
    return;
  }
  if (state.tool === 'plank' && state.launchStart) {
    if (Math.hypot(p.x - state.launchStart.x, p.y - state.launchStart.y) > 30) {
      spawnPlank(state.launchStart.x, state.launchStart.y, p.x, p.y);
      audio.click();
    }
    state.plankGhost = null;
    state.launchStart = null;
    return;
  }
  if (state.tool === 'launch' && state.launchStart) {
    const dx = state.launchStart.x - p.x, dy = state.launchStart.y - p.y;
    const power = Math.hypot(dx, dy);
    if (power > 20) {
      const b = spawnBall(state.launchStart.x, state.launchStart.y, 24, 'rubber');
      const scale = 4.2;
      b.vx = Math.max(-900, Math.min(900, dx * scale));
      b.vy = Math.max(-900, Math.min(900, dy * scale));
      particles.burst(state.launchStart.x, state.launchStart.y, 16, '#ffd97a', 200);
      audio.boom();
    }
    state.aim = null;
    state.launchStart = null;
    return;
  }
  if (state.tool === 'spring' && state.springStart) {
    const a = state.springStart;
    const bBody = world.bodyAt(p.x, p.y);
    const rest = a.body && bBody
      ? Math.hypot(bBody.x - a.body.x, bBody.y - a.body.y)
      : Math.hypot(p.x - a.x, p.y - a.y);
    if (a.body && bBody && a.body !== bBody) {
      world.addSpring(a.body, bBody, Math.max(40, rest));
      audio.click();
    } else if (a.body && !bBody) {
      // Anchor the body to a fixed point in the air.
      const anchor = world.add(makeBody({
        type: 'circle', x: p.x, y: p.y, r: 4, material: 'steel',
        density: 1, restitution: 0, friction: 1, isStatic: true, label: 'anchor',
      }));
      world.addSpring(a.body, anchor, Math.max(40, rest));
      audio.click();
    }
    state.springStart = null;
  }
}

function onKey(key, e) {
  const tool = TOOLS.find(t => t.key === key);
  if (tool) { setTool(tool.id); return; }
  if (key === ' ') { e.preventDefault(); togglePause(); }
  if (key === 'c') clearDynamic();
  if (key === 'r') loadChallenge(state.challengeId);
  if (key === 's') toggleSlowmo();
  if (key === 'm') toggleMute();
}

function togglePause() {
  state.paused = !state.paused;
  $('pause-btn').textContent = state.paused ? '▶ Resume' : '⏸ Pause';
  audio.click();
}

function toggleSlowmo() {
  state.slowmo = !state.slowmo;
  state.timeScale = state.slowmo ? 0.25 : 1;
  $('slowmo-btn').classList.toggle('active', state.slowmo);
  audio.click();
}

function toggleMute() {
  audio.setMuted(!audio.isMuted());
  $('mute-btn').textContent = audio.isMuted() ? '🔇 Muted' : '🔊 Sound';
}

function clearDynamic() {
  world.clearDynamic();
  particles.list.length = 0;
  state.banner = null;
  state.won = false;
  state.hits = 0;
  audio.click();
}

function updateHud() {
  els.bodies.textContent = String(world.bodies.filter(b => !b.isStatic).length);
  els.score.textContent = String(state.score);
}

// --- Main loop ---

let last = performance.now();
let fpsAccum = 0, fpsFrames = 0, fpsTimer = 0;

function frame(now) {
  const dtMs = Math.min(50, now - last);
  last = now;
  const dt = (dtMs / 1000) * state.timeScale;
  fpsAccum += dtMs; fpsFrames++; fpsTimer += dtMs;
  if (fpsTimer > 500) {
    state.fps = Math.round(fpsFrames / (fpsAccum / 1000));
    els.fps.textContent = String(state.fps);
    fpsAccum = 0; fpsFrames = 0; fpsTimer = 0;
  }

  if (!state.paused) {
    // Grab: pull the held body toward the pointer.
    if (state.grabBody && state.grabPoint) {
      const b = state.grabBody;
      const k = 14;
      b.vx = (state.grabPoint.x - b.x) * k;
      b.vy = (state.grabPoint.y - b.y) * k;
      b.angVel *= 0.8;
    }
    const steps = 2;
    for (let i = 0; i < steps; i++) world.step(dt / steps);
    particles.update(dt);
    for (const hit of world.impacts) {
      audio.thud(hit.strength);
      if (hit.strength > 0.45) {
        particles.burst(hit.x, hit.y, Math.round(hit.strength * 10), '#cbb98a', 160);
        if (now - state.lastScoreTick > 150) {
          state.lastScoreTick = now;
          addScore(1, 'impact');
        }
      }
    }
    if (state.banner) state.bannerAge += dt;
    checkGoals();
  }

  drawWorld(ctx, world, state, particles, now / 1000);
  updateHud();
  requestAnimationFrame(frame);
}

// --- Shot mode: build a scene, step it, render once, stop. ---

function runShot(name) {
  const builders = {
    tower: () => { loadChallenge('tower'); stepWorld(25); state.caption = 'TUMBLEFORGE — build it, then break it. Tower challenge.'; },
    collapse: () => {
      loadChallenge('tower');
      scenes.demoCollapse(world);
      stepWorld(60);
      state.caption = 'TUMBLEFORGE — one bomb, nine storeys of timber in the air.';
    },
    bridge: () => {
      loadChallenge('bridge');
      scenes.demoBridgeBuilt(world);
      stepWorld(70);
      state.caption = 'TUMBLEFORGE — a pinned plank bridge carries the steel ball across.';
    },
    bullseye: () => {
      loadChallenge('bullseye');
      scenes.demoBullseyeHit(world);
      stepWorld(48);
      state.banner = 'RING HIT 1/3';
      state.bannerSub = '+150 points — fire again!';
      state.bannerAge = 1;
      state.caption = 'TUMBLEFORGE — launch balls into the golden ring. Bullseye challenge.';
    },
  };
  const build = builders[name] || builders.collapse;
  build();
  drawWorld(ctx, world, state, particles, 0);
  updateHud();
  document.title = `TUMBLEFORGE — ${name}`;
  window.__shotDone = true;
}

function stepWorld(frames) {
  const dt = 1 / 60;
  for (let i = 0; i < frames; i++) {
    world.step(dt);
    particles.update(dt);
    // Explosion debris for the collapse shot.
    if (i === 2 && state.challengeId === 'tower') particles.burst(560, 660, 50, '#ff9f43', 420);
  }
}

// --- DOM wiring ---

for (const b of els.toolButtons) {
  b.addEventListener('click', () => setTool(b.dataset.tool));
}
$('challenge-select').addEventListener('change', (e) => loadChallenge(e.target.value));
$('pause-btn').addEventListener('click', togglePause);
$('slowmo-btn').addEventListener('click', toggleSlowmo);
$('mute-btn').addEventListener('click', toggleMute);
$('clear-btn').addEventListener('click', clearDynamic);
$('reset-btn').addEventListener('click', () => loadChallenge(state.challengeId));
$('roll-btn').addEventListener('click', rollBall);
$('gravity').addEventListener('input', (e) => {
  state.gravity = Number(e.target.value);
  world.gravityScale = state.gravity;
  $('gravity-val').textContent = `${state.gravity.toFixed(1)}×`;
});

attachInput(canvas, {
  audioUnlock: () => audio.unlock(),
  pointerDown, pointerMove, pointerUp,
  hover: () => {},
  key: onKey,
});

// --- Boot ---

if (shotMode) {
  setTool('bomb');
  runShot(shotMode);
} else {
  loadChallenge('tower');
  setTool('grab');
  requestAnimationFrame(frame);
}
