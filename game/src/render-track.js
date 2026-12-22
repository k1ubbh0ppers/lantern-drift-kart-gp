// Lantern Drift GP — pseudo-3D scene renderer.
// Segment-road projection (OutRun style): the road is a loop of segments, each
// projected from a chase camera, painted far-to-near with fog, then roadside
// sprites, item boxes, coins, hazards, rival karts and particles are placed
// into the same projection so everything sits on the road it belongs to.

import {
  VIEW_WIDTH, VIEW_HEIGHT, SEGMENT_LENGTH, ROAD_WIDTH, CAMERA_HEIGHT,
  CAMERA_DEPTH, DRAW_DISTANCE, FOG_DENSITY, PLAYER_Z, clamp, mixColor, mulberry32,
} from './config.js';
import { findSegment, segmentProgressPercent } from './tracks.js';
import { drawKart, drawMiniLantern, drawStar, roundedRect, shade } from './render-karts.js';

const SPRITE_WORLD_WIDTH = {
  stall: 980, lanternPole: 400, shopHouse: 1650, crateStack: 620,
  willow: 1180, boat: 1450, stoneLantern: 500, pavilion: 1750,
  pine: 920, stackedHouse: 1550,
};
const KART_WORLD_WIDTH = 800;

function project(point, cameraX, cameraY, cameraZ, worldY, worldZ) {
  point.camera.x = -cameraX;
  point.camera.y = worldY - cameraY;
  point.camera.z = worldZ - cameraZ;
  point.screen.scale = CAMERA_DEPTH / Math.max(1, point.camera.z);
  point.screen.x = Math.round(VIEW_WIDTH / 2 + point.screen.scale * point.camera.x * VIEW_WIDTH / 2);
  point.screen.y = Math.round(VIEW_HEIGHT / 2 - point.screen.scale * point.camera.y * VIEW_HEIGHT / 2);
  point.screen.w = Math.round(point.screen.scale * ROAD_WIDTH * VIEW_WIDTH / 2);
}

function polygon(ctx, x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x3, y3);
  ctx.lineTo(x4, y4);
  ctx.closePath();
  ctx.fill();
}

function exponentialFog(distance, density) {
  return 1 - Math.pow(Math.E, -(distance * distance * density));
}

// Main entry. game: { track, karts, cameraKart, player, field, time, skyOffset,
//                     shakeX, shakeY, showPlayerKart, revving, frame }
export function renderScene(ctx, game) {
  const { track, cameraKart } = game;
  const segments = track.segments;
  const cameraZ = cameraKart.progress - PLAYER_Z;
  const baseSegment = findSegment(track, cameraZ);
  const basePercent = segmentProgressPercent(track, cameraZ);
  const playerSegment = findSegment(track, cameraKart.progress);
  const playerPercent = segmentProgressPercent(track, cameraKart.progress);
  const playerY = playerSegment.y1 + (playerSegment.y2 - playerSegment.y1) * playerPercent;
  const cameraY = CAMERA_HEIGHT + playerY;
  const cameraZLap = ((cameraZ % track.length) + track.length) % track.length;

  ctx.save();
  if (game.shakeX || game.shakeY) ctx.translate(game.shakeX || 0, game.shakeY || 0);

  drawSky(ctx, game);

  // --- project and paint the road, near to far, tracking the hill clip line ---
  let maxY = VIEW_HEIGHT;
  let x = 0;
  let dx = -(baseSegment.curve * basePercent);
  const drawn = [];
  for (let n = 0; n < DRAW_DISTANCE; n++) {
    const segment = segments[(baseSegment.index + n) % segments.length];
    segment.looped = segment.index < baseSegment.index;
    segment.fog = exponentialFog(n / DRAW_DISTANCE, FOG_DENSITY);
    segment.clip = maxY;
    segment.projectedFrame = game.frame;
    const zOffset = segment.looped ? track.length : 0;
    project(segment.p1, cameraKart.x * ROAD_WIDTH - x, cameraY, cameraZLap, segment.y1, segment.z1 + zOffset);
    project(segment.p2, cameraKart.x * ROAD_WIDTH - x - dx, cameraY, cameraZLap, segment.y2, segment.z2 + zOffset);
    x += dx;
    dx += segment.curve;
    if (segment.p1.camera.z <= CAMERA_DEPTH || segment.p2.screen.y >= segment.p1.screen.y || segment.p2.screen.y >= maxY) {
      continue;
    }
    drawSegment(ctx, track, segment);
    drawn.push(segment);
    maxY = segment.p1.screen.y;
  }

  // Group dynamic things by segment so they paint in road order.
  const kartsBySegment = groupBySegment(track, game.karts.filter((k) => k !== cameraKart));
  const hazardsBySegment = groupBySegment(track, game.field.hazards);
  const shotsBySegment = groupBySegment(track, game.field.projectiles);

  // --- sprites and racers, far to near ------------------------------------------
  for (let n = drawn.length - 1; n >= 0; n--) {
    const segment = drawn[n];
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, VIEW_WIDTH, segment.clip);
    ctx.clip();
    ctx.globalAlpha = clamp(1 - segment.fog * 0.5, 0.45, 1);

    for (const sprite of segment.sprites) drawSprite(ctx, game, segment, sprite);
    drawCoinsAndBoxes(ctx, game, segment);

    for (const slick of hazardsBySegment.get(segment.index) || []) drawOilSlick(ctx, game, segment, slick);
    for (const shot of shotsBySegment.get(segment.index) || []) drawFirecracker(ctx, game, segment, shot);
    for (const kart of kartsBySegment.get(segment.index) || []) drawRivalKart(ctx, game, segment, kart);
    ctx.restore();
  }

  drawParticles(ctx, game);

  // --- the camera kart, big at the bottom of the frame ----------------------------
  if (game.showPlayerKart) {
    const bounce = Math.abs(cameraKart.speed) > 200 && !cameraKart.offroad
      ? Math.sin(game.time * 26) * 2.2 * clamp(Math.abs(cameraKart.speed) / 12400, 0, 1)
      : 0;
    const shake = cameraKart.offroad && Math.abs(cameraKart.speed) > 1500
      ? Math.sin(game.time * 55) * 5
      : 0;
    const kartWidth = 296;
    drawKart(ctx, VIEW_WIDTH / 2 + cameraKart.steerVisual * 26 + shake, VIEW_HEIGHT - 14 + bounce, kartWidth, cameraKart.racer, {
      steer: cameraKart.steerVisual,
      driftDir: cameraKart.drift.active ? cameraKart.drift.dir : 0,
      spinning: cameraKart.spinTimer > 0,
      spinAngle: cameraKart.spinAngle,
      boost: cameraKart.boostTimer > 0,
      shield: cameraKart.shieldTimer > 0,
      magnet: cameraKart.magnetTimer > 0,
      time: game.time,
      hopHeight: cameraKart.hopHeight * 0.55,
      revving: game.revving,
      number: cameraKart.gridSlot,
    });
  }

  if (cameraKart.boostTimer > 0 && game.showPlayerKart) drawSpeedStreaks(ctx, game.time);
  drawVignette(ctx);
  ctx.restore();
}

