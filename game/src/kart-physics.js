// Lantern Drift GP — kart motion: acceleration, steering, drifting with a
// three-stage charge boost, off-road drag, shortcut lanes, jumps and spin-outs.
// Both the player and the AI drive through this same integrator; they only
// differ in who produces the control input.

import {
  MAX_SPEED, ACCELERATION, BRAKING, DECELERATION, OFFROAD_LIMIT, OFFROAD_DECEL,
  BOOST_TOP_SPEED, CENTRIFUGAL, STEER_RATE, DRIFT_TIERS, SPIN_TIME, SPIN_GRACE,
  MAX_COINS, COIN_TOP_SPEED_BONUS, clamp,
} from './config.js';

export function createKart(racer, isPlayer, gridSlot) {
  return {
    racer,
    isPlayer,
    gridSlot,
    progress: 0,          // total world units from the start line (grid is negative)
    x: 0,                 // lateral position: -1..1 on the road, beyond is off-road
    speed: 0,
    steerVisual: 0,       // smoothed steering for the sprite lean
    drift: { active: false, dir: 0, charge: 0, tier: -1 },
    boostTimer: 0,
    spinTimer: 0,
    spinAngle: 0,
    graceTimer: 0,        // post-spin immunity so hits never chain
    shieldTimer: 0,
    magnetTimer: 0,
    item: null,
    itemHoldTime: 0,
    coins: 0,
    rank: gridSlot + 1,
    lap: 1,
    lapStartTime: 0,
    lastLapTime: null,
    bestLapTime: null,
    finished: false,
    finishTime: null,
    offroad: false,
    onShortcut: false,
    hopTimer: 0,          // airborne after a ramp
    hopHeight: 0,
    bumpCooldown: 0,
    ai: null,             // filled by ai-racers for computer drivers
  };
}

export function topSpeedFor(kart) {
  let top = MAX_SPEED * (1 + Math.min(kart.coins, MAX_COINS) * COIN_TOP_SPEED_BONUS);
  if (kart.boostTimer > 0) top = Math.max(top, BOOST_TOP_SPEED);
  return top;
}

export function speedRatio(kart) {
  return kart.speed / MAX_SPEED;
}

