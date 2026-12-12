// Tideglass Labyrinth — game state, input, sentries and scoring.
// Collect three tide keys to light the beacon, then reach the exit
// before the sentries take your hearts. Every run is timed and counted.

import { generateMaze, neighbours, shortestPath, placeKeys, distanceField } from './maze.js';
import { drawBoard, drawMinimap } from './render.js';
import { sfx, startTidePad, setMuted, isMuted } from './audio.js';

const LEVELS = [
  { name: 'Shallows', cols: 15, rows: 11, sentries: 2, sight: 4.6, par: 75 },
  { name: 'Glass Reef', cols: 17, rows: 12, sentries: 3, sight: 4.3, par: 95 },
  { name: 'Undertow', cols: 19, rows: 13, sentries: 3, sight: 4.0, par: 115 },
  { name: 'Sentry Deep', cols: 21, rows: 14, sentries: 4, sight: 3.8, par: 140 },
  { name: 'The Drowned Crown', cols: 23, rows: 15, sentries: 5, sight: 3.6, par: 170 },
];

const $ = (id) => document.getElementById(id);
const board = $('board'), minimap = $('minimap');
const params = new URLSearchParams(location.search);
const shotMode = Number(params.get('shot') || 0);

const state = {
  level: 0, maze: null, player: null, sentries: [], keys: [],
  exit: null, start: { x: 0, y: 0 }, explored: null, visible: null,
  keysLeft: 3, hearts: 3, steps: 0, score: 0, elapsed: 0,
  running: false, paused: false, finished: false, sight: 4.6,
  route: null, routeUntil: 0, invulnUntil: 0, flash: null,
  compassReadyAt: 0, dashUntil: 0, view: null, best: null,
};
let held = new Set();
let clickPath = [];
let lastFrame = performance.now();
let stepCooldown = 0;

function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

function startLevel(index, keepScore = true) {
  const cfg = LEVELS[Math.min(index, LEVELS.length - 1)];
  state.level = index;
  state.maze = generateMaze(cfg.cols, cfg.rows, 90210 + index * 7331);
  state.start = { x: 0, y: cfg.rows - 1 };
  state.exit = { x: cfg.cols - 1, y: 0 };
  state.keys = placeKeys(state.maze, 3, state.start, state.exit)
    .map((p) => ({ ...p, taken: false }));
  state.keysLeft = 3;
  state.hearts = 3;
  state.steps = 0;
  state.elapsed = 0;
  if (!keepScore) state.score = 0;
  state.sight = cfg.sight;
  state.explored = new Uint8Array(cfg.cols * cfg.rows);
  state.visible = new Uint8Array(cfg.cols * cfg.rows);
  state.player = {
    x: state.start.x, y: state.start.y,
    px: state.start.x, py: state.start.y, faceX: 1, faceY: 0,
  };
  state.sentries = spawnSentries(cfg.sentries);
  state.route = null; state.routeUntil = 0;
  state.invulnUntil = 0; state.flash = null;
  state.compassReadyAt = 0; state.dashUntil = 0;
  state.running = true; state.paused = false; state.finished = false;
  clickPath = [];
  $('banner').classList.add('hidden');
  $('levelNo').textContent = String(index + 1);
  $('levelName').textContent = cfg.name;
  reveal();
  updateHud();
}

function spawnSentries(count) {
  const { maze } = state;
  const fromStart = distanceField(maze, state.start.x, state.start.y);
  const far = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const d = fromStart[y * maze.cols + x];
      if (d > (maze.cols + maze.rows) * 0.55) far.push({ x, y, d });
    }
  }
  far.sort((a, b) => b.d - a.d);
  const sentries = [];
  for (let i = 0; i < count && far.length; i++) {
    const spot = far[Math.floor((i * far.length) / count) % far.length];
    sentries.push({
      x: spot.x, y: spot.y, px: spot.x, py: spot.y,
      path: [], wait: i * 0.7, phase: i * 1.7, lookX: -1,
      speed: 1.55 + state.level * 0.16,
    });
  }
  return sentries;
}

