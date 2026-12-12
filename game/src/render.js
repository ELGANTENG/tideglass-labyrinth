// Canvas rendering: the glass maze, fog of war, actors and minimap.
// Everything is drawn with paths and gradients — no image assets.

export const PALETTE = {
  floorA: '#0d4258', floorB: '#0a3649', explored: '#12546e',
  wallTop: '#7fd4e8', wallFace: '#1b6d8c', wallEdge: '#a8ecff',
  gold: '#ffd166', coral: '#ff6b6b', mint: '#5eead4', ink: '#eaf7ff',
};

function cellSize(canvas, maze) {
  return Math.min(canvas.width / maze.cols, canvas.height / maze.rows);
}

function origin(canvas, maze, size) {
  return {
    x: (canvas.width - size * maze.cols) / 2,
    y: (canvas.height - size * maze.rows) / 2,
  };
}

// Deterministic per-cell sparkle so the glass floor shimmers steadily.
function sparkle(x, y) {
  const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

export function drawBoard(canvas, state, now) {
  const ctx = canvas.getContext('2d');
  const { maze } = state;
  const size = cellSize(canvas, maze);
  const o = origin(canvas, maze, size);
  state.view = { size, ox: o.x, oy: o.y };

  const sea = ctx.createLinearGradient(0, 0, 0, canvas.height);
  sea.addColorStop(0, '#0a3a50'); sea.addColorStop(1, '#062635');
  ctx.fillStyle = sea;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const i = y * maze.cols + x;
      const px = o.x + x * size, py = o.y + y * size;
      const seen = state.explored[i];
      const near = state.visible[i];
      ctx.fillStyle = !seen ? '#07293a'
        : near ? ((x + y) % 2 ? PALETTE.floorA : PALETTE.floorB)
        : PALETTE.explored;
      ctx.fillRect(px, py, size, size);
      if (seen && sparkle(x, y) > 0.82) {
        ctx.fillStyle = 'rgba(168,236,255,0.20)';
        ctx.beginPath();
        ctx.arc(px + size * (0.25 + sparkle(y, x) * 0.5),
                py + size * (0.25 + sparkle(x + 9, y) * 0.5), size * 0.05, 0, 7);
        ctx.fill();
      }
    }
  }

  drawRoute(ctx, state, size, o, now);
  drawExit(ctx, state, size, o, now);
  for (const key of state.keys) if (!key.taken) drawKey(ctx, key, size, o, now);
  drawWalls(ctx, state, size, o);
  for (const s of state.sentries) drawSentry(ctx, s, size, o, now);
  drawPlayer(ctx, state, size, o, now);
  drawFog(ctx, canvas, state, size, o);
}

function drawWalls(ctx, state, size, o) {
  const { maze } = state;
  const t = Math.max(3, size * 0.16);
  ctx.lineCap = 'round';
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const i = y * maze.cols + x;
      if (!state.explored[i]) continue;
      const w = maze.walls[i];
      const px = o.x + x * size, py = o.y + y * size;
      const segs = [];
      if (w & 1) segs.push([px, py, px + size, py]);
      if (w & 8) segs.push([px, py, px, py + size]);
      if (y === maze.rows - 1 && (w & 4)) segs.push([px, py + size, px + size, py + size]);
      if (x === maze.cols - 1 && (w & 2)) segs.push([px + size, py, px + size, py + size]);
      for (const [x1, y1, x2, y2] of segs) {
        ctx.strokeStyle = 'rgba(3,20,30,0.55)';
        ctx.lineWidth = t + 3;
        ctx.beginPath(); ctx.moveTo(x1, y1 + 2.5); ctx.lineTo(x2, y2 + 2.5); ctx.stroke();
        const grad = ctx.createLinearGradient(x1, y1, x2, y2);
        grad.addColorStop(0, PALETTE.wallTop);
        grad.addColorStop(0.5, PALETTE.wallFace);
        grad.addColorStop(1, PALETTE.wallTop);
        ctx.strokeStyle = grad;
        ctx.lineWidth = t;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        ctx.strokeStyle = 'rgba(234,247,255,0.65)';
        ctx.lineWidth = Math.max(1, t * 0.28);
        ctx.beginPath(); ctx.moveTo(x1, y1 - t * 0.22); ctx.lineTo(x2, y2 - t * 0.22); ctx.stroke();
      }
    }
  }
}

