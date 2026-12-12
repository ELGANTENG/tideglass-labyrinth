// Maze generation and pathfinding for Tideglass Labyrinth.
// A seeded generator so every level is reproducible and fair.

export function makeRng(seed) {
  let s = seed >>> 0 || 1;
  return function next() {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export const DIRS = [
  { dx: 0, dy: -1, wall: 1, opposite: 4 },
  { dx: 1, dy: 0, wall: 2, opposite: 8 },
  { dx: 0, dy: 1, wall: 4, opposite: 1 },
  { dx: -1, dy: 0, wall: 8, opposite: 2 },
];

// Recursive-backtracker maze, then a few walls knocked through so the
// player has loops to escape sentries instead of one forced corridor.
export function generateMaze(cols, rows, seed, loopChance = 0.09) {
  const rng = makeRng(seed);
  const walls = new Uint8Array(cols * rows).fill(15);
  const seen = new Uint8Array(cols * rows);
  const stack = [0];
  seen[0] = 1;
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const cx = cur % cols, cy = (cur / cols) | 0;
    const options = [];
    for (const d of DIRS) {
      const nx = cx + d.dx, ny = cy + d.dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (!seen[ny * cols + nx]) options.push({ d, n: ny * cols + nx });
    }
    if (!options.length) { stack.pop(); continue; }
    const pick = options[(rng() * options.length) | 0];
    walls[cur] &= ~pick.d.wall;
    walls[pick.n] &= ~pick.d.opposite;
    seen[pick.n] = 1;
    stack.push(pick.n);
  }
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      if (x + 1 < cols && (walls[i] & 2) && rng() < loopChance) {
        walls[i] &= ~2; walls[i + 1] &= ~8;
      }
      if (y + 1 < rows && (walls[i] & 4) && rng() < loopChance) {
        walls[i] &= ~4; walls[i + cols] &= ~1;
      }
    }
  }
  return { cols, rows, walls, rng };
}

export function neighbours(maze, x, y) {
  const out = [];
  const w = maze.walls[y * maze.cols + x];
  for (const d of DIRS) {
    if (w & d.wall) continue;
    const nx = x + d.dx, ny = y + d.dy;
    if (nx < 0 || ny < 0 || nx >= maze.cols || ny >= maze.rows) continue;
    out.push({ x: nx, y: ny });
  }
  return out;
}

// Breadth-first distances from one cell; used for key placement,
// the compass pulse and sentry patrol routes.
export function distanceField(maze, sx, sy) {
  const dist = new Int32Array(maze.cols * maze.rows).fill(-1);
  const queue = [sy * maze.cols + sx];
  dist[queue[0]] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const cx = cur % maze.cols, cy = (cur / maze.cols) | 0;
    for (const n of neighbours(maze, cx, cy)) {
      const ni = n.y * maze.cols + n.x;
      if (dist[ni] === -1) { dist[ni] = dist[cur] + 1; queue.push(ni); }
    }
  }
  return dist;
}

export function shortestPath(maze, sx, sy, tx, ty) {
  const dist = distanceField(maze, tx, ty);
  if (dist[sy * maze.cols + sx] < 0) return [];
  const path = [{ x: sx, y: sy }];
  let x = sx, y = sy;
  while (x !== tx || y !== ty) {
    const here = dist[y * maze.cols + x];
    const step = neighbours(maze, x, y).find(
      (n) => dist[n.y * maze.cols + n.x] === here - 1);
    if (!step) break;
    x = step.x; y = step.y;
    path.push({ x, y });
  }
  return path;
}

// Spread the tide keys far apart: each next key sits far from the
// start and from every key already placed, so the route zig-zags.
export function placeKeys(maze, count, start, exit) {
  const fromStart = distanceField(maze, start.x, start.y);
  const keys = [];
  const fields = [fromStart];
  for (let k = 0; k < count; k++) {
    let best = null, bestScore = -1;
    for (let y = 0; y < maze.rows; y++) {
      for (let x = 0; x < maze.cols; x++) {
        if ((x === start.x && y === start.y) || (x === exit.x && y === exit.y)) continue;
        if (keys.some((p) => p.x === x && p.y === y)) continue;
        const i = y * maze.cols + x;
        let score = Math.min(...fields.map((f) => f[i]));
        score += ((x * 31 + y * 17 + k * 13) % 7) * 0.35; // break ties, stay seeded
        if (score > bestScore) { bestScore = score; best = { x, y }; }
      }
    }
    keys.push(best);
    fields.push(distanceField(maze, best.x, best.y));
  }
  return keys;
}