// Fog of war: cells within sight (and not too far through walls)
// become charted on the keeper's map forever.
function reveal() {
  const { maze, player } = state;
  state.visible.fill(0);
  const r = Math.ceil(state.sight);
  for (let y = Math.max(0, player.y - r); y <= Math.min(maze.rows - 1, player.y + r); y++) {
    for (let x = Math.max(0, player.x - r); x <= Math.min(maze.cols - 1, player.x + r); x++) {
      const d = Math.hypot(x - player.x, y - player.y);
      if (d <= state.sight) {
        state.visible[y * maze.cols + x] = 1;
        state.explored[y * maze.cols + x] = 1;
      }
    }
  }
}

function chartedPercent() {
  let n = 0;
  for (const v of state.explored) n += v;
  return Math.round((n / state.explored.length) * 100);
}

function updateHud() {
  $('statTime').textContent = formatTime(state.elapsed);
  $('statSteps').textContent = String(state.steps);
  $('statScore').textContent = String(state.score);
  $('statBest').textContent = state.best ? formatTime(state.best) : '—';
  $('keyPips').textContent = '🗝️'.repeat(3 - state.keysLeft) + '·'.repeat(state.keysLeft);
  $('heartPips').textContent = '❤️'.repeat(Math.max(0, state.hearts)) + '🖤'.repeat(3 - Math.max(0, state.hearts));
  const pct = chartedPercent();
  $('statCharted').textContent = pct + '%';
  $('chartedBar').style.width = pct + '%';
  $('statBeacon').textContent = state.keysLeft === 0
    ? 'LIT — reach the EXIT!' : `locked · ${state.keysLeft} key${state.keysLeft > 1 ? 's' : ''} to go`;
  $('statBeacon').style.color = state.keysLeft === 0 ? '#5eead4' : '#ffd166';
  const now = performance.now();
  const compassBtn = $('hintBtn');
  const wait = Math.ceil((state.compassReadyAt - now) / 1000);
  compassBtn.disabled = wait > 0 || state.finished;
  compassBtn.innerHTML = wait > 0
    ? `🧭 Compass recharging… ${wait}s` : '🧭 Compass pulse <kbd>H</kbd>';
}

function tryMove(dx, dy) {
  if (!state.running || state.paused || state.finished) return false;
  const p = state.player;
  p.faceX = dx; p.faceY = dy;
  const open = neighbours(state.maze, p.x, p.y)
    .some((n) => n.x === p.x + dx && n.y === p.y + dy);
  if (!open) { sfx.bump(); return false; }
  p.x += dx; p.y += dy;
  state.steps++;
  sfx.step();
  reveal();
  collectHere();
  checkExit();
  updateHud();
  return true;
}

function collectHere() {
  const p = state.player;
  for (const key of state.keys) {
    if (!key.taken && key.x === p.x && key.y === p.y) {
      key.taken = true;
      state.keysLeft--;
      state.score += 250;
      state.flash = { until: performance.now() + 180, color: 'rgba(255,209,102,0.16)' };
      if (state.keysLeft === 0) {
        sfx.unlock();
        $('toolHint').textContent = 'The beacon is lit! Follow the mint glow to the EXIT.';
      } else {
        sfx.key(3 - state.keysLeft);
        $('toolHint').textContent = `Tide key taken — ${state.keysLeft} still hidden in the glass.`;
      }
    }
  }
}

function checkExit() {
  const p = state.player;
  if (p.x !== state.exit.x || p.y !== state.exit.y) return;
  if (state.keysLeft > 0) {
    $('toolHint').textContent = `The beacon is sealed. It needs ${state.keysLeft} more tide key${state.keysLeft > 1 ? 's' : ''}.`;
    return;
  }
  finishLevel(true);
}

