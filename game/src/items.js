// Lantern Drift GP — item boxes, coins, hazards, projectiles and particles.
// Comeback design: the further back you run, the stronger the item you roll,
// and every hit spins a kart exactly once (shield or grace can prevent it).

import {
  ITEM_WEIGHTS, BOOST_ITEM_TIME, SHIELD_TIME, MAGNET_TIME, ITEM_RESPAWN_TIME,
  MAX_COINS, clamp,
} from './config.js';
import { findSegment } from './tracks.js';
import { applyHit, grantBoost } from './kart-physics.js';

export function rollItem(rank) {
  const band = rank <= 2 ? 0 : rank <= 5 ? 1 : 2;
  let total = 0;
  for (const key of Object.keys(ITEM_WEIGHTS)) total += ITEM_WEIGHTS[key][band];
  let roll = Math.random() * total;
  for (const key of Object.keys(ITEM_WEIGHTS)) {
    roll -= ITEM_WEIGHTS[key][band];
    if (roll <= 0) return key;
  }
  return 'boost';
}

export class ItemField {
  constructor(track) {
    this.track = track;
    this.rowSegments = track.segments.filter((seg) => seg.itemRow);
    this.hazards = [];      // chili-oil slicks {progress, x, owner, age}
    this.projectiles = [];  // firecrackers {progress, x, speed, owner, travelled}
    this.particles = [];    // world-space particles, projected by the renderer
  }

  reset() {
    this.hazards.length = 0;
    this.projectiles.length = 0;
    this.particles.length = 0;
    for (const seg of this.rowSegments) {
      for (const box of seg.itemRow.boxes) { box.taken = false; box.respawn = 0; }
    }
    for (const seg of this.track.segments) {
      for (const coin of seg.coins) coin.taken = false;
    }
  }

  // --- pickups ------------------------------------------------------------------
  tryPickupItem(kart, hooks) {
    if (kart.item || kart.finished) return null;
    const seg = findSegment(this.track, kart.progress);
    if (!seg.itemRow) return null;
    for (const box of seg.itemRow.boxes) {
      if (!box.taken && Math.abs(kart.x - box.x) < 0.44) {
        box.taken = true;
        box.respawn = ITEM_RESPAWN_TIME;
        kart.item = rollItem(kart.rank);
        kart.itemHoldTime = 0;
        this.burst(kart.progress, kart.x, 320, '#ffd32a', 14, 260);
        hooks.onPickup?.(kart, kart.item);
        return kart.item;
      }
    }
    return null;
  }

  tryCollectCoins(kart, hooks) {
    if (kart.finished) return;
    const seg = findSegment(this.track, kart.progress);
    for (const coin of seg.coins) {
      if (!coin.taken && Math.abs(kart.x - coin.x) < 0.42) {
        this.collectCoin(kart, coin, seg, hooks);
      }
    }
  }

  collectCoin(kart, coin, seg, hooks) {
    coin.taken = true;
    kart.coins = Math.min(MAX_COINS, kart.coins + 1);
    this.burst(seg.z1 + 100, coin.x, 260, '#ffe066', 8, 200);
    hooks.onCoin?.(kart);
  }

  // --- using items ------------------------------------------------------------------
  useItem(kart, hooks) {
    const key = kart.item;
    if (!key || kart.spinTimer > 0) return null;
    kart.item = null;
    kart.itemHoldTime = 0;
    switch (key) {
      case 'boost':
        grantBoost(kart, BOOST_ITEM_TIME);
        this.burst(kart.progress - 300, kart.x, 200, '#ffb020', 22, 420);
        hooks.onBoost?.(kart);
        break;
      case 'shield':
        kart.shieldTimer = SHIELD_TIME;
        hooks.onShield?.(kart);
        break;
      case 'magnet':
        kart.magnetTimer = MAGNET_TIME;
        hooks.onMagnet?.(kart);
        break;
      case 'oil':
        this.hazards.push({ progress: kart.progress - 520, x: kart.x, owner: kart, age: 0 });
        hooks.onOilDrop?.(kart);
        break;
      case 'firecracker':
        this.projectiles.push({
          progress: kart.progress + 620,
          x: kart.x,
          speed: kart.speed + 6800,
          owner: kart,
          travelled: 0,
        });
        hooks.onFirecracker?.(kart);
        break;
    }
    return key;
  }

