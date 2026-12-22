// Lantern Drift GP — HUD, menus, countdown, results and pause screens.
// Everything is drawn on the same canvas; clickable regions are registered
// into game.buttons each frame for the mouse.

import {
  VIEW_WIDTH, VIEW_HEIGHT, TOTAL_LAPS, ITEMS, DIFFICULTIES, DRIFT_TIERS,
  MAX_SPEED, clamp, formatTime, ordinal,
} from './config.js';
import { TRACK_BUILDERS } from './tracks.js';
import { drawKart, drawMiniLantern, drawStar, roundedRect } from './render-karts.js';

const FONT = 'Arial, Helvetica, sans-serif';
const TRACK_CARDS = TRACK_BUILDERS.map((builder) => builder());

function panel(ctx, x, y, w, h, fill = 'rgba(10,7,36,0.78)') {
  ctx.save();
  ctx.fillStyle = fill;
  roundedRect(ctx, x, y, w, h, 18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,211,42,0.55)';
  ctx.lineWidth = 2;
  roundedRect(ctx, x, y, w, h, 18);
  ctx.stroke();
  ctx.restore();
}

function bigText(ctx, text, x, y, size, color = '#ffffff', align = 'left') {
  ctx.save();
  ctx.font = `900 ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.lineWidth = Math.max(3, size * 0.14);
  ctx.strokeStyle = 'rgba(8,5,30,0.9)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function labelText(ctx, text, x, y, size, color = '#c7d2fe', align = 'left', weight = 800) {
  ctx.save();
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function registerButton(game, x, y, w, h, action) {
  game.buttons.push({ x, y, w, h, action });
  const mouse = game.input.mouse;
  return mouse.x >= x && mouse.x <= x + w && mouse.y >= y && mouse.y <= y + h;
}

function drawButton(ctx, game, x, y, w, h, text, action, { primary = false, size = 26 } = {}) {
  const hovered = registerButton(game, x, y, w, h, action);
  ctx.save();
  const grad = ctx.createLinearGradient(0, y, 0, y + h);
  if (primary) {
    grad.addColorStop(0, hovered ? '#ff5e7a' : '#ff4757');
    grad.addColorStop(1, hovered ? '#e84118' : '#c81e3a');
  } else {
    grad.addColorStop(0, hovered ? 'rgba(76,60,160,0.95)' : 'rgba(43,32,99,0.92)');
    grad.addColorStop(1, hovered ? 'rgba(56,42,130,0.95)' : 'rgba(30,22,76,0.92)');
  }
  ctx.fillStyle = grad;
  roundedRect(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = hovered ? '#ffd32a' : 'rgba(255,255,255,0.35)';
  ctx.lineWidth = hovered ? 3 : 2;
  roundedRect(ctx, x, y, w, h, 14);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + w / 2, y + h / 2 + 1);
  ctx.restore();
  return hovered;
}

// ---------------------------------------------------------------------------
// Race HUD
// ---------------------------------------------------------------------------

export function drawHud(ctx, game) {
  const player = game.player;
  // Lap and time, top left.
  panel(ctx, 22, 20, 252, 118);
  labelText(ctx, game.track.shortName, 42, 50, 17, '#ffd32a');
  bigText(ctx, `LAP ${clamp(player.lap, 1, TOTAL_LAPS)}/${TOTAL_LAPS}`, 40, 98, 46);
  labelText(ctx, `TIME ${formatTime(game.raceTime)}`, 42, 126, 20, '#e0e7ff');
  if (player.bestLapTime) {
    labelText(ctx, `BEST ${formatTime(player.bestLapTime)}`, 168, 126, 16, '#a5b4fc');
  }

  // Position, top centre, huge.
  const posColor = player.rank === 1 ? '#ffd32a' : player.rank <= 3 ? '#7dd3fc' : '#ffffff';
  bigText(ctx, ordinal(player.rank), VIEW_WIDTH / 2 - 8, 92, 84, posColor, 'right');
  bigText(ctx, '/ 8', VIEW_WIDTH / 2 + 2, 92, 40, '#c7d2fe', 'left');
  labelText(ctx, 'POSITION', VIEW_WIDTH / 2, 118, 16, '#a5b4fc', 'center');

  drawMinimap(ctx, game);
  drawItemSlot(ctx, game);
  drawSpeedometer(ctx, game);
  drawDriftMeter(ctx, game);
  if (game.banner) drawBanner(ctx, game);
}

function drawMinimap(ctx, game) {
  const x = VIEW_WIDTH - 226;
  const y = 20;
  const w = 204;
  const h = 168;
  panel(ctx, x, y, w, h, 'rgba(10,7,36,0.66)');
  labelText(ctx, 'TRACK MAP', x + 16, y + 28, 15, '#ffd32a');
  const points = game.track.minimap;
  const plotX = x + 18;
  const plotY = y + 40;
  const plotW = w - 36;
  const plotH = h - 56;
  ctx.save();
  ctx.strokeStyle = 'rgba(224,231,255,0.9)';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  points.forEach((p, i) => {
    const px = plotX + p.x * plotW;
    const py = plotY + p.y * plotH;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,46,136,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Start line marker.
  const start = points[0];
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(plotX + start.x * plotW - 5, plotY + start.y * plotH - 2, 10, 4);
  // Racer dots; the player gets a white ring.
  for (const kart of game.karts) {
    const fraction = (((kart.progress % game.track.length) + game.track.length) % game.track.length) / game.track.length;
    const idx = Math.floor(fraction * points.length) % points.length;
    const p = points[idx];
    const px = plotX + p.x * plotW;
    const py = plotY + p.y * plotH;
    ctx.fillStyle = kart.racer.body;
    ctx.beginPath();
    ctx.arc(px, py, kart.isPlayer ? 7 : 5, 0, Math.PI * 2);
    ctx.fill();
    if (kart.isPlayer) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(px, py, 9.5, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawItemSlot(ctx, game) {
  const player = game.player;
  const x = 26;
  const y = VIEW_HEIGHT - 172;
  const size = 128;
  panel(ctx, x, y, size, size, 'rgba(10,7,36,0.8)');
  if (player.item) {
    const item = ITEMS[player.item];
    const pulse = 1 + Math.sin(game.time * 6) * 0.04;
    ctx.save();
    ctx.translate(x + size / 2, y + 56);
    ctx.scale(pulse, pulse);
    drawItemIcon(ctx, player.item, 0, 0, 74, game.time);
    ctx.restore();
    labelText(ctx, item.short, x + size / 2, y + 108, 21, item.color, 'center', 900);
    labelText(ctx, 'press E', x + size / 2, y + 126, 14, '#a5b4fc', 'center');
  } else {
    ctx.save();
    ctx.strokeStyle = 'rgba(199,210,254,0.4)';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 7]);
    roundedRect(ctx, x + 16, y + 14, size - 32, 72, 12);
    ctx.stroke();
    ctx.setLineDash([]);
    labelText(ctx, '?', x + size / 2, y + 66, 44, 'rgba(199,210,254,0.55)', 'center', 900);
    labelText(ctx, 'ITEM BOX', x + size / 2, y + 104, 17, '#a5b4fc', 'center', 900);
    labelText(ctx, 'drive through one', x + size / 2, y + 121, 13, '#818cf8', 'center');
  }
  // Coin count beside the slot.
  const coinX = x + size + 18;
  ctx.save();
  ctx.fillStyle = '#ffd32a';
  ctx.shadowColor = '#ffd32a';
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.arc(coinX + 16, y + size - 24, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.arc(coinX + 16, y + size - 24, 10.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fef3c7';
  drawStar(ctx, coinX + 16, y + size - 24, 7, game.time * 2);
  ctx.restore();
  bigText(ctx, `x ${player.coins}`, coinX + 40, y + size - 12, 30, '#ffd32a');
  if (player.shieldTimer > 0) labelText(ctx, 'SHIELD UP', coinX + 4, y + size - 52, 16, '#7dd3fc', 'left', 900);
  if (player.magnetTimer > 0) labelText(ctx, 'MAGNET ON', coinX + 4, y + size - 74, 16, '#ffd32a', 'left', 900);
}

function drawSpeedometer(ctx, game) {
  const player = game.player;
  const cx = VIEW_WIDTH - 132;
  const cy = VIEW_HEIGHT - 118;
  const radius = 96;
  const ratio = clamp(Math.abs(player.speed) / (MAX_SPEED * 1.4), 0, 1);
  ctx.save();
  ctx.fillStyle = 'rgba(10,7,36,0.72)';
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,211,42,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 14, 0, Math.PI * 2);
  ctx.stroke();
  // Arc from 135 degrees sweeping 270.
  const start = Math.PI * 0.75;
  const sweep = Math.PI * 1.5;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(99,102,241,0.45)';
  ctx.lineWidth = 15;
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 12, start, start + sweep);
  ctx.stroke();
  const grad = ctx.createLinearGradient(cx - radius, cy, cx + radius, cy);
  grad.addColorStop(0, '#22d3ee');
  grad.addColorStop(0.55, '#a3e635');
  grad.addColorStop(0.8, '#ffb020');
  grad.addColorStop(1, '#ff2e88');
  ctx.strokeStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 12, start, start + sweep * ratio);
  ctx.stroke();
  // Ticks.
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= 8; i++) {
    const angle = start + (sweep * i) / 8;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * (radius - 30), cy + Math.sin(angle) * (radius - 30));
    ctx.lineTo(cx + Math.cos(angle) * (radius - 22), cy + Math.sin(angle) * (radius - 22));
    ctx.stroke();
  }
  const kmh = Math.round(Math.abs(player.speed) / MAX_SPEED * 186);
  bigText(ctx, String(kmh), cx, cy + 22, 58, player.boostTimer > 0 ? '#ffb020' : '#ffffff', 'center');
  labelText(ctx, 'km/h', cx, cy + 48, 17, '#a5b4fc', 'center', 900);
  if (player.boostTimer > 0) labelText(ctx, 'BOOST!', cx, cy - 44, 20, '#ffb020', 'center', 900);
  ctx.restore();
}

function drawDriftMeter(ctx, game) {
  const player = game.player;
  if (!player.drift.active && player.boostTimer <= 0) return;
  const w = 264;
  const x = VIEW_WIDTH - w - 26;
  const y = VIEW_HEIGHT - 286;
  panel(ctx, x, y, w, 30, 'rgba(10,7,36,0.7)');
  if (player.drift.active) {
    const charge = clamp(player.drift.charge / DRIFT_TIERS[2].charge, 0, 1);
    const tier = player.drift.tier;
    ctx.save();
    ctx.fillStyle = tier >= 0 ? DRIFT_TIERS[tier].spark : '#64748b';
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur = tier >= 0 ? 14 : 0;
    roundedRect(ctx, x + 6, y + 6, (w - 12) * charge, 18, 9);
    ctx.fill();
    ctx.restore();
    labelText(ctx, tier >= 0 ? `DRIFT BOOST x${tier + 1} — RELEASE!` : 'DRIFTING...', x + w / 2, y - 10, 17,
      tier >= 0 ? DRIFT_TIERS[tier].spark : '#c7d2fe', 'center', 900);
  } else {
    ctx.save();
    ctx.fillStyle = '#ffb020';
    ctx.shadowColor = '#ffb020';
    ctx.shadowBlur = 14;
    roundedRect(ctx, x + 6, y + 6, (w - 12) * clamp(player.boostTimer / 2.4, 0, 1), 18, 9);
    ctx.fill();
    ctx.restore();
  }
}

function drawBanner(ctx, game) {
  const banner = game.banner;
  const age = game.time - banner.since;
  const pop = age < 0.18 ? 0.7 + (age / 0.18) * 0.3 : 1;
  const fade = clamp((banner.until - game.time) / 0.35, 0, 1);
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.translate(VIEW_WIDTH / 2, 196);
  ctx.scale(pop, pop);
  bigText(ctx, banner.text, 0, 0, 58, banner.color || '#ffd32a', 'center');
  if (banner.sub) labelText(ctx, banner.sub, 0, 34, 22, '#e0e7ff', 'center', 800);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Item icons (drawn, never emoji, so they render identically everywhere)
// ---------------------------------------------------------------------------

export function drawItemIcon(ctx, key, cx, cy, size, time = 0) {
  ctx.save();
  ctx.translate(cx, cy);
  const s = size;
  if (key === 'boost') {
    drawMiniLantern(ctx, 0, -s * 0.06, s * 0.34, '#ffb020', time);
    ctx.fillStyle = '#ff6b35';
    for (const dx of [-0.18, 0, 0.18]) {
      ctx.beginPath();
      ctx.moveTo(dx * s - s * 0.07, s * 0.3);
      ctx.quadraticCurveTo(dx * s, s * 0.62, dx * s + s * 0.07, s * 0.3);
      ctx.closePath();
      ctx.fill();
    }
  } else if (key === 'firecracker') {
    ctx.rotate(-0.18);
    ctx.fillStyle = '#e84118';
    roundedRect(ctx, -s * 0.2, -s * 0.42, s * 0.4, s * 0.84, s * 0.1);
    ctx.fill();
    ctx.fillStyle = '#ffd32a';
    ctx.fillRect(-s * 0.2, -s * 0.14, s * 0.4, s * 0.13);
    ctx.fillRect(-s * 0.2, s * 0.14, s * 0.4, s * 0.13);
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${s * 0.34}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', 0, 0);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = s * 0.05;
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.42);
    ctx.quadraticCurveTo(s * 0.22, -s * 0.62, s * 0.1, -s * 0.74);
    ctx.stroke();
    ctx.fillStyle = '#fef3c7';
    drawStar(ctx, s * 0.1, -s * 0.78, s * 0.16, time * 9);
  } else if (key === 'oil') {
    ctx.fillStyle = 'rgba(12,8,26,0.95)';
    ctx.beginPath();
    ctx.ellipse(0, s * 0.3, s * 0.46, s * 0.17, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#e84118';
    ctx.lineWidth = s * 0.05;
    ctx.beginPath();
    ctx.ellipse(0, s * 0.3, s * 0.38, s * 0.12, 0, Math.PI * 1.05, Math.PI * 1.9);
    ctx.stroke();
    // Chili pepper above the slick.
    ctx.save();
    ctx.rotate(0.7);
    ctx.fillStyle = '#ff2e2e';
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.42);
    ctx.quadraticCurveTo(s * 0.3, -s * 0.1, s * 0.05, s * 0.22);
    ctx.quadraticCurveTo(-s * 0.12, -s * 0.05, 0, -s * 0.42);
    ctx.fill();
    ctx.fillStyle = '#16a34a';
    ctx.beginPath();
    ctx.ellipse(0, -s * 0.44, s * 0.13, s * 0.07, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (key === 'shield') {
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = s * 0.06;
    ctx.fillStyle = 'rgba(125,211,252,0.22)';
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = s * 0.05;
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.32, Math.PI * 1.05, Math.PI * 1.55);
    ctx.stroke();
    ctx.fillStyle = '#e0f2fe';
    drawStar(ctx, s * 0.12, s * 0.1, s * 0.13, time * 3);
  } else if (key === 'magnet') {
    ctx.lineWidth = s * 0.24;
    ctx.strokeStyle = '#e84118';
    ctx.beginPath();
    ctx.arc(0, -s * 0.05, s * 0.3, Math.PI, 0);
    ctx.stroke();
    ctx.strokeStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(-s * 0.3, -s * 0.05);
    ctx.lineTo(-s * 0.3, s * 0.34);
    ctx.moveTo(s * 0.3, -s * 0.05);
    ctx.lineTo(s * 0.3, s * 0.34);
    ctx.stroke();
    ctx.fillStyle = '#ffd32a';
    for (const [dx, dy] of [[-0.42, 0.42], [0, 0.5], [0.42, 0.42]]) {
      ctx.beginPath();
      ctx.arc(dx * s, dy * s, s * 0.09, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Menu / countdown / pause / results
// ---------------------------------------------------------------------------

export function drawMenu(ctx, game) {
  // Dim the left half so the panel reads over the attract-mode race.
  const shadeGrad = ctx.createLinearGradient(0, 0, 760, 0);
  shadeGrad.addColorStop(0, 'rgba(6,3,26,0.88)');
  shadeGrad.addColorStop(0.8, 'rgba(6,3,26,0.62)');
  shadeGrad.addColorStop(1, 'rgba(6,3,26,0)');
  ctx.fillStyle = shadeGrad;
  ctx.fillRect(0, 0, 760, VIEW_HEIGHT);

  // Title with lantern dots.
  drawMiniLantern(ctx, 66, 74, 26, '#ff4757', game.time);
  drawMiniLantern(ctx, 622, 74, 26, '#ffb020', game.time + 2);
  bigText(ctx, 'LANTERN DRIFT', 344, 92, 66, '#ffd32a', 'center');
  bigText(ctx, 'GP', 344, 158, 66, '#ff2e88', 'center');
  labelText(ctx, 'NIGHT MARKET KART CUP — 8 racers, 3 laps, one alley shortcut per track', 344, 188, 16.5, '#c7d2fe', 'center');

  // Track cards.
  const cardX = 56;
  let cardY = 210;
  TRACK_CARDS.forEach((info, i) => {
    const selected = game.menu.trackIndex === i;
    const hovered = registerButton(game, cardX, cardY, 576, 84, `track:${i}`);
    ctx.save();
    ctx.fillStyle = selected ? 'rgba(124,45,18,0.88)' : hovered ? 'rgba(56,42,130,0.9)' : 'rgba(24,17,66,0.85)';
    roundedRect(ctx, cardX, cardY, 576, 84, 14);
    ctx.fill();
    ctx.strokeStyle = selected ? '#ffd32a' : 'rgba(199,210,254,0.35)';
    ctx.lineWidth = selected ? 3.5 : 2;
    roundedRect(ctx, cardX, cardY, 576, 84, 14);
    ctx.stroke();
    // Theme swatches.
    info.theme.edge.forEach((color, k) => {
      ctx.fillStyle = color;
      roundedRect(ctx, cardX + 18 + k * 30, cardY + 16, 24, 52, 6);
      ctx.fill();
    });
    labelText(ctx, `${i + 1}. ${info.name.toUpperCase()}`, cardX + 92, cardY + 36, 24, '#ffffff', 'left', 900);
    labelText(ctx, info.tagline, cardX + 92, cardY + 62, 14.5, '#c7d2fe');
    if (selected) labelText(ctx, 'SELECTED', cardX + 556, cardY + 36, 15, '#ffd32a', 'right', 900);
    ctx.restore();
    cardY += 96;
  });

  // Difficulty pills and start.
  labelText(ctx, 'DIFFICULTY', 56, cardY + 26, 16, '#ffd32a', 'left', 900);
  DIFFICULTIES.forEach((diff, i) => {
    const x = 190 + i * 150;
    const selected = game.menu.difficultyIndex === i;
    const hovered = registerButton(game, x, cardY + 2, 138, 40, `difficulty:${i}`);
    ctx.save();
    ctx.fillStyle = selected ? '#ff4757' : hovered ? 'rgba(76,60,160,0.95)' : 'rgba(43,32,99,0.92)';
    roundedRect(ctx, x, cardY + 2, 138, 40, 20);
    ctx.fill();
    ctx.strokeStyle = selected ? '#ffd32a' : 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 2;
    roundedRect(ctx, x, cardY + 2, 138, 40, 20);
    ctx.stroke();
    labelText(ctx, diff.name, x + 69, cardY + 29, 19, '#ffffff', 'center', 900);
    ctx.restore();
  });

  drawButton(ctx, game, 56, cardY + 56, 360, 64, 'START RACE', 'start', { primary: true, size: 32 });
  drawButton(ctx, game, 432, cardY + 56, 200, 64, game.muted ? 'SOUND OFF' : 'SOUND ON', 'mute', { size: 21 });

  labelText(ctx, 'Drive: WASD / arrows    Drift: SPACE or SHIFT (hold, then release for boost)', 56, VIEW_HEIGHT - 40, 16, '#e0e7ff');
  labelText(ctx, 'Item: E or ENTER    Pause: P    Restart: R    Mute: M    Mouse works on every menu', 56, VIEW_HEIGHT - 16, 16, '#a5b4fc');
}

export function drawCountdown(ctx, game) {
  const phase = game.countdown.phase; // 3,2,1,0 = GO
  // Start lights.
  const cx = VIEW_WIDTH / 2;
  panel(ctx, cx - 130, 128, 260, 76, 'rgba(10,7,36,0.85)');
  for (let i = 0; i < 3; i++) {
    const lit = phase === 0 ? true : i < 3 - phase + 1 && phase <= 3;
    const color = phase === 0 ? '#22c55e' : lit ? '#ff3355' : 'rgba(100,116,139,0.5)';
    ctx.save();
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = lit || phase === 0 ? 26 : 0;
    ctx.beginPath();
    ctx.arc(cx - 72 + i * 72, 166, 27, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const text = phase === 0 ? 'GO!' : String(phase);
  const color = phase === 0 ? '#4ade80' : '#ffd32a';
  const scale = 1 + Math.max(0, game.countdown.flash) * 0.35;
  ctx.save();
  ctx.translate(cx, 316);
  ctx.scale(scale, scale);
  bigText(ctx, text, 0, 0, 116, color, 'center');
  ctx.restore();
  labelText(ctx, `${game.track.name} — ${TOTAL_LAPS} laps. Hold W to rev, drift the corners, grab the boxes.`,
    cx, 356, 21, '#e0e7ff', 'center', 800);
}

export function drawPause(ctx, game) {
  ctx.fillStyle = 'rgba(6,3,26,0.66)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  const x = VIEW_WIDTH / 2 - 230;
  const y = 170;
  panel(ctx, x, y, 460, 380, 'rgba(12,8,42,0.94)');
  bigText(ctx, 'PAUSED', VIEW_WIDTH / 2, y + 78, 56, '#ffd32a', 'center');
  drawButton(ctx, game, x + 60, y + 112, 340, 58, 'RESUME', 'resume', { primary: true, size: 27 });
  drawButton(ctx, game, x + 60, y + 186, 340, 58, 'RESTART RACE', 'restart', { size: 25 });
  drawButton(ctx, game, x + 60, y + 260, 340, 58, 'QUIT TO MENU', 'quit', { size: 25 });
  labelText(ctx, 'P / ESC resume — R restart', VIEW_WIDTH / 2, y + 356, 16, '#a5b4fc', 'center');
}

export function drawResults(ctx, game) {
  const standings = game.standings;
  const player = game.player;
  const x = 676;
  const y = 54;
  const w = 572;
  const h = 612;
  panel(ctx, x, y, w, h, 'rgba(10,7,42,0.9)');
  const won = player.rank === 1;
  bigText(ctx, won ? 'YOU WIN!' : `FINISHED ${ordinal(player.rank).toUpperCase()}`, x + w / 2, y + 58, 52,
    won ? '#ffd32a' : '#ffffff', 'center');
  labelText(ctx, `${game.track.shortName} — ${formatTime(player.finishTime ?? game.raceTime)} — best ${formatTime(player.bestLapTime)} — coins x${player.coins}`,
    x + w / 2, y + 84, 17, '#c7d2fe', 'center');

  // Podium: 2nd, 1st, 3rd blocks with the karts standing on them.
  const podiumBase = y + 286;
  const slots = [
    { place: 2, cx: x + 126, blockH: 66, color: '#94a3b8' },
    { place: 1, cx: x + w / 2, blockH: 98, color: '#facc15' },
    { place: 3, cx: x + w - 126, blockH: 46, color: '#d97706' },
  ];
  for (const slot of slots) {
    const kart = standings[slot.place - 1];
    if (!kart) continue;
    ctx.save();
    ctx.fillStyle = slot.color;
    roundedRect(ctx, slot.cx - 74, podiumBase - slot.blockH, 148, slot.blockH, 8);
    ctx.fill();
    ctx.fillStyle = 'rgba(10,7,36,0.85)';
    ctx.font = `900 44px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(slot.place), slot.cx, podiumBase - slot.blockH / 2);
    ctx.restore();
    drawKart(ctx, slot.cx, podiumBase - slot.blockH - 4, slot.place === 1 ? 140 : 118, kart.racer, {
      time: game.time, number: kart.gridSlot, boost: slot.place === 1,
    });
    labelText(ctx, kart.racer.name, slot.cx, podiumBase + 26, 19, kart.isPlayer ? '#ffd32a' : '#ffffff', 'center', 900);
  }

  // Full standings.
  let rowY = podiumBase + 50;
  standings.forEach((kart, i) => {
    const isPlayer = kart.isPlayer;
    if (isPlayer) {
      ctx.fillStyle = 'rgba(255,211,42,0.16)';
      roundedRect(ctx, x + 28, rowY - 21, w - 56, 30, 8);
      ctx.fill();
    }
    ctx.fillStyle = kart.racer.body;
    roundedRect(ctx, x + 40, rowY - 17, 22, 22, 5);
    ctx.fill();
    labelText(ctx, `${i + 1}.`, x + 74, rowY, 19, '#a5b4fc', 'left', 900);
    labelText(ctx, kart.racer.name, x + 112, rowY, 20, isPlayer ? '#ffd32a' : '#ffffff', 'left', 900);
    const detail = kart.finishTime != null
      ? formatTime(kart.finishTime)
      : `+${Math.max(0, Math.round((standings[0].progress - kart.progress) / 900))}m back`;
    labelText(ctx, detail, x + w - 44, rowY, 18, '#c7d2fe', 'right');
    rowY += 28;
  });

  drawButton(ctx, game, x + 36, y + h - 76, 268, 56, 'RACE AGAIN', 'again', { primary: true, size: 25 });
  drawButton(ctx, game, x + w - 304, y + h - 76, 268, 56, 'CHANGE TRACK', 'quit', { size: 25 });
}