function finishLevel(won) {
  state.finished = true;
  state.running = false;
  const cfg = LEVELS[Math.min(state.level, LEVELS.length - 1)];
  let bonus = 0;
  if (won) {
    bonus = Math.max(0, Math.round((cfg.par - state.elapsed) * 10))
      + state.hearts * 150 + chartedPercent() * 2;
    state.score += 500 + bonus;
    if (!state.best || state.elapsed < state.best) state.best = state.elapsed;
    sfx.win();
  } else {
    sfx.lose();
  }
  $('bannerTitle').textContent = won
    ? (state.level >= LEVELS.length - 1 ? '👑 Crown of the Tideglass!' : '🌊 Beacon reached!')
    : '💔 The sentries got you';
  $('bannerText').innerHTML = won
    ? `Level ${state.level + 1} cleared in <b>${formatTime(state.elapsed)}</b> · ${state.steps} steps · ` +
      `${chartedPercent()}% charted · bonus <b>+${500 + bonus}</b><br>Total score <b>${state.score}</b>`
    : `You charted ${chartedPercent()}% of the maze in ${formatTime(state.elapsed)}. ` +
      `The keys are still out there — sail again.`;
  $('bannerBtn').textContent = won
    ? (state.level >= LEVELS.length - 1 ? 'Play again from Level 1' : `Next: Level ${state.level + 2}`)
    : 'Try this level again';
  $('banner').classList.remove('hidden');
  updateHud();
}

function compassPulse() {
  const now = performance.now();
  if (state.finished || now < state.compassReadyAt) return;
  const target = state.keysLeft > 0
    ? nearestKey() : state.exit;
  if (!target) return;
  state.route = shortestPath(state.maze, state.player.x, state.player.y, target.x, target.y);
  state.routeUntil = now + 2200;
  state.compassReadyAt = now + 12000;
  state.score = Math.max(0, state.score - 25);
  sfx.compass();
  $('toolHint').textContent = state.keysLeft > 0
    ? 'The gold thread leads to the nearest tide key. (−25 score)'
    : 'The gold thread leads home to the beacon. (−25 score)';
  updateHud();
}

function nearestKey() {
  let best = null, bestLen = Infinity;
  for (const key of state.keys) {
    if (key.taken) continue;
    const path = shortestPath(state.maze, state.player.x, state.player.y, key.x, key.y);
    if (path.length && path.length < bestLen) { bestLen = path.length; best = key; }
  }
  return best;
}

function dash() {
  const now = performance.now();
  if (state.finished || now < state.dashUntil - 2600) return;
  state.dashUntil = now + 900;
  sfx.dash();
}

function updateSentries(dt, now) {
  const p = state.player;
  for (const s of state.sentries) {
    if (s.wait > 0) { s.wait -= dt; continue; }
    // Chase when close and charted, otherwise patrol a far corner.
    const distToPlayer = Math.hypot(s.x - p.x, s.y - p.y);
    const chasing = distToPlayer <= 5.5;
    if (!s.path.length || (chasing && s.targetWasPlayer !== true)) {
      const target = chasing ? { x: p.x, y: p.y } : patrolTarget(s);
      s.path = shortestPath(state.maze, s.x, s.y, target.x, target.y).slice(1);
      s.targetWasPlayer = chasing;
      if (!chasing) s.wait = 0.4;
    }
    const next = s.path[0];
    if (next) {
      const speed = s.speed * (chasing ? 1.18 : 0.8) * dt;
      const dx = next.x - s.px, dy = next.y - s.py;
      const len = Math.hypot(dx, dy) || 1;
      s.lookX = Math.sign(dx) || s.lookX;
      if (len <= speed) {
        s.px = next.x; s.py = next.y; s.x = next.x; s.y = next.y;
        s.path.shift();
        if (chasing) s.path = shortestPath(state.maze, s.x, s.y, p.x, p.y).slice(1);
      } else {
        s.px += (dx / len) * speed;
        s.py += (dy / len) * speed;
      }
    }
    if (Math.hypot(s.px - p.px, s.py - p.py) < 0.55 && now > state.invulnUntil) {
      hurtPlayer(s, now);
    }
  }
}

