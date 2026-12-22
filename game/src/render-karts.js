// Lantern Drift GP — kart painting.
// One detailed rear-view kart painter serves the whole grid: liveries, helmet
// stripes, drift lean and sparks, boost flames, shield bubbles and spin-outs
// all read from the same shapes at any scale.

export function roundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.arcTo(x + w, y, x + w, y + radius, radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
  ctx.lineTo(x + radius, y + h);
  ctx.arcTo(x, y + h, x, y + h - radius, radius);
  ctx.lineTo(x, y + radius);
  ctx.arcTo(x, y, x + radius, y, radius);
  ctx.closePath();
}

// opts: { steer, driftDir, spinAngle, spinning, boost, shield, magnet,
//         name, showName, time, hopHeight, revving }
export function drawKart(ctx, centerX, bottomY, width, racer, opts = {}) {
  const w = width;
  const h = width * 0.68;
  const time = opts.time || 0;
  const hop = opts.hopHeight || 0;

  // Ground shadow shrinks as the kart leaves the ground.
  ctx.save();
  ctx.globalAlpha = 0.42 - Math.min(0.25, hop / 900);
  ctx.fillStyle = '#05030f';
  ctx.beginPath();
  ctx.ellipse(centerX, bottomY + w * 0.02, w * 0.52, w * 0.09, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(centerX, bottomY - hop);
  // Spin-outs flip the kart around its vertical axis; drifts lean it over.
  if (opts.spinning) {
    const flip = Math.cos(opts.spinAngle || 0);
    ctx.scale(Math.max(0.18, Math.abs(flip)) * Math.sign(flip || 1), 1);
    ctx.rotate(Math.sin(opts.spinAngle || 0) * 0.22);
  } else {
    const lean = (opts.steer || 0) * 0.05 + (opts.driftDir || 0) * 0.14;
    ctx.rotate(lean);
  }

  const tireW = w * 0.21;
  const tireH = h * 0.46;
  // Front tires peek out ahead of the body.
  drawTire(ctx, -w * 0.40, -h * 0.34, tireW * 0.72, tireH * 0.72, racer);
  drawTire(ctx, w * 0.40 - tireW * 0.72, -h * 0.34, tireW * 0.72, tireH * 0.72, racer);

  // Chassis floor and side pods.
  ctx.fillStyle = shade(racer.body, -38);
  roundedRect(ctx, -w * 0.46, -h * 0.30, w * 0.92, h * 0.30, w * 0.06);
  ctx.fill();
  ctx.fillStyle = racer.body;
  roundedRect(ctx, -w * 0.50, -h * 0.42, w * 0.30, h * 0.30, w * 0.07);
  ctx.fill();
  roundedRect(ctx, w * 0.20, -h * 0.42, w * 0.30, h * 0.30, w * 0.07);
  ctx.fill();
  // Accent stripes on the pods.
  ctx.fillStyle = racer.accent;
  roundedRect(ctx, -w * 0.50, -h * 0.42, w * 0.30, h * 0.09, w * 0.04);
  ctx.fill();
  roundedRect(ctx, w * 0.20, -h * 0.42, w * 0.30, h * 0.09, w * 0.04);
  ctx.fill();

  // Central bodywork and seat back.
  const bodyGrad = ctx.createLinearGradient(0, -h * 0.72, 0, -h * 0.1);
  bodyGrad.addColorStop(0, shade(racer.body, 34));
  bodyGrad.addColorStop(1, racer.body);
  ctx.fillStyle = bodyGrad;
  roundedRect(ctx, -w * 0.30, -h * 0.66, w * 0.60, h * 0.58, w * 0.10);
  ctx.fill();
  ctx.fillStyle = '#1b1e33';
  roundedRect(ctx, -w * 0.21, -h * 0.74, w * 0.42, h * 0.34, w * 0.08);
  ctx.fill();
  ctx.fillStyle = racer.accent;
  roundedRect(ctx, -w * 0.21, -h * 0.74, w * 0.42, h * 0.07, w * 0.03);
  ctx.fill();

  // Driver torso, arms reaching for the wheel.
  ctx.fillStyle = shade(racer.accent, 10);
  roundedRect(ctx, -w * 0.16, -h * 0.78, w * 0.32, h * 0.30, w * 0.09);
  ctx.fill();
  ctx.strokeStyle = shade(racer.accent, -16);
  ctx.lineWidth = w * 0.075;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-w * 0.14, -h * 0.70);
  ctx.lineTo(-w * 0.30, -h * 0.52);
  ctx.moveTo(w * 0.14, -h * 0.70);
  ctx.lineTo(w * 0.30, -h * 0.52);
  ctx.stroke();
  // Gloves.
  ctx.fillStyle = '#f8fafc';
  circle(ctx, -w * 0.31, -h * 0.51, w * 0.045);
  circle(ctx, w * 0.31, -h * 0.51, w * 0.045);

  // Helmet with a centre stripe and a little lantern charm on top.
  const helmetR = w * 0.165;
  const helmetY = -h * 0.92;
  const helmetGrad = ctx.createRadialGradient(-helmetR * 0.4, helmetY - helmetR * 0.5, helmetR * 0.2, 0, helmetY, helmetR * 1.25);
  helmetGrad.addColorStop(0, shade(racer.helmet, 55));
  helmetGrad.addColorStop(1, racer.helmet);
  ctx.fillStyle = helmetGrad;
  circle(ctx, 0, helmetY, helmetR);
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, helmetY, helmetR, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = racer.stripe;
  ctx.fillRect(-w * 0.038, helmetY - helmetR, w * 0.076, helmetR * 2);
  ctx.fillStyle = 'rgba(10,8,30,0.55)';
  ctx.fillRect(-helmetR, helmetY + helmetR * 0.42, helmetR * 2, helmetR * 0.34);
  ctx.restore();
  drawMiniLantern(ctx, 0, helmetY - helmetR - w * 0.035, w * 0.075, '#ffb020', time);

  // Rear spoiler on two struts, accent end plates.
  ctx.fillStyle = '#14172c';
  ctx.fillRect(-w * 0.20, -h * 0.62, w * 0.05, h * 0.20);
  ctx.fillRect(w * 0.15, -h * 0.62, w * 0.05, h * 0.20);
  const wingGrad = ctx.createLinearGradient(0, -h * 0.72, 0, -h * 0.58);
  wingGrad.addColorStop(0, shade(racer.body, 26));
  wingGrad.addColorStop(1, shade(racer.body, -24));
  ctx.fillStyle = wingGrad;
  roundedRect(ctx, -w * 0.52, -h * 0.72, w * 1.04, h * 0.13, w * 0.045);
  ctx.fill();
  ctx.fillStyle = racer.accent;
  roundedRect(ctx, -w * 0.52, -h * 0.72, w * 0.09, h * 0.20, w * 0.03);
  ctx.fill();
  roundedRect(ctx, w * 0.43, -h * 0.72, w * 0.09, h * 0.20, w * 0.03);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.font = `900 ${Math.max(9, w * 0.075)}px Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(racer.name, 0, -h * 0.652);

  // Rear tires in front of the pods, with glowing hub rings.
  drawTire(ctx, -w * 0.52, -tireH, tireW, tireH, racer);
  drawTire(ctx, w * 0.52 - tireW, -tireH, tireW, tireH, racer);

  // Tail lights and number plate.
  ctx.fillStyle = '#ff3355';
  ctx.shadowColor = '#ff3355';
  ctx.shadowBlur = w * 0.05;
  roundedRect(ctx, -w * 0.34, -h * 0.30, w * 0.16, h * 0.07, w * 0.03);
  ctx.fill();
  roundedRect(ctx, w * 0.18, -h * 0.30, w * 0.16, h * 0.07, w * 0.03);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#fef9c3';
  roundedRect(ctx, -w * 0.11, -h * 0.34, w * 0.22, h * 0.16, w * 0.03);
  ctx.fill();
  ctx.fillStyle = '#1b1e33';
  ctx.font = `900 ${Math.max(10, w * 0.11)}px Arial, sans-serif`;
  ctx.fillText(String((opts.number ?? 0) + 1), 0, -h * 0.255);

  // Exhausts and boost flames.
  drawExhaust(ctx, -w * 0.16, -h * 0.10, w, opts, time, 0);
  drawExhaust(ctx, w * 0.16, -h * 0.10, w, opts, time, 2.1);

  ctx.restore();

  // Shield bubble and magnet rings wrap the whole kart.
  if (opts.shield) {
    ctx.save();
    const pulse = 1 + Math.sin(time * 6) * 0.03;
    ctx.strokeStyle = 'rgba(125,211,252,0.95)';
    ctx.lineWidth = Math.max(2, w * 0.014);
    ctx.fillStyle = 'rgba(125,211,252,0.16)';
    ctx.beginPath();
    ctx.ellipse(centerX, bottomY - hop - h * 0.46, w * 0.60 * pulse, h * 0.62 * pulse, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.ellipse(centerX - w * 0.22, bottomY - hop - h * 0.78, w * 0.16, h * 0.10, -0.6, Math.PI * 0.9, Math.PI * 1.7);
    ctx.stroke();
    ctx.restore();
  }
  if (opts.magnet) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,211,42,0.8)';
    ctx.lineWidth = Math.max(2, w * 0.012);
    for (let i = 0; i < 2; i++) {
      const r = w * (0.58 + i * 0.14) + Math.sin(time * 7 + i * 2) * w * 0.02;
      ctx.beginPath();
      ctx.ellipse(centerX, bottomY - hop - h * 0.4, r, r * 0.52, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Dizzy stars after a hit.
  if (opts.spinning) {
    ctx.save();
    ctx.fillStyle = '#ffd32a';
    for (let i = 0; i < 3; i++) {
      const angle = time * 7 + (i * Math.PI * 2) / 3;
      const sx = centerX + Math.cos(angle) * w * 0.30;
      const sy = bottomY - hop - h * 1.08 + Math.sin(angle) * h * 0.07;
      drawStar(ctx, sx, sy, w * 0.055, angle);
    }
    ctx.restore();
  }

  if (opts.showName && opts.name) {
    ctx.save();
    ctx.font = `800 ${Math.max(11, w * 0.085)}px Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    const labelY = bottomY - hop - h * 1.16;
    const labelW = ctx.measureText(opts.name).width + 16;
    ctx.fillStyle = 'rgba(8,6,28,0.72)';
    roundedRect(ctx, centerX - labelW / 2, labelY - Math.max(16, w * 0.11), labelW, Math.max(16, w * 0.11), 8);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(opts.name, centerX, labelY - 2);
    ctx.restore();
  }
}