  // --- per-frame update ---------------------------------------------------------------
  update(dt, karts, hooks) {
    for (const seg of this.rowSegments) {
      for (const box of seg.itemRow.boxes) {
        if (box.taken) {
          box.respawn -= dt;
          if (box.respawn <= 0) box.taken = false;
        }
      }
    }
    this.updateHazards(dt, karts, hooks);
    this.updateProjectiles(dt, karts, hooks);
    this.updateMagnets(dt, karts, hooks);
    this.updateParticles(dt);
  }

  updateHazards(dt, karts, hooks) {
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const slick = this.hazards[i];
      slick.age += dt;
      if (slick.age > 26) { this.hazards.splice(i, 1); continue; }
      for (const kart of karts) {
        if (kart === slick.owner || kart.finished) continue;
        if (Math.abs(kart.progress - slick.progress) < 340 && Math.abs(kart.x - slick.x) < 0.44) {
          const result = applyHit(kart);
          if (result !== 'ignored') {
            this.hazards.splice(i, 1);
            this.burst(slick.progress, slick.x, 160, '#e84118', 16, 320);
            if (result === 'spun') hooks.onSpin?.(kart, 'oil');
            else hooks.onBlocked?.(kart);
            break;
          }
        }
      }
    }
  }

  updateProjectiles(dt, karts, hooks) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const shot = this.projectiles[i];
      const step = shot.speed * dt;
      shot.progress += step;
      shot.travelled += step;
      // Spark trail.
      this.particles.push({
        progress: shot.progress, x: shot.x, height: 300,
        vProgress: -900, vx: (Math.random() - 0.5) * 0.6, vHeight: 160,
        life: 0.35, maxLife: 0.35, color: '#ffd32a', size: 26, gravity: -300, shape: 'spark', rot: 0, vRot: 0,
      });
      // Home gently toward the nearest kart ahead in a nearby lane.
      let target = null;
      let bestGap = Infinity;
      for (const kart of karts) {
        if (kart === shot.owner || kart.finished) continue;
        const gap = kart.progress - shot.progress;
        if (gap > -200 && gap < 9000 && Math.abs(kart.x - shot.x) < 1.5 && gap < bestGap) {
          bestGap = gap;
          target = kart;
        }
      }
      if (target) {
        const dx = target.x - shot.x;
        shot.x += clamp(dx, -1, 1) * dt * 2.6;
      }
      let exploded = false;
      for (const kart of karts) {
        if (kart === shot.owner || kart.finished) continue;
        if (Math.abs(kart.progress - shot.progress) < 420 && Math.abs(kart.x - shot.x) < 0.55) {
          const result = applyHit(kart);
          this.explode(shot.progress, shot.x);
          hooks.onExplode?.(shot.progress, shot.x);
          if (result === 'spun') hooks.onSpin?.(kart, 'firecracker');
          else if (result === 'blocked') hooks.onBlocked?.(kart);
          exploded = true;
          break;
        }
      }
      if (!exploded && shot.travelled > 15000) {
        this.explode(shot.progress, shot.x);
        hooks.onExplode?.(shot.progress, shot.x);
        exploded = true;
      }
      if (exploded) this.projectiles.splice(i, 1);
    }
  }

  updateMagnets(dt, karts, hooks) {
    for (const kart of karts) {
      if (kart.magnetTimer <= 0 || kart.finished) continue;
      // Sweep nearby segments for coins and pull them in.
      const base = findSegment(this.track, kart.progress).index;
      for (let offset = -12; offset <= 12; offset++) {
        const seg = this.track.segments[(base + offset + this.track.segments.length) % this.track.segments.length];
        for (const coin of seg.coins) {
          if (coin.taken) continue;
          const coinProgress = seg.z1 + 100;
          const lapBase = Math.floor(kart.progress / this.track.length) * this.track.length;
          const candidates = [coinProgress + lapBase, coinProgress + lapBase - this.track.length, coinProgress + lapBase + this.track.length];
          const near = candidates.some((p) => Math.abs(p - kart.progress) < 2600);
          if (near && Math.abs(coin.x - kart.x) < 1.8) {
            this.collectCoin(kart, coin, seg, hooks);
          }
        }
      }
      if (Math.random() < dt * 14) {
        this.particles.push({
          progress: kart.progress + (Math.random() - 0.5) * 1600,
          x: kart.x + (Math.random() - 0.5) * 1.6, height: 240 + Math.random() * 220,
          vProgress: 0, vx: 0, vHeight: 0,
          life: 0.4, maxLife: 0.4, color: '#ffd32a', size: 30, gravity: 0, shape: 'star', rot: Math.random() * 3, vRot: 4,
        });
      }
    }
  }

  // --- particles ------------------------------------------------------------------------
  burst(progress, x, height, color, count, power) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      this.particles.push({
        progress, x, height,
        vProgress: Math.cos(angle) * power * 2.2,
        vx: Math.sin(angle) * 1.4,
        vHeight: Math.abs(Math.sin(angle)) * power + 180,
        life: 0.55 + Math.random() * 0.4, maxLife: 0.95,
        color, size: 34 + Math.random() * 40, gravity: -900,
        shape: 'circle', rot: 0, vRot: 0,
      });
    }
  }

  explode(progress, x) {
    const colors = ['#ff4757', '#ffb020', '#ffd32a', '#ffffff'];
    for (let i = 0; i < 42; i++) {
      const angle = Math.random() * Math.PI * 2;
      const power = 380 + Math.random() * 620;
      this.particles.push({
        progress, x, height: 320,
        vProgress: Math.cos(angle) * power * 2.4,
        vx: Math.sin(angle) * 2.4,
        vHeight: Math.sin(angle) * power + 420,
        life: 0.6 + Math.random() * 0.6, maxLife: 1.2,
        color: colors[i % colors.length], size: 75 + Math.random() * 95,
        gravity: -1100, shape: i % 3 === 0 ? 'star' : 'circle',
        rot: Math.random() * 3, vRot: (Math.random() - 0.5) * 12,
      });
    }
  }

  confetti(progress, x) {
    const colors = ['#ff2e88', '#22d3ee', '#ffd32a', '#a3e635', '#ff9ff3', '#ffffff'];
    for (let i = 0; i < 90; i++) {
      this.particles.push({
        progress: progress + (Math.random() - 0.5) * 2400,
        x: x + (Math.random() - 0.5) * 2.2,
        height: 500 + Math.random() * 900,
        vProgress: (Math.random() - 0.5) * 500,
        vx: (Math.random() - 0.5) * 0.5,
        vHeight: -60 - Math.random() * 160,
        life: 1.6 + Math.random() * 1.6, maxLife: 3.2,
        color: colors[i % colors.length], size: 44 + Math.random() * 40,
        gravity: -140, shape: 'rect',
        rot: Math.random() * 3, vRot: (Math.random() - 0.5) * 10,
      });
    }
  }

  driftSparks(kart, color) {
    for (let i = 0; i < 3; i++) {
      this.particles.push({
        progress: kart.progress - 260, x: kart.x + (Math.random() - 0.5) * 0.34, height: 60,
        vProgress: -1600 - Math.random() * 900,
        vx: (Math.random() - 0.5) * 2.2, vHeight: 140 + Math.random() * 260,
        life: 0.32, maxLife: 0.32, color, size: 30, gravity: -700, shape: 'spark', rot: 0, vRot: 0,
      });
    }
  }

  dust(kart) {
    this.particles.push({
      progress: kart.progress - 240, x: kart.x + (Math.random() - 0.5) * 0.4, height: 90,
      vProgress: -700, vx: (Math.random() - 0.5) * 0.8, vHeight: 200,
      life: 0.6, maxLife: 0.6, color: 'rgba(196,181,253,0.8)', size: 90, gravity: 60,
      shape: 'circle', rot: 0, vRot: 0,
    });
  }

  updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) { this.particles.splice(i, 1); continue; }
      p.progress += p.vProgress * dt;
      p.x += p.vx * dt;
      p.height += p.vHeight * dt;
      p.vHeight += p.gravity * dt;
      if (p.height < 20) { p.height = 20; p.vHeight *= -0.35; }
      p.rot += p.vRot * dt;
    }
    if (this.particles.length > 700) this.particles.splice(0, this.particles.length - 700);
  }
}