// control: { steer: -1..1, throttle: -1..1, drift: bool }
// env:     { curve, shortcutSide } for the segment under the kart
// Returns a list of event names the caller turns into sound and particles.
export function updateKartMotion(kart, control, dt, env) {
  const events = [];
  const ratio = clamp(kart.speed / MAX_SPEED, 0, 1.45);

  kart.boostTimer = Math.max(0, kart.boostTimer - dt);
  kart.shieldTimer = Math.max(0, kart.shieldTimer - dt);
  kart.magnetTimer = Math.max(0, kart.magnetTimer - dt);
  kart.graceTimer = Math.max(0, kart.graceTimer - dt);
  kart.bumpCooldown = Math.max(0, kart.bumpCooldown - dt);
  if (kart.item) kart.itemHoldTime += dt;

  // --- spin-out: exactly one full spin, then control returns ------------------
  if (kart.spinTimer > 0) {
    kart.spinTimer -= dt;
    kart.spinAngle += dt * (Math.PI * 2 / SPIN_TIME);
    kart.speed = Math.max(0, kart.speed + DECELERATION * 2.2 * dt);
    kart.drift.active = false;
    kart.drift.charge = 0;
    kart.drift.tier = -1;
    kart.progress += kart.speed * dt;
    if (kart.spinTimer <= 0) {
      kart.spinAngle = 0;
      kart.graceTimer = SPIN_GRACE;
      events.push('spinEnd');
    }
    return events;
  }

  // --- where is the kart relative to the road? --------------------------------
  const onRoad = Math.abs(kart.x) <= 1;
  const inShortcutLane = env.shortcutSide !== 0 &&
    Math.sign(kart.x) === env.shortcutSide &&
    Math.abs(kart.x) > 1.02 && Math.abs(kart.x) < 1.78;
  kart.onShortcut = inShortcutLane;
  kart.offroad = !onRoad && !inShortcutLane && kart.hopTimer <= 0;

  // --- drift state --------------------------------------------------------------
  const wantDrift = control.drift && Math.abs(control.steer) > 0.1 && ratio > 0.42 && onRoad;
  if (wantDrift && !kart.drift.active) {
    kart.drift.active = true;
    kart.drift.dir = Math.sign(control.steer);
    kart.drift.charge = 0;
    kart.drift.tier = -1;
    events.push('driftStart');
  }
  if (kart.drift.active) {
    if (!control.drift || ratio < 0.3) {
      // Release: cash the charge in as a boost.
      if (kart.drift.tier >= 0) {
        kart.boostTimer = Math.max(kart.boostTimer, DRIFT_TIERS[kart.drift.tier].boost);
        events.push('driftBoost');
      }
      kart.drift.active = false;
      kart.drift.charge = 0;
      kart.drift.tier = -1;
    } else {
      kart.drift.charge += dt;
      let tier = -1;
      for (let i = 0; i < DRIFT_TIERS.length; i++) {
        if (kart.drift.charge >= DRIFT_TIERS[i].charge) tier = i;
      }
      if (tier > kart.drift.tier) {
        kart.drift.tier = tier;
        events.push('driftTier');
      }
    }
  }

  // --- longitudinal speed ---------------------------------------------------------
  const top = topSpeedFor(kart);
  if (kart.boostTimer > 0) {
    kart.speed += ACCELERATION * 1.7 * dt;
  } else if (control.throttle > 0) {
    kart.speed += ACCELERATION * control.throttle * dt;
  } else if (control.throttle < 0) {
    // Brake hard while rolling, then a gentle reverse once nearly stopped.
    if (kart.speed > 400) kart.speed += BRAKING * dt;
    else kart.speed -= ACCELERATION * 0.4 * dt;
  } else {
    kart.speed += DECELERATION * dt;
  }
  if (kart.offroad && kart.speed > OFFROAD_LIMIT) {
    kart.speed += OFFROAD_DECEL * dt;
  }
  kart.speed = clamp(kart.speed, -MAX_SPEED * 0.18, top);

  // --- lateral movement -------------------------------------------------------------
  const steerAuthority = STEER_RATE * clamp(ratio * 1.6, 0, 1) * (kart.drift.active ? 1.35 : 1);
  let dx = control.steer * steerAuthority * dt;
  if (kart.drift.active) {
    // A drift keeps sliding toward its locked direction; counter-steer trims it.
    dx += kart.drift.dir * STEER_RATE * 0.42 * dt;
  }
  // Centrifugal push: fast corners shove the kart toward the outside.
  dx -= env.curve * CENTRIFUGAL * ratio * dt;
  kart.x += dx;
  kart.steerVisual += ((kart.drift.active ? kart.drift.dir : control.steer) - kart.steerVisual) * Math.min(1, dt * 9);

  // Walls: the festival barriers. Hitting one scrubs speed and bounces inward.
  const wall = env.shortcutSide !== 0 ? 1.86 : 2.25;
  if (Math.abs(kart.x) > wall) {
    kart.x = Math.sign(kart.x) * wall;
    if (kart.speed > MAX_SPEED * 0.35 && kart.bumpCooldown <= 0) {
      kart.speed *= 0.62;
      kart.bumpCooldown = 0.6;
      events.push('wallBump');
    }
  }

  // --- jump ramp ---------------------------------------------------------------------
  if (env.ramp && inShortcutLane && ratio > 0.55 && kart.hopTimer <= 0) {
    kart.hopTimer = 0.85;
    events.push('jump');
  }
  if (kart.hopTimer > 0) {
    kart.hopTimer -= dt;
    const t = 1 - Math.max(0, kart.hopTimer) / 0.85;
    kart.hopHeight = Math.sin(t * Math.PI) * 260;
    if (kart.hopTimer <= 0) {
      kart.hopHeight = 0;
      kart.boostTimer = Math.max(kart.boostTimer, 0.7); // clean landing boost
      events.push('land');
    }
  }

  // --- advance along the track ----------------------------------------------------------
  // The shortcut alley is physically shorter than the road it cuts, so progress
  // runs 32% faster while you thread it. Miss the lane and you are off-road slow.
  const progressRate = inShortcutLane ? 1.32 : 1;
  kart.progress += kart.speed * dt * progressRate;
  return events;
}

// A hit lands: shield eats it, grace ignores it, otherwise one spin.
export function applyHit(kart) {
  if (kart.spinTimer > 0 || kart.graceTimer > 0 || kart.finished) return 'ignored';
  if (kart.shieldTimer > 0) {
    kart.shieldTimer = 0;
    kart.graceTimer = SPIN_GRACE;
    return 'blocked';
  }
  kart.spinTimer = SPIN_TIME;
  kart.spinAngle = 0;
  kart.boostTimer = 0;
  kart.coins = Math.floor(kart.coins / 2);
  return 'spun';
}

export function grantBoost(kart, seconds) {
  kart.boostTimer = Math.max(kart.boostTimer, seconds);
}