function patrolTarget(s) {
  const { maze } = state;
  const corners = [
    { x: maze.cols - 1, y: maze.rows - 1 }, { x: 0, y: 0 },
    { x: maze.cols - 1, y: 2 }, { x: 2, y: maze.rows - 1 },
  ];
  s.corner = ((s.corner || 0) + 1) % corners.length;
  return corners[s.corner];
}

function hurtPlayer(sentry, now) {
  state.hearts--;
  state.elapsed += 5;
  state.invulnUntil = now + 2200;
  state.flash = { until: now + 260, color: 'rgba(255,60,60,0.22)' };
  sfx.hurt();
  // Knock the sentry back so one touch never chain-kills.
  sentry.path = [];
  sentry.wait = 1.6;
  const away = neighbours(state.maze, sentry.x, sentry.y)
    .sort((a, b) => Math.hypot(b.x - state.player.x, b.y - state.player.y)
      - Math.hypot(a.x - state.player.x, a.y - state.player.y))[0];
  if (away) { sentry.x = away.x; sentry.y = away.y; sentry.px = away.x; sentry.py = away.y; }
  $('toolHint').textContent = state.hearts > 0
    ? `A sentry touched you! −1 heart, +5 seconds. ${state.hearts} heart${state.hearts > 1 ? 's' : ''} left.`
    : 'No hearts left…';
  updateHud();
  if (state.hearts <= 0) finishLevel(false);
}

function smoothActors(dt) {
  const p = state.player;
  const k = Math.min(1, dt * 11);
  p.px += (p.x - p.px) * k;
  p.py += (p.y - p.py) * k;
}

function frame(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  if (state.running && !state.paused && !state.finished && !shotMode) {
    state.elapsed += dt;
    stepCooldown -= dt;
    const dashing = now < state.dashUntil;
    if (stepCooldown <= 0) {
      let moved = false;
      if (held.has('up')) moved = tryMove(0, -1);
      else if (held.has('down')) moved = tryMove(0, 1);
      else if (held.has('left')) moved = tryMove(-1, 0);
      else if (held.has('right')) moved = tryMove(1, 0);
      else if (clickPath.length) {
        const next = clickPath[0];
        if (tryMove(next.x - state.player.x, next.y - state.player.y)) clickPath.shift();
        else clickPath = [];
        moved = true;
      }
      stepCooldown = moved ? (dashing ? 0.055 : 0.13) : 0.03;
    }
    updateSentries(dt, now);
    if (Math.floor(now / 120) !== Math.floor((now - dt * 1000) / 120)) updateHud();
  }
  smoothActors(dt);
  drawBoard(board, state, now);
  drawMinimap(minimap, state, now);
  requestAnimationFrame(frame);
}

const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
};
window.addEventListener('keydown', (e) => {
  startTidePad();
  if (KEYMAP[e.code]) { held.add(KEYMAP[e.code]); clickPath = []; e.preventDefault(); }
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') dash();
  if (e.code === 'KeyH') compassPulse();
  if (e.code === 'KeyR') startLevel(state.level);
  if (e.code === 'KeyP') togglePause();
  if (e.code === 'KeyM') toggleSound();
  if (e.code === 'Enter' && state.finished) $('bannerBtn').click();
});
window.addEventListener('keyup', (e) => {
  if (KEYMAP[e.code]) held.delete(KEYMAP[e.code]);
});

function togglePause() {
  if (state.finished) return;
  state.paused = !state.paused;
  $('pauseBtn').innerHTML = state.paused ? '▶ Resume <kbd>P</kbd>' : '⏸ Pause <kbd>P</kbd>';
  $('toolHint').textContent = state.paused ? 'Paused. The tide waits for you.' : 'Sail on, keeper.';
}
function toggleSound() {
  const muted = setMuted(!isMuted());
  $('soundState').textContent = muted ? 'sound off' : 'sound on';
  if (!muted) startTidePad();
}