function groupBySegment(track, things) {
  const map = new Map();
  for (const thing of things) {
    const index = findSegment(track, thing.progress).index;
    if (!map.has(index)) map.set(index, []);
    map.get(index).push(thing);
  }
  return map;
}

// Interpolate a segment's projection at a thing's exact progress.
function placeOnSegment(track, segment, progress, lateralX, height = 0) {
  const percent = segmentProgressPercent(track, progress);
  const sx = segment.p1.screen.x + (segment.p2.screen.x - segment.p1.screen.x) * percent;
  const sy = segment.p1.screen.y + (segment.p2.screen.y - segment.p1.screen.y) * percent;
  const sw = segment.p1.screen.w + (segment.p2.screen.w - segment.p1.screen.w) * percent;
  const scale = segment.p1.screen.scale + (segment.p2.screen.scale - segment.p1.screen.scale) * percent;
  return {
    x: sx + lateralX * sw,
    y: sy - height * scale * VIEW_HEIGHT / 2,
    roadHalfWidth: sw,
    scale,
  };
}

// ---------------------------------------------------------------------------
// Road bands
// ---------------------------------------------------------------------------

function drawSegment(ctx, track, segment) {
  const theme = track.theme;
  const p1 = segment.p1.screen;
  const p2 = segment.p2.screen;
  const fog = segment.fog;
  const group = segment.colorGroup;

  // Ground / plaza / riverbank band.
  ctx.fillStyle = mixColor(theme.ground[group], theme.fog, fog);
  ctx.fillRect(0, p2.y, VIEW_WIDTH, p1.y - p2.y);

  // Shortcut alley: a glowing side lane past the road edge.
  if (segment.shortcut !== 0) {
    const side = segment.shortcut;
    const inner1 = p1.x + side * p1.w * 1.04;
    const outer1 = p1.x + side * p1.w * 1.82;
    const inner2 = p2.x + side * p2.w * 1.04;
    const outer2 = p2.x + side * p2.w * 1.82;
    polygon(ctx, inner1, p1.y, outer1, p1.y, outer2, p2.y, inner2, p2.y,
      mixColor(group ? '#4c1d95' : '#5b21b6', theme.fog, fog));
    // Chevron edge so the alley reads as a route, not scenery.
    polygon(ctx, outer1, p1.y, outer1 + side * p1.w * 0.07, p1.y,
      outer2 + side * p2.w * 0.07, p2.y, outer2, p2.y,
      mixColor('#facc15', theme.fog, fog));
    if (segment.ramp) {
      polygon(ctx, inner1, p1.y, outer1, p1.y, outer2, p2.y - (p1.y - p2.y) * 1.6, inner2, p2.y - (p1.y - p2.y) * 1.6,
        mixColor('#f97316', theme.fog, fog));
    }
  }

  // Neon edge strips.
  const edgeW1 = p1.w * 0.085;
  const edgeW2 = p2.w * 0.085;
  const edgeColor = mixColor(theme.edge[group], theme.fog, fog);
  polygon(ctx, p1.x - p1.w - edgeW1, p1.y, p1.x - p1.w, p1.y, p2.x - p2.w, p2.y, p2.x - p2.w - edgeW2, p2.y, edgeColor);
  polygon(ctx, p1.x + p1.w + edgeW1, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x + p2.w + edgeW2, p2.y, edgeColor);

  // Asphalt.
  polygon(ctx, p1.x - p1.w, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x - p2.w, p2.y,
    mixColor(theme.road[group], theme.fog, fog));

  // Centre dashes on alternate bands, plus faint lane guides either side so
  // the surface reads as a road at speed.
  if (group === 0) {
    const dashW1 = p1.w * 0.035;
    const dashW2 = p2.w * 0.035;
    polygon(ctx, p1.x - dashW1, p1.y, p1.x + dashW1, p1.y, p2.x + dashW2, p2.y, p2.x - dashW2, p2.y,
      mixColor(theme.lane, theme.fog, fog));
    for (const laneX of [-0.52, 0.52]) {
      const lw1 = p1.w * 0.016;
      const lw2 = p2.w * 0.016;
      polygon(ctx,
        p1.x + laneX * p1.w - lw1, p1.y, p1.x + laneX * p1.w + lw1, p1.y,
        p2.x + laneX * p2.w + lw2, p2.y, p2.x + laneX * p2.w - lw2, p2.y,
        mixColor('#8b93c9', theme.fog, fog));
    }
  }

  // Start / finish checker line.
  if (segment.index === 0) {
    const cols = 10;
    for (let c = 0; c < cols; c++) {
      const t1 = -1 + (c * 2) / cols;
      const t2 = -1 + ((c + 1) * 2) / cols;
      polygon(ctx,
        p1.x + t1 * p1.w, p1.y, p1.x + t2 * p1.w, p1.y,
        p2.x + t2 * p2.w, p2.y, p2.x + t1 * p2.w, p2.y,
        c % 2 === 0 ? '#f8fafc' : '#111827');
    }
  }
}