function drawTire(ctx, x, y, w, h, racer) {
  ctx.fillStyle = '#10121f';
  roundedRect(ctx, x, y, w, h, w * 0.32);
  ctx.fill();
  ctx.fillStyle = '#23263d';
  roundedRect(ctx, x + w * 0.14, y + h * 0.08, w * 0.72, h * 0.84, w * 0.26);
  ctx.fill();
  // Tread ticks.
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  for (let i = 0; i < 4; i++) {
    ctx.fillRect(x + w * 0.18, y + h * (0.16 + i * 0.2), w * 0.64, h * 0.045);
  }
  // Hub with a coloured ring.
  ctx.fillStyle = '#cbd5e1';
  circle(ctx, x + w / 2, y + h / 2, w * 0.30);
  ctx.strokeStyle = racer.accent;
  ctx.lineWidth = w * 0.09;
  ctx.beginPath();
  ctx.arc(x + w / 2, y + h / 2, w * 0.30, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#1b1e33';
  circle(ctx, x + w / 2, y + h / 2, w * 0.12);
}

function drawExhaust(ctx, x, y, w, opts, time, phase) {
  ctx.fillStyle = '#3f445e';
  roundedRect(ctx, x - w * 0.045, y - w * 0.05, w * 0.09, w * 0.07, w * 0.02);
  ctx.fill();
  ctx.fillStyle = '#0b0d1a';
  ctx.beginPath();
  ctx.ellipse(x, y + w * 0.018, w * 0.034, w * 0.02, 0, 0, Math.PI * 2);
  ctx.fill();
  const flame = opts.boost ? 1 : opts.revving ? 0.42 : 0;
  if (flame > 0) {
    const flicker = 0.82 + Math.sin(time * 42 + phase) * 0.18 + Math.sin(time * 71 + phase) * 0.1;
    const len = w * 0.34 * flame * flicker;
    const grad = ctx.createLinearGradient(0, y, 0, y + len);
    grad.addColorStop(0, 'rgba(255,255,255,0.98)');
    grad.addColorStop(0.25, 'rgba(125,211,252,0.95)');
    grad.addColorStop(0.6, 'rgba(255,149,0,0.9)');
    grad.addColorStop(1, 'rgba(255,46,136,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x - w * 0.05, y + w * 0.02);
    ctx.quadraticCurveTo(x, y + len, x + w * 0.05, y + w * 0.02);
    ctx.closePath();
    ctx.fill();
  }
}

export function drawMiniLantern(ctx, x, y, size, color, time = 0) {
  const glow = 0.75 + Math.sin(time * 5 + x) * 0.25;
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = size * 1.5 * glow;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, size * 0.62, size * 0.78, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(124,45,18,0.65)';
  ctx.lineWidth = Math.max(1, size * 0.07);
  for (const t of [-0.38, 0, 0.38]) {
    ctx.beginPath();
    ctx.ellipse(x, y, Math.abs(size * 0.62 * Math.cos(t * 1.4)) + 1, size * 0.78, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#7c2d12';
  ctx.fillRect(x - size * 0.3, y - size * 0.92, size * 0.6, size * 0.18);
  ctx.fillRect(x - size * 0.3, y + size * 0.74, size * 0.6, size * 0.18);
  ctx.restore();
}

export function drawStar(ctx, x, y, r, rotation = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 === 0 ? r : r * 0.45;
    const angle = (i * Math.PI) / 5 - Math.PI / 2;
    const px = Math.cos(angle) * radius;
    const py = Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function circle(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

// Lighten (positive) or darken (negative) a #rrggbb colour by an amount.
export function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const clamp255 = (v) => Math.max(0, Math.min(255, v));
  const r = clamp255(((n >> 16) & 255) + amount);
  const g = clamp255(((n >> 8) & 255) + amount);
  const b = clamp255((n & 255) + amount);
  return `rgb(${r},${g},${b})`;
}