board.addEventListener('click', (e) => {
  startTidePad();
  if (!state.view || state.finished) return;
  const rect = board.getBoundingClientRect();
  const scaleX = board.width / rect.width, scaleY = board.height / rect.height;
  const mx = (e.clientX - rect.left) * scaleX;
  const my = (e.clientY - rect.top) * scaleY;
  const cellX = Math.floor((mx - state.view.ox) / state.view.size);
  const cellY = Math.floor((my - state.view.oy) / state.view.size);
  if (cellX < 0 || cellY < 0 || cellX >= state.maze.cols || cellY >= state.maze.rows) return;
  if (!state.explored[cellY * state.maze.cols + cellX]) {
    $('toolHint').textContent = 'That water is uncharted — explore it on foot first.';
    return;
  }
  clickPath = shortestPath(state.maze, state.player.x, state.player.y, cellX, cellY).slice(1);
});

$('hintBtn').addEventListener('click', () => { startTidePad(); compassPulse(); });
$('dashBtn').addEventListener('click', () => { startTidePad(); dash(); });
$('pauseBtn').addEventListener('click', togglePause);
$('restartBtn').addEventListener('click', () => startLevel(state.level));
$('bannerBtn').addEventListener('click', () => {
  const won = state.keysLeft === 0 && state.hearts > 0;
  if (won && state.level < LEVELS.length - 1) startLevel(state.level + 1);
  else if (won) startLevel(0, false);
  else startLevel(state.level);
});

// Screenshot staging: ?shot=1..4 renders real mid-run states of this
// same code (explored map, keys, compass route, victory) for the entry.
function stageShot(n) {
  if (n === 1) {
    startLevel(0, false);
    autoSail(46);
    state.elapsed = 38.4; state.score = 250;
    state.keys[0].taken = true; state.keysLeft = 2;
    state.hearts = 3;
  } else if (n === 2) {
    startLevel(2, false);
    autoSail(88);
    state.elapsed = 71.2; state.score = 750;
    state.keys[0].taken = true; state.keys[1].taken = true; state.keysLeft = 1;
    state.hearts = 2;
    const target = nearestKey();
    if (target) {
      state.route = shortestPath(state.maze, state.player.x, state.player.y, target.x, target.y);
      state.routeUntil = performance.now() + 60000;
    }
  } else if (n === 3) {
    startLevel(4, false);
    autoSail(150);
    state.elapsed = 132.7; state.score = 1450;
    state.keys.forEach((k) => { k.taken = true; });
    state.keysLeft = 0; state.hearts = 2;
    state.route = shortestPath(state.maze, state.player.x, state.player.y, state.exit.x, state.exit.y);
    state.routeUntil = performance.now() + 60000;
  } else if (n === 4) {
    startLevel(1, false);
    autoSail(120);
    state.elapsed = 84.6; state.steps = 121; state.score = 900;
    state.keys.forEach((k) => { k.taken = true; });
    state.keysLeft = 0; state.hearts = 3;
    state.player.x = state.exit.x; state.player.y = state.exit.y;
    state.player.px = state.exit.x; state.player.py = state.exit.y;
    reveal();
    finishLevel(true);
  }
  // Park sentries near the player so they read in the frame.
  state.sentries.forEach((s, i) => {
    const spots = neighbours(state.maze, state.player.x, state.player.y);
    const spot = spots[i % Math.max(1, spots.length)];
    if (spot && i < 2) { s.x = spot.x; s.y = spot.y; s.px = spot.x; s.py = spot.y; }
  });
  state.player.px = state.player.x; state.player.py = state.player.y;
  updateHud();
}

// Walk the shortest route through keys, revealing the map as a player would.
function autoSail(maxSteps) {
  let steps = 0;
  const targets = [...state.keys.map((k) => ({ x: k.x, y: k.y })), state.exit];
  for (const target of targets) {
    const path = shortestPath(state.maze, state.player.x, state.player.y, target.x, target.y);
    for (const cell of path.slice(1)) {
      if (steps >= maxSteps) break;
      state.player.x = cell.x; state.player.y = cell.y;
      state.steps++; steps++;
      reveal();
    }
    if (steps >= maxSteps) break;
  }
}

if (shotMode >= 1 && shotMode <= 4) stageShot(shotMode);
else startLevel(0, false);
requestAnimationFrame(frame);
