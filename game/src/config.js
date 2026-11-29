// TUMBLEFORGE — configuration: world constants, materials, tools and challenges.
// One clear job: every tunable number and label lives here, nowhere else.

export const WORLD = {
  width: 1280,
  height: 800,
  gravity: 980,          // px / s^2
  airDrag: 0.12,         // linear damping per second
  angularDrag: 0.25,
  solverIterations: 20,        // tall stacks need this many passes to converge
  maxBodies: 140,
  sleepSpeed: 6,         // px/s below which a body may fall asleep
  sleepTime: 0.6,        // seconds of calm before sleep
  groundY: 720,          // top of the ground strip
};

export const MATERIALS = {
  wood:   { density: 0.9, restitution: 0.15, friction: 0.55, fill: '#b07a3e', edge: '#7d5426', label: 'Wood' },
  steel:  { density: 2.2, restitution: 0.25, friction: 0.35, fill: '#8d99a8', edge: '#5c6673', label: 'Steel' },
  stone:  { density: 2.8, restitution: 0.05, friction: 0.75, fill: '#9a938a', edge: '#6d675f', label: 'Stone' },
  rubber: { density: 0.7, restitution: 0.82, friction: 0.85, fill: '#d84a4a', edge: '#8f2b2b', label: 'Rubber' },
  gold:   { density: 1.6, restitution: 0.30, friction: 0.45, fill: '#f2c14e', edge: '#a67c1a', label: 'Gold' },
  glass:  { density: 0.8, restitution: 0.35, friction: 0.45, fill: '#9fd8e8', edge: '#5b93a6', label: 'Glass' },
};

export const TOOLS = [
  { id: 'grab',   key: '1', name: 'Grab',   hint: 'Drag bodies, fling them' },
  { id: 'ball',   key: '2', name: 'Ball',   hint: 'Click to drop a rubber ball' },
  { id: 'crate',  key: '3', name: 'Crate',  hint: 'Click to drop a wooden crate' },
  { id: 'plank',  key: '4', name: 'Plank',  hint: 'Drag to place a wooden plank' },
  { id: 'wheel',  key: '5', name: 'Wheel',  hint: 'Click to drop a steel wheel' },
  { id: 'spring', key: '6', name: 'Spring', hint: 'Drag from a body to an anchor' },
  { id: 'bomb',   key: '7', name: 'Bomb',   hint: 'Click to detonate an explosion' },
  { id: 'pin',    key: '8', name: 'Pin',    hint: 'Click a body to pin it in place' },
  { id: 'erase',  key: '9', name: 'Erase',  hint: 'Click a body to remove it' },
  { id: 'launch', key: '0', name: 'Launch', hint: 'Drag to aim, release to fire a ball' },
];

export const CHALLENGES = [
  {
    id: 'tower',
    name: 'Topple the Tower',
    goal: 'Knock the golden crown block to the ground.',
    hint: 'Bombs, launched balls and a good shove all work. The crown must touch the grass.',
  },
  {
    id: 'bridge',
    name: 'Bridge the Gap',
    goal: 'Get the steel ball across the chasm into the green target pad.',
    hint: 'Place planks across the gap, then press Launch Ball. A plank pinned at both ends holds best.',
  },
  {
    id: 'bullseye',
    name: 'Bullseye',
    goal: 'Land a ball inside the golden ring. 3 hits wins the round.',
    hint: 'Use Launch: drag back to aim, release to fire. Mind the wind flag.',
  },
];

export const SCORE = {
  challengeWin: 500,
  bullseyeHit: 150,
  crownDown: 400,
  bodyKnocked: 5,
};