// ---------------------------------------------------------------------------
// Sky, skyline, festival wheel
// ---------------------------------------------------------------------------

const STAR_FIELD = (() => {
  const rand = mulberry32(4242);
  return Array.from({ length: 170 }, () => ({ x: rand(), y: rand() * 0.52, r: 0.6 + rand() * 1.7, tw: rand() * 6 }));
})();
const SKY_LANTERNS = (() => {
  const rand = mulberry32(90210);
  return Array.from({ length: 22 }, () => ({ x: rand(), y: rand() * 0.5, s: 3.5 + rand() * 6, drift: 0.4 + rand() }));
})();
const SKYLINE = (() => {
  const rand = mulberry32(1357);
  const buildings = [];
  let x = 0;
  while (x < 1.4) {
    const w = 0.03 + rand() * 0.055;
    buildings.push({ x, w, h: 0.10 + rand() * 0.20, seed: rand() });
    x += w + 0.004;
  }
  return buildings;
})();

function drawSky(ctx, game) {
  const theme = game.track.theme;
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_HEIGHT * 0.62);
  grad.addColorStop(0, theme.sky[0]);
  grad.addColorStop(0.42, theme.sky[1]);
  grad.addColorStop(0.74, theme.sky[2]);
  grad.addColorStop(1, theme.sky[3]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);

  const offset = game.skyOffset || 0;
  // Stars.
  for (const star of STAR_FIELD) {
    const sx = (((star.x - offset * 0.012) % 1) + 1) % 1 * VIEW_WIDTH;
    ctx.globalAlpha = 0.45 + 0.55 * Math.abs(Math.sin(game.time * 1.4 + star.tw));
    ctx.fillStyle = '#e0e7ff';
    ctx.beginPath();
    ctx.arc(sx, star.y * VIEW_HEIGHT, star.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Moon with a warm halo.
  const moonX = VIEW_WIDTH * 0.71 - offset * 6 % 200;
  const moonY = 92;
  const halo = ctx.createRadialGradient(moonX, moonY, 10, moonX, moonY, 130);
  halo.addColorStop(0, 'rgba(254,243,199,0.55)');
  halo.addColorStop(1, 'rgba(254,243,199,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(moonX - 140, moonY - 140, 280, 280);
  ctx.fillStyle = '#fef3c7';
  ctx.beginPath();
  ctx.arc(moonX, moonY, 40, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(217,180,120,0.5)';
  for (const [cx, cy, cr] of [[-12, -6, 8], [14, 10, 6], [4, -18, 5]]) {
    ctx.beginPath();
    ctx.arc(moonX + cx, moonY + cy, cr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Floating sky lanterns rising over the festival.
  for (const lantern of SKY_LANTERNS) {
    const rise = (game.time * 0.008 * lantern.drift + lantern.y) % 0.58;
    const lx = (((lantern.x - offset * 0.02) % 1) + 1) % 1 * VIEW_WIDTH;
    const ly = VIEW_HEIGHT * (0.58 - rise);
    drawMiniLantern(ctx, lx, ly, lantern.s, lantern.s > 11 ? '#ff9e57' : '#ffb020', game.time + lantern.x * 9);
  }

  drawFestivalWheel(ctx, game, offset);
  drawSkyline(ctx, game, offset);

  // Horizon glow where the road vanishes.
  const glow = ctx.createLinearGradient(0, VIEW_HEIGHT * 0.34, 0, VIEW_HEIGHT * 0.58);
  glow.addColorStop(0, 'rgba(255,126,71,0)');
  glow.addColorStop(1, 'rgba(255,126,71,0.34)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, VIEW_HEIGHT * 0.34, VIEW_WIDTH, VIEW_HEIGHT * 0.24);
}

function drawFestivalWheel(ctx, game, offset) {
  const cx = VIEW_WIDTH * 0.13 - (offset * 10 % 160);
  const cy = VIEW_HEIGHT * 0.34;
  const radius = 118;
  ctx.save();
  ctx.strokeStyle = 'rgba(34,211,238,0.75)';
  ctx.lineWidth = 3;
  ctx.shadowColor = '#22d3ee';
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.72, 0, Math.PI * 2);
  ctx.stroke();
  ctx.shadowBlur = 0;
  const spin = game.time * 0.12;
  const cabinColors = ['#ff2e88', '#ffd32a', '#22d3ee', '#a3e635', '#ff9ff3', '#fb923c'];
  for (let i = 0; i < 12; i++) {
    const angle = spin + (i * Math.PI * 2) / 12;
    const px = cx + Math.cos(angle) * radius;
    const py = cy + Math.sin(angle) * radius;
    ctx.strokeStyle = 'rgba(224,231,255,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(px, py);
    ctx.stroke();
    ctx.fillStyle = cabinColors[i % cabinColors.length];
    ctx.shadowColor = cabinColors[i % cabinColors.length];
    ctx.shadowBlur = 10;
    roundedRect(ctx, px - 11, py - 2, 22, 18, 5);
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  ctx.strokeStyle = 'rgba(148,163,255,0.8)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx - 62, VIEW_HEIGHT * 0.58);
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + 62, VIEW_HEIGHT * 0.58);
  ctx.stroke();
  ctx.restore();
}

function drawSkyline(ctx, game, offset) {
  const baseY = VIEW_HEIGHT * 0.585;
  const shift = ((offset * 26) % VIEW_WIDTH + VIEW_WIDTH) % VIEW_WIDTH;
  for (let copy = -1; copy <= 1; copy++) {
    for (const building of SKYLINE) {
      const bx = building.x * VIEW_WIDTH - shift + copy * VIEW_WIDTH * 1.4;
      if (bx > VIEW_WIDTH || bx + building.w * VIEW_WIDTH < 0) continue;
      const bw = building.w * VIEW_WIDTH;
      const bh = building.h * VIEW_HEIGHT;
      ctx.fillStyle = '#150b33';
      ctx.fillRect(bx, baseY - bh, bw, bh);
      // Lit windows, seeded per building.
      const rand = mulberry32(Math.floor(building.seed * 100000));
      const cols = Math.max(2, Math.floor(bw / 15));
      const rows = Math.max(3, Math.floor(bh / 17));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (rand() < 0.42) {
            ctx.fillStyle = rand() < 0.75 ? 'rgba(255,211,106,0.95)' : 'rgba(125,211,252,0.9)';
            ctx.fillRect(bx + 4 + c * (bw - 8) / cols, baseY - bh + 6 + r * (bh - 12) / rows, 5, 7);
          }
        }
      }
      // Rooftop lantern.
      drawMiniLantern(ctx, bx + bw / 2, baseY - bh - 9, 8, '#ff7e47', game.time + building.seed * 8);
    }
  }
}

// ---------------------------------------------------------------------------
// Roadside sprites
// ---------------------------------------------------------------------------

function drawSprite(ctx, game, segment, sprite) {
  const p1 = segment.p1.screen;
  if (sprite.type === 'startArch' || sprite.type === 'festivalArch') {
    drawArch(ctx, game, segment, sprite.type === 'startArch');
    return;
  }
  if (sprite.type === 'lanternString') {
    drawLanternString(ctx, game, segment, sprite.seed);
    return;
  }
  const worldW = SPRITE_WORLD_WIDTH[sprite.type] || 1200;
  const destW = p1.scale * worldW * VIEW_WIDTH / 2;
  if (destW < 3 || destW > VIEW_WIDTH * 1.6) return;
  const destX = p1.x + p1.scale * sprite.offset * ROAD_WIDTH * VIEW_WIDTH / 2;
  const destY = p1.y;
  const painter = SPRITE_PAINTERS[sprite.type];
  if (painter) painter(ctx, destX, destY, destW, sprite.seed, game.time);
}

function drawArch(ctx, game, segment, isStart) {
  const p1 = segment.p1.screen;
  const halfSpan = p1.w * 1.34;
  const height = p1.w * (isStart ? 1.62 : 1.34);
  if (height < 14) return;
  const leftX = p1.x - halfSpan;
  const rightX = p1.x + halfSpan;
  const topY = p1.y - height;
  const pillarW = Math.max(4, p1.w * 0.17);

  // Pillars with lantern stacks.
  for (const px of [leftX, rightX]) {
    ctx.fillStyle = '#7c2d12';
    ctx.fillRect(px - pillarW / 2, topY, pillarW, height);
    ctx.fillStyle = '#b45309';
    ctx.fillRect(px - pillarW / 2, topY, pillarW * 0.36, height);
    const lanterns = isStart ? 4 : 3;
    for (let i = 0; i < lanterns; i++) {
      const ly = topY + height * (0.22 + i * 0.22);
      drawMiniLantern(ctx, px, ly, Math.max(5, p1.w * 0.11), i % 2 ? '#ff4757' : '#ffb020', game.time + i);
    }
  }
  // Double beam and roof tiles.
  ctx.fillStyle = '#991b1b';
  ctx.fillRect(leftX - pillarW, topY - pillarW * 0.4, halfSpan * 2 + pillarW * 2, pillarW * 0.85);
  ctx.fillStyle = '#1e3a5f';
  ctx.beginPath();
  ctx.moveTo(leftX - pillarW * 1.7, topY - pillarW * 0.4);
  ctx.quadraticCurveTo(p1.x, topY - pillarW * 2.1, rightX + pillarW * 1.7, topY - pillarW * 0.4);
  ctx.lineTo(rightX + pillarW * 1.2, topY - pillarW * 1.05);
  ctx.quadraticCurveTo(p1.x, topY - pillarW * 2.6, leftX - pillarW * 1.2, topY - pillarW * 1.05);
  ctx.closePath();
  ctx.fill();
  // Hanging lanterns under the beam.
  const hang = isStart ? 9 : 7;
  for (let i = 0; i < hang; i++) {
    const t = i / (hang - 1);
    const lx = leftX + (rightX - leftX) * t;
    const sag = Math.sin(t * Math.PI) * p1.w * 0.10;
    drawMiniLantern(ctx, lx, topY + pillarW * 0.9 + sag, Math.max(4, p1.w * 0.085),
      ['#ffb020', '#ff4757', '#ff9ff3', '#22d3ee'][i % 4], game.time + i * 0.7);
  }
  // Banner.
  const bannerW = halfSpan * (isStart ? 1.34 : 1.05);
  const bannerH = Math.max(12, p1.w * 0.34);
  const bannerY = topY + pillarW * 0.55;
  ctx.fillStyle = isStart ? '#7c2d12' : '#312e81';
  roundedRect(ctx, p1.x - bannerW / 2, bannerY, bannerW, bannerH, bannerH * 0.24);
  ctx.fill();
  ctx.strokeStyle = '#ffd32a';
  ctx.lineWidth = Math.max(1.5, bannerH * 0.06);
  roundedRect(ctx, p1.x - bannerW / 2, bannerY, bannerW, bannerH, bannerH * 0.24);
  ctx.stroke();
  ctx.fillStyle = '#fef3c7';
  ctx.font = `900 ${bannerH * 0.62}px Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(isStart ? 'LANTERN DRIFT GP' : 'FESTIVAL', p1.x, bannerY + bannerH * 0.54);
}

function drawLanternString(ctx, game, segment, seed) {
  const p1 = segment.p1.screen;
  const halfSpan = p1.w * 1.5;
  const topY = p1.y - p1.w * 1.28;
  if (p1.w < 26) return;
  ctx.strokeStyle = 'rgba(15,10,40,0.85)';
  ctx.lineWidth = Math.max(1, p1.w * 0.012);
  ctx.beginPath();
  ctx.moveTo(p1.x - halfSpan, topY);
  ctx.quadraticCurveTo(p1.x, topY + p1.w * 0.34, p1.x + halfSpan, topY);
  ctx.stroke();
  const colors = ['#ffb020', '#ff4757', '#ff9ff3', '#22d3ee', '#a3e635'];
  for (let i = 0; i < 9; i++) {
    const t = (i + 0.5) / 9;
    const lx = p1.x - halfSpan + halfSpan * 2 * t;
    const ly = topY + Math.sin(t * Math.PI) * p1.w * 0.17 + p1.w * 0.05;
    drawMiniLantern(ctx, lx, ly, Math.max(3.5, p1.w * 0.075), colors[(i + Math.floor(seed * 5)) % colors.length], game.time + i);
  }
}

const AWNING_COLORS = ['#ff4757', '#ff9f43', '#1dd1a1', '#54a0ff', '#f368e0', '#f7b731'];

const SPRITE_PAINTERS = {
  lanternPole(ctx, x, y, w, seed, time) {
    const h = w * 4.4;
    ctx.fillStyle = '#2d1b4e';
    ctx.fillRect(x - w * 0.05, y - h, w * 0.1, h);
    ctx.fillRect(x - w * 0.42, y - h, w * 0.84, w * 0.09);
    const colors = ['#ffb020', '#ff4757', '#ff9ff3'];
    for (let i = 0; i < 3; i++) {
      drawMiniLantern(ctx, x + (i - 1) * w * 0.34, y - h + w * 0.34, w * 0.30, colors[(i + Math.floor(seed * 3)) % 3], time + seed * 7 + i);
    }
  },

  stall(ctx, x, y, w, seed, time) {
    const h = w * 0.92;
    const awning = AWNING_COLORS[Math.floor(seed * AWNING_COLORS.length) % AWNING_COLORS.length];
    // Counter and body.
    ctx.fillStyle = '#5b3a29';
    ctx.fillRect(x - w * 0.46, y - h * 0.52, w * 0.92, h * 0.52);
    ctx.fillStyle = '#7c4a2d';
    ctx.fillRect(x - w * 0.5, y - h * 0.58, w, h * 0.1);
    // Goods on the counter: glowing jars and skewers.
    const goods = ['#ffd32a', '#ff6b35', '#1dd1a1', '#ff9ff3', '#54a0ff'];
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = goods[(i + Math.floor(seed * 5)) % goods.length];
      ctx.shadowColor = goods[(i + Math.floor(seed * 5)) % goods.length];
      ctx.shadowBlur = w * 0.03;
      roundedRect(ctx, x - w * 0.4 + i * w * 0.17, y - h * 0.72, w * 0.12, h * 0.15, w * 0.03);
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    // Posts and striped awning.
    ctx.fillStyle = '#3f2a1d';
    ctx.fillRect(x - w * 0.48, y - h, w * 0.06, h * 0.45);
    ctx.fillRect(x + w * 0.42, y - h, w * 0.06, h * 0.45);
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 ? '#fef9c3' : awning;
      ctx.beginPath();
      const x0 = x - w * 0.56 + (i * w * 1.12) / 6;
      const x1 = x - w * 0.56 + ((i + 1) * w * 1.12) / 6;
      ctx.moveTo(x0, y - h * 0.82);
      ctx.lineTo(x1, y - h * 0.82);
      ctx.lineTo(x1 - w * 0.05, y - h * 1.04);
      ctx.lineTo(x0 - w * 0.05, y - h * 1.04);
      ctx.closePath();
      ctx.fill();
    }
    // Scalloped awning edge and hanging lanterns.
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 ? awning : '#fef9c3';
      ctx.beginPath();
      ctx.arc(x - w * 0.47 + i * w * 0.187, y - h * 0.82, w * 0.093, 0, Math.PI);
      ctx.fill();
    }
    drawMiniLantern(ctx, x - w * 0.4, y - h * 0.68, w * 0.11, '#ffb020', time + seed * 9);
    drawMiniLantern(ctx, x + w * 0.4, y - h * 0.68, w * 0.11, '#ff4757', time + seed * 5);
  },

  crateStack(ctx, x, y, w, seed, time) {
    const colors = ['#b45309', '#92400e', '#d97706'];
    const boxes = [[-0.34, 0, 0.62], [0.05, 0, 0.55], [-0.16, -0.52, 0.58], [0.08, -1.0, 0.44]];
    boxes.forEach(([bx, by, bs], i) => {
      ctx.fillStyle = colors[(i + Math.floor(seed * 3)) % colors.length];
      roundedRect(ctx, x + bx * w, y + by * w - bs * w, bs * w, bs * w, w * 0.03);
      ctx.fill();
      ctx.strokeStyle = 'rgba(60,30,8,0.7)';
      ctx.lineWidth = Math.max(1, w * 0.02);
      ctx.strokeRect(x + bx * w + bs * w * 0.12, y + by * w - bs * w * 0.88, bs * w * 0.76, bs * w * 0.76);
    });
    drawMiniLantern(ctx, x + w * 0.3, y - w * 1.52, w * 0.16, '#ffb020', time + seed * 4);
  },

  shopHouse(ctx, x, y, w, seed, time) {
    const h = w * (1.05 + seed * 0.5);
    const wall = ['#3b2a5e', '#4a2c4f', '#2c3e63', '#54331f'][Math.floor(seed * 4) % 4];
    ctx.fillStyle = wall;
    ctx.fillRect(x - w * 0.44, y - h, w * 0.88, h);
    // Tiled roof with upturned eaves.
    ctx.fillStyle = '#16294d';
    ctx.beginPath();
    ctx.moveTo(x - w * 0.56, y - h);
    ctx.quadraticCurveTo(x, y - h - w * 0.30, x + w * 0.56, y - h);
    ctx.lineTo(x + w * 0.44, y - h + w * 0.07);
    ctx.quadraticCurveTo(x, y - h - w * 0.16, x - w * 0.44, y - h + w * 0.07);
    ctx.closePath();
    ctx.fill();
    // Windows and a glowing shop sign.
    const rand = mulberry32(Math.floor(seed * 99991));
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        ctx.fillStyle = rand() < 0.72 ? 'rgba(255,211,106,0.95)' : 'rgba(30,41,82,0.9)';
        ctx.fillRect(x - w * 0.34 + c * w * 0.26, y - h + w * 0.14 + r * w * 0.3, w * 0.17, w * 0.2);
      }
    }
    const signColor = AWNING_COLORS[Math.floor(seed * 6) % 6];
    ctx.fillStyle = signColor;
    ctx.shadowColor = signColor;
    ctx.shadowBlur = w * 0.05;
    roundedRect(ctx, x - w * 0.36, y - h * 0.34, w * 0.72, w * 0.2, w * 0.04);
    ctx.fill();
    ctx.shadowBlur = 0;
    drawMiniLantern(ctx, x - w * 0.5, y - h * 0.42, w * 0.13, '#ff4757', time + seed * 6);
    drawMiniLantern(ctx, x + w * 0.5, y - h * 0.42, w * 0.13, '#ffb020', time + seed * 3);
  },

  willow(ctx, x, y, w, seed, time) {
    const h = w * 1.5;
    ctx.strokeStyle = '#3f2a1d';
    ctx.lineWidth = w * 0.09;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + w * 0.08, y - h * 0.5, x - w * 0.05, y - h * 0.78);
    ctx.stroke();
    // Drooping foliage strands.
    for (let i = 0; i < 14; i++) {
      const t = i / 13;
      const sx = x + (t - 0.5) * w * 0.95;
      const sway = Math.sin(time * 1.3 + seed * 8 + i) * w * 0.02;
      ctx.strokeStyle = i % 2 ? 'rgba(52,211,153,0.85)' : 'rgba(16,185,129,0.9)';
      ctx.lineWidth = w * 0.035;
      ctx.beginPath();
      ctx.moveTo(x - w * 0.05 + (t - 0.5) * w * 0.4, y - h * 0.82);
      ctx.quadraticCurveTo(sx, y - h * 0.95, sx + sway, y - h * (0.34 + Math.sin(t * Math.PI) * 0.16));
      ctx.stroke();
    }
    drawMiniLantern(ctx, x + w * 0.28, y - h * 0.52, w * 0.13, '#ffb020', time + seed * 7);
    drawMiniLantern(ctx, x - w * 0.3, y - h * 0.44, w * 0.11, '#ff9ff3', time + seed * 4);
  },

  boat(ctx, x, y, w, seed, time) {
    const bob = Math.sin(time * 1.6 + seed * 9) * w * 0.02;
    const hullY = y - w * 0.08 + bob;
    // Reflection shimmer.
    ctx.fillStyle = 'rgba(34,211,238,0.25)';
    ctx.beginPath();
    ctx.ellipse(x, y + w * 0.03, w * 0.52, w * 0.06, 0, 0, Math.PI * 2);
    ctx.fill();
    // Hull.
    ctx.fillStyle = '#7c2d12';
    ctx.beginPath();
    ctx.moveTo(x - w * 0.52, hullY - w * 0.22);
    ctx.quadraticCurveTo(x, hullY + w * 0.06, x + w * 0.52, hullY - w * 0.26);
    ctx.lineTo(x + w * 0.4, hullY - w * 0.34);
    ctx.lineTo(x - w * 0.4, hullY - w * 0.34);
    ctx.closePath();
    ctx.fill();
    // Canopy cabin.
    ctx.fillStyle = '#fef3c7';
    roundedRect(ctx, x - w * 0.26, hullY - w * 0.62, w * 0.52, w * 0.3, w * 0.05);
    ctx.fill();
    ctx.fillStyle = '#991b1b';
    ctx.beginPath();
    ctx.moveTo(x - w * 0.34, hullY - w * 0.6);
    ctx.quadraticCurveTo(x, hullY - w * 0.86, x + w * 0.34, hullY - w * 0.6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,183,71,0.95)';
    ctx.fillRect(x - w * 0.18, hullY - w * 0.55, w * 0.36, w * 0.16);
    drawMiniLantern(ctx, x - w * 0.46, hullY - w * 0.44, w * 0.12, '#ffb020', time + seed * 5);
    drawMiniLantern(ctx, x + w * 0.46, hullY - w * 0.48, w * 0.12, '#ff4757', time + seed * 8);
  },

  stoneLantern(ctx, x, y, w, seed, time) {
    const h = w * 1.9;
    ctx.fillStyle = '#475069';
    ctx.fillRect(x - w * 0.30, y - h * 0.1, w * 0.6, h * 0.1);
    ctx.fillRect(x - w * 0.11, y - h * 0.52, w * 0.22, h * 0.44);
    ctx.fillRect(x - w * 0.34, y - h * 0.6, w * 0.68, h * 0.09);
    // Fire box with a warm core.
    ctx.fillStyle = '#5b647f';
    roundedRect(ctx, x - w * 0.27, y - h * 0.86, w * 0.54, h * 0.27, w * 0.04);
    ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.shadowColor = '#ffb020';
    ctx.shadowBlur = w * 0.22;
    roundedRect(ctx, x - w * 0.15, y - h * 0.80, w * 0.3, h * 0.16, w * 0.03);
    ctx.fill();
    ctx.shadowBlur = 0;
    // Cap and jewel.
    ctx.fillStyle = '#39415c';
    ctx.beginPath();
    ctx.moveTo(x - w * 0.46, y - h * 0.86);
    ctx.quadraticCurveTo(x, y - h * 1.12, x + w * 0.46, y - h * 0.86);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffb020';
    ctx.beginPath();
    ctx.arc(x, y - h * 1.06, w * 0.09, 0, Math.PI * 2);
    ctx.fill();
  },

  pavilion(ctx, x, y, w, seed, time) {
    const h = w * 0.95;
    ctx.fillStyle = '#7c2d12';
    for (const px of [-0.4, -0.14, 0.14, 0.4]) ctx.fillRect(x + px * w - w * 0.03, y - h * 0.62, w * 0.06, h * 0.62);
    ctx.fillStyle = 'rgba(255,183,71,0.28)';
    ctx.fillRect(x - w * 0.44, y - h * 0.62, w * 0.88, h * 0.62);
    // Two stacked roofs.
    for (const [ry, rw] of [[0.62, 0.58], [0.86, 0.4]]) {
      ctx.fillStyle = '#134e4a';
      ctx.beginPath();
      ctx.moveTo(x - rw * w, y - h * ry);
      ctx.quadraticCurveTo(x, y - h * (ry + 0.34), x + rw * w, y - h * ry);
      ctx.lineTo(x + rw * w * 0.8, y - h * (ry + 0.08));
      ctx.quadraticCurveTo(x, y - h * (ry + 0.42), x - rw * w * 0.8, y - h * (ry + 0.08));
      ctx.closePath();
      ctx.fill();
    }
    for (let i = 0; i < 5; i++) {
      drawMiniLantern(ctx, x + (i - 2) * w * 0.2, y - h * 0.52, w * 0.09,
        ['#ffb020', '#ff4757', '#ff9ff3'][i % 3], time + seed * 6 + i);
    }
  },

  pine(ctx, x, y, w, seed, time) {
    const h = w * 1.7;
    ctx.strokeStyle = '#3f2a1d';
    ctx.lineWidth = w * 0.08;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + w * 0.16, y - h * 0.45, x + w * 0.02, y - h * 0.8);
    ctx.stroke();
    // Layered needle pads.
    const pads = [[0.02, 0.86, 0.42], [-0.3, 0.66, 0.5], [0.34, 0.56, 0.46], [-0.16, 0.42, 0.56], [0.2, 0.3, 0.5]];
    for (const [px, py, pr] of pads) {
      const grad = ctx.createRadialGradient(x + px * w, y - h * py, 2, x + px * w, y - h * py, pr * w);
      grad.addColorStop(0, '#1f7a4d');
      grad.addColorStop(1, '#0d4d2e');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(x + px * w, y - h * py, pr * w, pr * w * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    drawMiniLantern(ctx, x + w * 0.34, y - h * 0.4, w * 0.12, '#ffb020', time + seed * 7);
  },

  stackedHouse(ctx, x, y, w, seed, time) {
    const levels = 3 + Math.floor(seed * 3);
    const levelH = w * 0.34;
    const walls = ['#4a2c4f', '#3b2a5e', '#54331f', '#2c3e63'];
    for (let i = 0; i < levels; i++) {
      const shrink = i * w * 0.07;
      const ly = y - i * levelH;
      ctx.fillStyle = walls[(i + Math.floor(seed * 4)) % walls.length];
      ctx.fillRect(x - w * 0.44 + shrink, ly - levelH, w * 0.88 - shrink * 2, levelH);
      ctx.fillStyle = 'rgba(255,211,106,0.95)';
      const rand = mulberry32(Math.floor(seed * 7777) + i * 31);
      for (let c = 0; c < 3; c++) {
        if (rand() < 0.8) ctx.fillRect(x - w * 0.32 + shrink + c * w * 0.24, ly - levelH * 0.78, w * 0.14, levelH * 0.44);
      }
      // Balcony rail and lantern per level.
      ctx.fillStyle = '#2d1b4e';
      ctx.fillRect(x - w * 0.46 + shrink, ly - levelH * 0.16, w * 0.92 - shrink * 2, levelH * 0.1);
      drawMiniLantern(ctx, x + w * 0.4 - shrink, ly - levelH * 0.5, w * 0.1, i % 2 ? '#ff4757' : '#ffb020', time + seed * 5 + i);
    }
    const topY = y - levels * levelH;
    ctx.fillStyle = '#16294d';
    ctx.beginPath();
    ctx.moveTo(x - w * 0.52, topY);
    ctx.quadraticCurveTo(x, topY - w * 0.34, x + w * 0.52, topY);
    ctx.lineTo(x + w * 0.4, topY + w * 0.06);
    ctx.quadraticCurveTo(x, topY - w * 0.2, x - w * 0.4, topY + w * 0.06);
    ctx.closePath();
    ctx.fill();
  },
};

// ---------------------------------------------------------------------------
// Pickups, hazards, projectiles, rival karts, particles
// ---------------------------------------------------------------------------

function drawCoinsAndBoxes(ctx, game, segment) {
  const p1 = segment.p1.screen;
  for (const coin of segment.coins) {
    if (coin.taken) continue;
    const placed = placeOnSegment(game.track, segment, segment.z1 + 100, coin.x, 300 + Math.sin(game.time * 3 + coin.bob) * 40);
    const size = placed.scale * 340 * VIEW_WIDTH / 2;
    if (size < 3) continue;
    const spin = Math.abs(Math.cos(game.time * 4.2 + coin.bob));
    ctx.save();
    ctx.translate(placed.x, placed.y);
    ctx.scale(Math.max(0.16, spin), 1);
    ctx.shadowColor = '#ffd32a';
    ctx.shadowBlur = size * 0.4;
    ctx.fillStyle = '#ffd32a';
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef3c7';
    drawStar(ctx, 0, 0, size * 0.24, game.time * 2 + coin.bob);
    ctx.restore();
  }
  if (segment.itemRow) {
    for (const box of segment.itemRow.boxes) {
      if (box.taken) continue;
      const bob = Math.sin(game.time * 3.4 + box.x * 5) * 60;
      const placed = placeOnSegment(game.track, segment, segment.z1 + 100, box.x, 430 + bob);
      const size = placed.scale * 470 * VIEW_WIDTH / 2;
      if (size < 4) continue;
      ctx.save();
      ctx.translate(placed.x, placed.y);
      ctx.rotate(Math.sin(game.time * 2.2 + box.x * 4) * 0.16);
      ctx.shadowColor = '#22d3ee';
      ctx.shadowBlur = size * 0.55;
      const grad = ctx.createLinearGradient(-size / 2, -size / 2, size / 2, size / 2);
      grad.addColorStop(0, '#67e8f9');
      grad.addColorStop(0.5, '#e879f9');
      grad.addColorStop(1, '#f472b6');
      ctx.fillStyle = grad;
      roundedRect(ctx, -size / 2, -size / 2, size, size, size * 0.2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.lineWidth = Math.max(1.5, size * 0.06);
      roundedRect(ctx, -size / 2, -size / 2, size, size, size * 0.2);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${size * 0.68}px Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', 0, size * 0.04);
      ctx.restore();
      void p1;
    }
  }
}

function drawOilSlick(ctx, game, segment, slick) {
  const placed = placeOnSegment(game.track, segment, slick.progress, slick.x, 0);
  const w = placed.roadHalfWidth * 0.46;
  if (w < 4) return;
  ctx.save();
  ctx.fillStyle = 'rgba(12,8,26,0.92)';
  ctx.beginPath();
  ctx.ellipse(placed.x, placed.y, w * 0.5, w * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();
  // Chili-red sheen and pepper flecks so the hazard reads before you hit it.
  ctx.strokeStyle = 'rgba(232,65,24,0.9)';
  ctx.lineWidth = Math.max(1.5, w * 0.035);
  ctx.beginPath();
  ctx.ellipse(placed.x, placed.y, w * 0.4, w * 0.115, 0, Math.PI * 1.05, Math.PI * 1.85);
  ctx.stroke();
  ctx.fillStyle = '#ff6b35';
  for (const [fx, fy] of [[-0.22, 0.02], [0.05, -0.04], [0.26, 0.03]]) {
    ctx.beginPath();
    ctx.ellipse(placed.x + fx * w, placed.y + fy * w, w * 0.05, w * 0.02, 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawFirecracker(ctx, game, segment, shot) {
  const placed = placeOnSegment(game.track, segment, shot.progress, shot.x, 330);
  const size = placed.scale * 400 * VIEW_WIDTH / 2;
  if (size < 4) return;
  ctx.save();
  ctx.translate(placed.x, placed.y);
  ctx.rotate(Math.sin(game.time * 18) * 0.12);
  ctx.shadowColor = '#ff4757';
  ctx.shadowBlur = size * 0.5;
  ctx.fillStyle = '#e84118';
  roundedRect(ctx, -size * 0.22, -size * 0.5, size * 0.44, size, size * 0.12);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffd32a';
  ctx.fillRect(-size * 0.22, -size * 0.18, size * 0.44, size * 0.14);
  ctx.fillRect(-size * 0.22, size * 0.16, size * 0.44, size * 0.14);
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${size * 0.34}px Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('!', 0, size * 0.01);
  // Sparking fuse.
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = Math.max(1.5, size * 0.05);
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.5);
  ctx.quadraticCurveTo(size * 0.2, -size * 0.72, size * 0.08, -size * 0.86);
  ctx.stroke();
  ctx.fillStyle = '#fef3c7';
  drawStar(ctx, size * 0.08, -size * 0.9, size * 0.2, game.time * 22);
  ctx.restore();
}

function drawRivalKart(ctx, game, segment, kart) {
  const placed = placeOnSegment(game.track, segment, kart.progress, kart.x, kart.hopHeight);
  const width = placed.scale * KART_WORLD_WIDTH * VIEW_WIDTH / 2;
  if (width < 6 || width > VIEW_WIDTH * 0.9) return;
  // Only label karts close enough to matter.
  const gap = kart.progress - game.cameraKart.progress;
  drawKart(ctx, placed.x, placed.y, width, kart.racer, {
    steer: kart.steerVisual,
    driftDir: kart.drift.active ? kart.drift.dir : 0,
    spinning: kart.spinTimer > 0,
    spinAngle: kart.spinAngle,
    boost: kart.boostTimer > 0,
    shield: kart.shieldTimer > 0,
    magnet: kart.magnetTimer > 0,
    time: game.time,
    hopHeight: 0,
    number: kart.gridSlot,
    showName: width > 74 && gap > -600,
    name: kart.racer.name,
  });
}

function drawParticles(ctx, game) {
  const segments = game.track.segments;
  for (const p of game.field.particles) {
    const segment = findSegment(game.track, p.progress);
    if (segment.projectedFrame !== game.frame) continue;
    const placed = placeOnSegment(game.track, segment, p.progress, p.x, p.height);
    const size = placed.scale * p.size * VIEW_WIDTH / 2;
    if (size < 1.2 || placed.y > segment.clip + size) continue;
    ctx.save();
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillStyle = p.color;
    if (p.shape === 'rect') {
      ctx.translate(placed.x, placed.y);
      ctx.rotate(p.rot);
      ctx.fillRect(-size / 2, -size / 4, size, size / 2);
    } else if (p.shape === 'star') {
      drawStar(ctx, placed.x, placed.y, size * 0.6, p.rot);
    } else if (p.shape === 'spark') {
      ctx.shadowColor = p.color;
      ctx.shadowBlur = size;
      ctx.beginPath();
      ctx.arc(placed.x, placed.y, size * 0.32, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(placed.x, placed.y, size * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  void segments;
}

function drawSpeedStreaks(ctx, time) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineCap = 'round';
  const rand = mulberry32(Math.floor(time * 24));
  for (let i = 0; i < 22; i++) {
    const side = rand() < 0.5 ? 0 : 1;
    const y = rand() * VIEW_HEIGHT;
    const len = 60 + rand() * 150;
    const x = side ? VIEW_WIDTH - rand() * 190 : rand() * 190;
    ctx.lineWidth = 2 + rand() * 3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (side ? len : -len) * 0.4, y + len * 0.22);
    ctx.stroke();
  }
  ctx.restore();
}

function drawVignette(ctx) {
  const grad = ctx.createRadialGradient(VIEW_WIDTH / 2, VIEW_HEIGHT / 2, VIEW_HEIGHT * 0.52, VIEW_WIDTH / 2, VIEW_HEIGHT / 2, VIEW_HEIGHT * 0.98);
  grad.addColorStop(0, 'rgba(5,2,20,0)');
  grad.addColorStop(1, 'rgba(5,2,20,0.38)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
}

export { shade };
