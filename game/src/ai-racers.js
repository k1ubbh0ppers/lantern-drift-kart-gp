// Lantern Drift GP — computer drivers.
// Each AI picks a racing line, brakes for corners it can see coming, drifts the
// fast ones, threads the shortcut when it dares, uses its items, and is kept in
// the race by a gentle rubber band so the pack never strings out.

import { MAX_SPEED, clamp, mulberry32 } from './config.js';
import { curveAhead, findSegment } from './tracks.js';

export function createAiBrain(seed, difficulty) {
  const rand = mulberry32(seed);
  return {
    skill: 0.92 + rand() * 0.11,        // personal pace within the difficulty
    aggression: 0.35 + rand() * 0.6,    // how eagerly items get used
    lineBias: (rand() - 0.5) * 0.5,     // favourite side of the road
    wobbleSeed: rand() * 100,
    itemDelay: 0,
    driftCommit: 0,                     // seconds left in a committed drift
    shortcutPlan: null,                 // decided per approach
    difficulty,
  };
}

// ctx: { track, playerProgress, time, rivals }
// Returns a control input for kart-physics plus a useItem flag.
export function decideAiControl(kart, dt, ctx) {
  const brain = kart.ai;
  const diff = brain.difficulty;
  const segment = findSegment(ctx.track, kart.progress);
  const aheadCurve = curveAhead(ctx.track, kart.progress, 14);
  const farCurve = curveAhead(ctx.track, kart.progress, 30);

  // --- rubber band: leaders ease off a touch, tail-enders find pace ----------
  const gapToPlayer = kart.progress - ctx.playerProgress;
  const band = clamp(1 - gapToPlayer * 0.000011, 1 - diff.rubberBand, 1 + diff.rubberBand);

  // --- target speed for the corner ahead --------------------------------------
  const cornerSeverity = Math.max(Math.abs(aheadCurve), Math.abs(farCurve) * 0.8);
  const cornerFactor = 1 - clamp(cornerSeverity * 0.062, 0, 0.42) / diff.aiCorner;
  let targetSpeed = MAX_SPEED * diff.aiTopSpeed * brain.skill * band * clamp(cornerFactor, 0.52, 1);
  if (kart.boostTimer > 0) targetSpeed = MAX_SPEED * 1.36;
  const throttle = kart.speed < targetSpeed ? 1 : (kart.speed > targetSpeed * 1.12 ? -0.7 : 0.25);

  // --- racing line ---------------------------------------------------------------
  let targetX = clamp(-aheadCurve * 0.13 + brain.lineBias, -0.78, 0.78);
  // Gentle weave so the pack feels alive, not railed.
  targetX += Math.sin(ctx.time * 0.7 + brain.wobbleSeed) * 0.08;

  // Shortcut: decide once per approach whether to dive for the alley.
  const shortcut = ctx.track.shortcut;
  const shortcutStart = ctx.track.length * shortcut.at;
  const lapProgress = ((kart.progress % ctx.track.length) + ctx.track.length) % ctx.track.length;
  const distToShortcut = ((shortcutStart - lapProgress) + ctx.track.length) % ctx.track.length;
  if (distToShortcut < 5200 && distToShortcut > 200) {
    if (brain.shortcutPlan === null) {
      brain.shortcutPlan = Math.random() < diff.shortcutRate * brain.aggression + 0.08;
    }
    if (brain.shortcutPlan) targetX = shortcut.side * 1.38;
  } else if (distToShortcut > 9000) {
    brain.shortcutPlan = null;
  }
  if (segment.shortcut !== 0 && brain.shortcutPlan) {
    targetX = segment.shortcut * 1.38;
  }

  // Avoid the kart directly ahead: pull out to pass instead of rear-ending.
  for (const rival of ctx.rivals) {
    if (rival === kart) continue;
    const gap = rival.progress - kart.progress;
    if (gap > 0 && gap < 1500 && Math.abs(rival.x - kart.x) < 0.55) {
      targetX = clamp(rival.x + (kart.x >= rival.x ? 0.75 : -0.75), -0.9, 0.9);
      break;
    }
  }

  const steer = clamp((targetX - kart.x) * 2.4, -1, 1);

  // --- drifting: commit through fast corners, cash the boost on exit -----------
  let drift = false;
  if (brain.driftCommit > 0) {
    brain.driftCommit -= dt;
    drift = brain.driftCommit > 0;
  } else if (Math.abs(aheadCurve) >= 3.4 && kart.speed > MAX_SPEED * 0.62 && Math.random() < dt * 1.6 * brain.aggression) {
    brain.driftCommit = 0.9 + Math.random() * 1.1;
    drift = true;
  }
  // While drifting, steer into the corner direction.
  const effectiveSteer = drift ? Math.sign(aheadCurve || steer || 1) : steer;

  // --- item use -------------------------------------------------------------------
  let useItem = false;
  if (kart.item) {
    brain.itemDelay -= dt;
    if (brain.itemDelay <= 0) {
      useItem = shouldUseItem(kart, ctx);
      if (useItem) brain.itemDelay = 1 + Math.random() * 2;
    }
  }

  return { steer: effectiveSteer, throttle, drift, useItem };
}

function shouldUseItem(kart, ctx) {
  const rate = kart.ai.difficulty.itemRate * kart.ai.aggression;
  switch (kart.item) {
    case 'boost':
      // Save it for a straight, or burn it when trailing badly.
      return Math.abs(curveAhead(ctx.track, kart.progress, 10)) < 2.2 && Math.random() < 0.05 * rate + 0.02;
    case 'firecracker': {
      // Only launch with a target in range ahead.
      const target = ctx.rivals.some((r) => r !== kart && r.progress > kart.progress && r.progress - kart.progress < 11000);
      return target && Math.random() < 0.09 * rate + 0.02;
    }
    case 'oil': {
      const chaser = ctx.rivals.some((r) => r !== kart && kart.progress > r.progress && kart.progress - r.progress < 7000);
      return chaser && Math.random() < 0.07 * rate + 0.015;
    }
    case 'shield':
      return kart.shieldTimer <= 0 && Math.random() < 0.06 * rate + 0.02;
    case 'magnet':
      return Math.random() < 0.06 * rate + 0.02;
    default:
      return false;
  }
}

// Called when an AI picks up an item so it does not fire it the same frame.
export function noteAiPickup(kart) {
  if (kart.ai) kart.ai.itemDelay = 0.8 + Math.random() * 2.4;
}