function drawRoute(ctx, state, size, o, now) {
  if (!state.route || now > state.routeUntil) return;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,209,102,0.9)';
  ctx.lineWidth = Math.max(3, size * 0.14);
  ctx.setLineDash([size * 0.32, size * 0.22]);
  ctx.lineDashOffset = -now / 28;
  ctx.lineCap = 'round';
  ctx.beginPath();
  state.route.forEach((p, i) => {
    const px = o.x + (p.x + 0.5) * size, py = o.y + (p.y + 0.5) * size;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.stroke();
  ctx.restore();
}

function drawExit(ctx, state, size, o, now) {
  const { exit } = state;
  const cx = o.x + (exit.x + 0.5) * size, cy = o.y + (exit.y + 0.5) * size;
  const open = state.keysLeft === 0;
  const pulse = 1 + Math.sin(now / 260) * 0.1;
  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, size * 1.5 * pulse);
  glow.addColorStop(0, open ? 'rgba(94,234,212,0.85)' : 'rgba(255,209,102,0.45)');
  glow.addColorStop(1, 'rgba(94,234,212,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(cx, cy, size * 1.5 * pulse, 0, 7); ctx.fill();
  // Beacon tower
  ctx.fillStyle = '#e8fbff';
  ctx.beginPath();
  ctx.moveTo(cx - size * 0.2, cy + size * 0.34);
  ctx.lineTo(cx - size * 0.1, cy - size * 0.18);
  ctx.lineTo(cx + size * 0.1, cy - size * 0.18);
  ctx.lineTo(cx + size * 0.2, cy + size * 0.34);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = open ? PALETTE.mint : PALETTE.gold;
  ctx.beginPath(); ctx.arc(cx, cy - size * 0.3, size * 0.17 * pulse, 0, 7); ctx.fill();
  ctx.strokeStyle = '#062635'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = open ? PALETTE.mint : PALETTE.gold;
  ctx.font = `800 ${Math.max(11, size * 0.34)}px Trebuchet MS, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(open ? 'EXIT' : `🔒 ${state.keysLeft}`, cx, cy + size * 0.62);
}

function drawKey(ctx, key, size, o, now) {
  const bob = Math.sin(now / 300 + key.x) * size * 0.06;
  const cx = o.x + (key.x + 0.5) * size, cy = o.y + (key.y + 0.5) * size + bob;
  const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, size * 0.75);
  glow.addColorStop(0, 'rgba(255,209,102,0.75)');
  glow.addColorStop(1, 'rgba(255,209,102,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(cx, cy, size * 0.75, 0, 7); ctx.fill();
  ctx.strokeStyle = PALETTE.gold;
  ctx.lineWidth = Math.max(2.5, size * 0.11);
  ctx.beginPath(); ctx.arc(cx - size * 0.14, cy - size * 0.1, size * 0.17, 0, 7); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - size * 0.02, cy + size * 0.02);
  ctx.lineTo(cx + size * 0.3, cy + size * 0.3);
  ctx.moveTo(cx + size * 0.18, cy + size * 0.18);
  ctx.lineTo(cx + size * 0.3, cy + size * 0.1);
  ctx.moveTo(cx + size * 0.26, cy + size * 0.26);
  ctx.lineTo(cx + size * 0.38, cy + size * 0.18);
  ctx.stroke();
}

function drawSentry(ctx, s, size, o, now) {
  const cx = o.x + (s.px + 0.5) * size, cy = o.y + (s.py + 0.5) * size;
  const r = size * 0.34;
  const wobble = Math.sin(now / 140 + s.phase) * r * 0.08;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(cx, cy + r * 0.85, r * 0.8, r * 0.3, 0, 0, 7); ctx.fill();
  const body = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.4, r * 0.2, cx, cy, r * 1.25);
  body.addColorStop(0, '#ffb3ab'); body.addColorStop(0.55, PALETTE.coral); body.addColorStop(1, '#c92a42');
  // Spiky sea-urchin sentry: a round shell ringed with coral spines.
  ctx.strokeStyle = '#c92a42';
  ctx.lineWidth = Math.max(2, r * 0.16);
  ctx.lineCap = 'round';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + wobble * 0.4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.72, cy + Math.sin(a) * r * 0.72);
    ctx.lineTo(cx + Math.cos(a) * r * 1.18, cy + Math.sin(a) * r * 1.18);
    ctx.stroke();
  }
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.82, 0, 7); ctx.fill();
  ctx.strokeStyle = '#7a1020'; ctx.lineWidth = 2; ctx.stroke();
  // Angry eyes that track the player
  const look = Math.sign(s.lookX || 1) * r * 0.14;
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(cx + side * r * 0.36, cy - r * 0.15, r * 0.24, 0, 7); ctx.fill();
    ctx.fillStyle = '#30101a';
    ctx.beginPath(); ctx.arc(cx + side * r * 0.36 + look, cy - r * 0.12, r * 0.12, 0, 7); ctx.fill();
    ctx.strokeStyle = '#7a1020'; ctx.lineWidth = Math.max(2, r * 0.13);
    ctx.beginPath();
    ctx.moveTo(cx + side * r * 0.62, cy - r * 0.52);
    ctx.lineTo(cx + side * r * 0.14, cy - r * 0.34);
    ctx.stroke();
  }
}

function drawPlayer(ctx, state, size, o, now) {
  const p = state.player;
  const cx = o.x + (p.px + 0.5) * size, cy = o.y + (p.py + 0.5) * size;
  const r = size * 0.36;
  const blink = state.invulnUntil > now && Math.floor(now / 90) % 2 === 0;
  ctx.save();
  if (blink) ctx.globalAlpha = 0.35;
  const halo = ctx.createRadialGradient(cx, cy, 2, cx, cy, size * 1.15);
  halo.addColorStop(0, 'rgba(255,240,190,0.55)');
  halo.addColorStop(1, 'rgba(255,240,190,0)');
  ctx.fillStyle = halo;
  ctx.beginPath(); ctx.arc(cx, cy, size * 1.15, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(cx, cy + r * 0.9, r * 0.75, r * 0.28, 0, 0, 7); ctx.fill();
  // Keeper's cloak
  const cloak = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
  cloak.addColorStop(0, '#ffe29a'); cloak.addColorStop(1, '#f59e0b');
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 1.05);
  ctx.quadraticCurveTo(cx + r * 0.95, cy - r * 0.2, cx + r * 0.8, cy + r * 0.85);
  ctx.quadraticCurveTo(cx, cy + r * 0.55, cx - r * 0.8, cy + r * 0.85);
  ctx.quadraticCurveTo(cx - r * 0.95, cy - r * 0.2, cx, cy - r * 1.05);
  ctx.fill();
  ctx.strokeStyle = '#92400e'; ctx.lineWidth = 2; ctx.stroke();
  // Face
  ctx.fillStyle = '#fff7e6';
  ctx.beginPath(); ctx.arc(cx, cy - r * 0.32, r * 0.52, 0, 7); ctx.fill();
  const lookX = (p.faceX || 0) * r * 0.13, lookY = (p.faceY || 0) * r * 0.1;
  ctx.fillStyle = '#14323f';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(cx + side * r * 0.2 + lookX, cy - r * 0.36 + lookY, r * 0.085, 0, 7);
    ctx.fill();
  }
  ctx.strokeStyle = '#b45309'; ctx.lineWidth = Math.max(1.6, r * 0.09);
  ctx.beginPath(); ctx.arc(cx + lookX, cy - r * 0.18 + lookY, r * 0.2, 0.25, Math.PI - 0.25); ctx.stroke();
  // Lantern in hand
  const lx = cx + r * 0.85, ly = cy + r * 0.25 + Math.sin(now / 220) * 2;
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath(); ctx.arc(lx, ly, r * 0.3, 0, 7); ctx.fill();
  ctx.strokeStyle = '#92400e'; ctx.lineWidth = 2;
  ctx.strokeRect(lx - r * 0.24, ly - r * 0.34, r * 0.48, r * 0.68);
  ctx.restore();
}

function drawFog(ctx, canvas, state, size, o) {
  const p = state.player;
  const cx = o.x + (p.px + 0.5) * size, cy = o.y + (p.py + 0.5) * size;
  const radius = size * state.sight;
  const fog = ctx.createRadialGradient(cx, cy, radius * 0.45, cx, cy, radius * 1.65);
  fog.addColorStop(0, 'rgba(4,20,31,0)');
  fog.addColorStop(0.62, 'rgba(4,20,31,0.28)');
  fog.addColorStop(1, 'rgba(3,16,25,0.88)');
  ctx.fillStyle = fog;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (state.flash && state.flash.until > performance.now()) {
    ctx.fillStyle = state.flash.color;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
}

// The keeper's map: only charted cells, so it visibly fills as you go.
export function drawMinimap(canvas, state, now) {
  const ctx = canvas.getContext('2d');
  const { maze } = state;
  const size = Math.min(canvas.width / maze.cols, canvas.height / maze.rows);
  const o = origin(canvas, maze, size);
  ctx.fillStyle = '#041824';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const i = y * maze.cols + x;
      if (!state.explored[i]) continue;
      ctx.fillStyle = state.visible[i] ? '#1d7a99' : '#12546e';
      ctx.fillRect(o.x + x * size, o.y + y * size, Math.ceil(size), Math.ceil(size));
      ctx.strokeStyle = 'rgba(168,236,255,0.8)';
      ctx.lineWidth = 1;
      const w = maze.walls[i];
      const px = o.x + x * size, py = o.y + y * size;
      ctx.beginPath();
      if (w & 1) { ctx.moveTo(px, py); ctx.lineTo(px + size, py); }
      if (w & 8) { ctx.moveTo(px, py); ctx.lineTo(px, py + size); }
      ctx.stroke();
    }
  }
  const dot = (x, y, color, r) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(o.x + (x + 0.5) * size, o.y + (y + 0.5) * size, r, 0, 7);
    ctx.fill();
  };
  for (const key of state.keys) {
    if (!key.taken && state.explored[key.y * maze.cols + key.x]) {
      dot(key.x, key.y, PALETTE.gold, Math.max(2.4, size * 0.3));
    }
  }
  if (state.explored[state.exit.y * maze.cols + state.exit.x] || state.keysLeft === 0) {
    const pulse = Math.max(3, size * 0.36) * (1 + Math.sin(now / 240) * 0.25);
    dot(state.exit.x, state.exit.y, PALETTE.mint, pulse);
  }
  for (const s of state.sentries) {
    if (state.visible[Math.round(s.py) * maze.cols + Math.round(s.px)]) {
      dot(s.px, s.py, PALETTE.coral, Math.max(2.4, size * 0.3));
    }
  }
  dot(state.player.px, state.player.py, '#ffffff', Math.max(3, size * 0.38));
  ctx.strokeStyle = PALETTE.gold; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(o.x + (state.player.px + 0.5) * size,
          o.y + (state.player.py + 0.5) * size, Math.max(3.6, size * 0.46), 0, 7);
  ctx.stroke();
}
