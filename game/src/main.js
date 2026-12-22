// Lantern Drift GP — Night Market Kart Cup.
// Game state machine and main loop: menu (with a live attract race behind it),
// countdown on the grid, the race itself, pause, and the podium results.
// Also hosts the deterministic ?shot=cover|grid|items|finish poses used for
// the entry screenshots — real frames rendered by this same code.

import {
  VIEW_WIDTH, VIEW_HEIGHT, RACERS, ITEMS, DIFFICULTIES, TOTAL_LAPS, MAX_SPEED,
  clamp,
} from './config.js';
import { buildTrack, findSegment } from './tracks.js';
import { Input } from './input.js';
import { SoundEngine } from './audio.js';
import { createKart, updateKartMotion } from './kart-physics.js';
import { createAiBrain, decideAiControl, noteAiPickup } from './ai-racers.js';
import { ItemField } from './items.js';
import { renderScene } from './render-track.js';
import { drawHud, drawMenu, drawCountdown, drawPause, drawResults } from './hud.js';

const GRID_POLE_PROGRESS = -1100;  // pole position sits before the start arch
const GRID_ROW_GAP = 980;

class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.input = new Input(canvas, VIEW_WIDTH, VIEW_HEIGHT);
    this.sound = new SoundEngine();
    this.muted = false;
    this.state = 'menu';
    this.time = 0;
    this.frame = 0;
    this.skyOffset = 0;
    this.shake = 0;
    this.banner = null;
    this.buttons = [];
    this.menu = { trackIndex: 0, difficultyIndex: 1 };
    this.countdown = { t: 0, phase: 3, flash: 0 };
    this.standings = [];
    this.shotMode = new URLSearchParams(window.location.search).get('shot');
    this.hooks = this.buildHooks();

    if (this.shotMode) this.setupShot(this.shotMode);
    else this.setupAttract();
  }

  // ---------------------------------------------------------------------------
  // Race setup
  // ---------------------------------------------------------------------------

  setupRace(trackIndex, difficultyIndex) {
    this.track = buildTrack(trackIndex);
    this.difficulty = DIFFICULTIES[difficultyIndex];
    this.field = new ItemField(this.track);
    this.raceTime = 0;
    this.banner = null;
    this.shake = 0;

    this.karts = [];
    // Player starts at the back of the grid: comebacks are the game.
    const player = createKart(RACERS[0], true, 7);
    player.ai = createAiBrain(777, this.difficulty); // autopilot after the finish
    this.player = player;
    this.karts.push(player);
    for (let slot = 0; slot < 7; slot++) {
      const kart = createKart(RACERS[slot + 1], false, slot);
      kart.ai = createAiBrain(1000 + slot * 131, this.difficulty);
      this.karts.push(kart);
    }
    for (const kart of this.karts) {
      const row = Math.floor(kart.gridSlot / 2);
      const col = kart.gridSlot % 2;
      kart.progress = GRID_POLE_PROGRESS - row * GRID_ROW_GAP - col * 260;
      kart.x = col === 0 ? -0.62 : 0.62;
      kart.speed = 0;
    }
    this.cameraKart = this.player;
    this.updateRankings();
  }

  setupAttract() {
    this.setupRace(this.menu.trackIndex, this.menu.difficultyIndex);
    this.state = 'menu';
    // Drop the field mid-race so the menu backdrop is already alive.
    this.karts.forEach((kart, i) => {
      kart.progress = 4200 + (7 - kart.gridSlot) * 720 + i * 37;
      kart.x = Math.sin(i * 2.3) * 0.55;
      kart.speed = MAX_SPEED * 0.78;
    });
    this.updateRankings();
  }

  startCountdown() {
    this.setupRace(this.menu.trackIndex, this.menu.difficultyIndex);
    this.state = 'countdown';
    this.countdown = { t: 3.7, phase: 3, flash: 0 };
    this.sound.unlock();
    this.sound.startMusic();
  }

  // ---------------------------------------------------------------------------
  // Event hooks: sound, banners and shake for things the item field reports
  // ---------------------------------------------------------------------------

  buildHooks() {
    return {
      onPickup: (kart, key) => {
        noteAiPickup(kart);
        if (kart.isPlayer && this.state === 'race') {
          this.showBanner(`GOT ${ITEMS[key].name.toUpperCase()}!`, ITEMS[key].blurb, ITEMS[key].color, 1.7);
          this.sound.itemPickup();
        }
      },
      onCoin: (kart) => { if (kart.isPlayer) this.sound.coin(); },
      onBoost: (kart) => { if (kart.isPlayer) this.sound.boostWhoosh(); },
      onShield: (kart) => { if (kart.isPlayer) this.sound.shieldBlock(); },
      onMagnet: (kart) => { if (kart.isPlayer) this.sound.itemUse(); },
      onOilDrop: (kart) => { if (kart.isPlayer) this.sound.itemUse(); },
      onFirecracker: (kart) => { if (kart.isPlayer) this.sound.itemUse(); },
      onExplode: (progress) => {
        const distance = Math.abs(progress - this.player.progress);
        if (distance < 11000 && this.state === 'race') {
          this.sound.explosion();
          this.shake = Math.max(this.shake, clamp(9 - distance / 1600, 0, 8));
        }
      },
      onSpin: (kart, cause) => {
        if (kart.isPlayer && this.state === 'race') {
          this.showBanner(cause === 'oil' ? 'CHILI OIL!' : 'FIRECRACKER HIT!', 'One spin — shake it off and chase.', '#ff6b35', 1.6);
          this.sound.spinOut();
          this.shake = Math.max(this.shake, 7);
        }
      },
      onBlocked: (kart) => {
        if (kart.isPlayer && this.state === 'race') {
          this.showBanner('SHIELD BLOCKED IT!', 'The bubble did its job.', '#7dd3fc', 1.5);
          this.sound.shieldBlock();
        }
      },
    };
  }

  showBanner(text, sub, color, seconds = 2) {
    this.banner = { text, sub, color, since: this.time, until: this.time + seconds };
  }

  // ---------------------------------------------------------------------------
  // Simulation
  // ---------------------------------------------------------------------------

  update(dt) {
    if (this.shotMode) return; // frozen pose, rendered as-is
    this.frame++;
    if (this.state !== 'paused') this.time += dt;
    if (this.banner && this.time > this.banner.until) this.banner = null;
    this.shake = Math.max(0, this.shake - dt * 26);

    if (this.input.anyGesture) {
      this.sound.unlock();
      if (this.state === 'menu' || this.state === 'race') this.sound.startMusic();
    }
    if (this.input.consumePress('KeyM')) this.toggleMute();

    switch (this.state) {
      case 'menu': this.updateMenu(dt); break;
      case 'countdown': this.updateCountdown(dt); break;
      case 'race': this.updateRace(dt, false); break;
      case 'paused': this.updatePause(); break;
      case 'finished': this.updateFinished(dt); break;
    }

    const racing = this.state === 'race' || this.state === 'countdown' || this.state === 'finished';
    this.sound.updateEngine(
      Math.abs(this.player.speed) / MAX_SPEED,
      this.player.drift.active,
      racing,
      dt,
    );
  }

  updateMenu(dt) {
    // Attract race rolls on behind the panel.
    this.updateRace(dt, true);
    if (this.raceTime > 140 || this.karts.every((k) => k.finished)) this.setupAttract();

    if (this.input.consumePress('ArrowUp', 'KeyW')) this.selectTrack((this.menu.trackIndex + 2) % 3);
    if (this.input.consumePress('ArrowDown', 'KeyS')) this.selectTrack((this.menu.trackIndex + 1) % 3);
    if (this.input.consumePress('ArrowLeft', 'KeyA')) this.selectDifficulty((this.menu.difficultyIndex + 2) % 3);
    if (this.input.consumePress('ArrowRight', 'KeyD')) this.selectDifficulty((this.menu.difficultyIndex + 1) % 3);
    if (this.input.consumePress('Enter', 'Space')) this.startCountdown();
  }

  selectTrack(index) {
    if (index === this.menu.trackIndex) return;
    this.menu.trackIndex = index;
    this.sound.uiClick();
    this.setupAttract();
  }

  selectDifficulty(index) {
    this.menu.difficultyIndex = index;
    this.difficulty = DIFFICULTIES[index];
    for (const kart of this.karts) if (kart.ai) kart.ai.difficulty = this.difficulty;
    this.sound.uiClick();
  }

  toggleMute() {
    this.muted = !this.muted;
    this.sound.unlock();
    this.sound.setMuted(this.muted);
  }

  updateCountdown(dt) {
    this.countdown.t -= dt;
    this.countdown.flash = Math.max(0, this.countdown.flash - dt * 2.4);
    const t = this.countdown.t;
    const phase = t > 2.7 ? 3 : t > 1.7 ? 2 : t > 0.7 ? 1 : 0;
    if (phase !== this.countdown.phase) {
      this.countdown.phase = phase;
      this.countdown.flash = 1;
      this.sound.countdownBeep(phase === 0);
      if (phase === 0 && this.input.throttleAxis() > 0) {
        this.player.boostTimer = 0.9;
        this.showBanner('ROCKET START!', 'Perfect rev off the line.', '#4ade80', 1.6);
      }
    }
    if (t <= 0) {
      this.state = 'race';
      this.raceTime = 0;
      for (const kart of this.karts) kart.lapStartTime = 0;
    }
    if (this.input.consumePress('KeyP', 'Escape')) this.state = 'paused';
  }

  updatePause() {
    if (this.input.consumePress('KeyP', 'Escape', 'Enter')) this.resumeFromPause();
    else if (this.input.consumePress('KeyR')) this.startCountdown();
    else if (this.input.consumePress('KeyQ')) this.quitToMenu();
  }

  resumeFromPause() {
    this.state = this.countdown.t > 0 && this.raceTime === 0 ? 'countdown' : 'race';
    this.sound.uiClick();
  }

  quitToMenu() {
    this.sound.uiClick();
    this.setupAttract();
  }

  updateFinished(dt) {
    // The field keeps rolling behind the podium; the player autopilots.
    this.simulateKarts(dt, true);
    this.field.update(dt, this.karts, this.hooks);
    this.updateRankings();
    this.standings = this.sortedKarts();
    if (this.player.rank === 1 && Math.random() < dt * 0.5) {
      this.field.confetti(this.player.progress + 900, this.player.x);
    }
    if (this.input.consumePress('Enter', 'KeyR')) this.startCountdown();
    else if (this.input.consumePress('Escape', 'KeyQ')) this.quitToMenu();
  }

  updateRace(dt, attract) {
    if (!attract) {
      if (this.input.consumePress('KeyP', 'Escape')) { this.state = 'paused'; return; }
      if (this.input.consumePress('KeyR')) { this.startCountdown(); return; }
      if (this.input.consumePress('KeyE', 'Enter')) this.field.useItem(this.player, this.hooks);
    }
    this.raceTime += dt;
    this.simulateKarts(dt, attract);
    this.field.update(dt, this.karts, attract ? {} : this.hooks);
    this.updateRankings();
    this.trackLaps(attract);
  }

  simulateKarts(dt, autopilotPlayer) {
    const ctx = {
      track: this.track,
      playerProgress: this.player.progress,
      time: this.time,
      rivals: this.karts,
    };
    for (const kart of this.karts) {
      let control;
      if (kart.isPlayer && !autopilotPlayer && this.state === 'race') {
        control = {
          steer: this.input.steerAxis(),
          throttle: this.input.throttleAxis(),
          drift: this.input.driftHeld(),
        };
      } else {
        const decision = decideAiControl(kart, dt, ctx);
        control = decision;
        if (decision.useItem) this.field.useItem(kart, this.state === 'race' ? this.hooks : {});
        if (this.state === 'finished' && kart.isPlayer && kart.speed > MAX_SPEED * 0.55) {
          control = { ...control, throttle: 0 };
        }
      }
      const segment = findSegment(this.track, kart.progress);
      const events = updateKartMotion(kart, control, dt, {
        curve: segment.curve,
        shortcutSide: segment.shortcut,
        ramp: segment.ramp,
      });
      this.handleMotionEvents(kart, events);
      this.field.tryPickupItem(kart, this.state === 'race' ? this.hooks : {});
      this.field.tryCollectCoins(kart, this.state === 'race' ? this.hooks : {});
      if (kart.drift.active && kart.speed > MAX_SPEED * 0.4) {
        const tier = kart.drift.tier;
        this.field.driftSparks(kart, tier >= 0 ? ['#57c8ff', '#ffb347', '#e879ff'][tier] : '#e2e8f0');
      }
      if (kart.offroad && Math.abs(kart.speed) > 2600 && Math.random() < dt * 22) {
        this.field.dust(kart);
      }
      if (kart.boostTimer > 0 && Math.random() < dt * 30) {
        this.field.burst(kart.progress - 380, kart.x, 150, '#ffb020', 2, 160);
      }
    }
    this.collideKarts();
    if (this.state === 'race') this.collidePlayerWithProps();

    const curve = findSegment(this.track, this.cameraKart.progress).curve;
    this.skyOffset += curve * clamp(Math.abs(this.cameraKart.speed) / MAX_SPEED, 0, 1.3) * dt * 0.32;
  }

  handleMotionEvents(kart, events) {
    for (const event of events) {
      if (!kart.isPlayer || this.state !== 'race') continue;
      if (event === 'driftTier') this.sound.driftTierUp(kart.drift.tier);
      else if (event === 'driftBoost') this.sound.boostWhoosh();
      else if (event === 'wallBump') { this.sound.bump(); this.shake = Math.max(this.shake, 6); }
      else if (event === 'jump') this.showBanner('TERRACE JUMP!', 'Clean landing earns a boost.', '#a3e635', 1.4);
      else if (event === 'land') this.sound.boostWhoosh();
    }
  }

  collideKarts() {
    for (let i = 0; i < this.karts.length; i++) {
      for (let j = i + 1; j < this.karts.length; j++) {
        const a = this.karts[i];
        const b = this.karts[j];
        const gap = b.progress - a.progress;
        if (Math.abs(gap) > 380) continue;
        const dx = b.x - a.x;
        if (Math.abs(dx) > 0.46) continue;
        const push = (0.46 - Math.abs(dx)) / 2 * (dx >= 0 ? 1 : -1);
        a.x = clamp(a.x - push, -2.1, 2.1);
        b.x = clamp(b.x + push, -2.1, 2.1);
        const avg = (a.speed + b.speed) / 2;
        if (gap > 0 && a.speed > b.speed) a.speed = Math.max(b.speed, avg);
        if (gap < 0 && b.speed > a.speed) b.speed = Math.max(a.speed, avg);
        if ((a.isPlayer || b.isPlayer) && this.state === 'race' && this.player.bumpCooldown <= 0) {
          this.sound.bump();
          this.shake = Math.max(this.shake, 3.5);
          this.player.bumpCooldown = 0.5;
        }
      }
    }
  }

  collidePlayerWithProps() {
    const player = this.player;
    if (Math.abs(player.x) <= 1.04 || player.bumpCooldown > 0 || player.hopTimer > 0) return;
    const segment = findSegment(this.track, player.progress);
    const solid = new Set(['stall', 'crateStack', 'lanternPole', 'stoneLantern', 'willow', 'pine', 'boat']);
    for (const sprite of segment.sprites) {
      if (!solid.has(sprite.type)) continue;
      if (Math.sign(sprite.offset) !== Math.sign(player.x)) continue;
      if (Math.abs(Math.abs(player.x) - Math.abs(sprite.offset)) < 0.3) {
        player.speed *= 0.55;
        player.x -= Math.sign(player.x) * 0.28;
        player.bumpCooldown = 0.7;
        this.sound.bump();
        this.shake = Math.max(this.shake, 7);
        this.field.burst(player.progress, player.x, 240, '#fbbf24', 12, 300);
        break;
      }
    }
  }

  sortedKarts() {
    return [...this.karts].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
  }

  updateRankings() {
    this.sortedKarts().forEach((kart, i) => { kart.rank = i + 1; });
  }

  trackLaps(attract) {
    for (const kart of this.karts) {
      if (kart.finished) continue;
      if (kart.lap < TOTAL_LAPS && kart.progress >= kart.lap * this.track.length) {
        const lapTime = this.raceTime - kart.lapStartTime;
        kart.lastLapTime = lapTime;
        kart.bestLapTime = kart.bestLapTime == null ? lapTime : Math.min(kart.bestLapTime, lapTime);
        kart.lapStartTime = this.raceTime;
        kart.lap++;
        if (kart.isPlayer && !attract) {
          if (kart.lap === TOTAL_LAPS) {
            this.showBanner('FINAL LAP!', 'Everything on the last lap.', '#ff2e88', 2.2);
            this.sound.lapFanfare(true);
          } else {
            this.showBanner(`LAP ${kart.lap}`, `Last lap ${lapTime.toFixed(2)}s — keep pushing.`, '#7dd3fc', 1.9);
            this.sound.lapFanfare(false);
          }
        }
      }
      if (kart.progress >= TOTAL_LAPS * this.track.length) {
        kart.finished = true;
        kart.finishTime = this.raceTime;
        const lapTime = this.raceTime - kart.lapStartTime;
        kart.bestLapTime = kart.bestLapTime == null ? lapTime : Math.min(kart.bestLapTime, lapTime);
        if (kart.isPlayer && !attract && this.state === 'race') this.finishRace();
      }
    }
  }

  finishRace() {
    this.state = 'finished';
    this.updateRankings();
    this.standings = this.sortedKarts();
    this.field.confetti(this.player.progress + 700, this.player.x);
    this.field.confetti(this.player.progress + 1900, this.player.x);
    this.sound.finishFanfare(this.player.rank === 1);
    this.showBanner('FINISH!', this.player.rank === 1 ? 'Lantern Drift champion!' : `You crossed ${this.player.rank} of 8.`, '#ffd32a', 2.6);
  }

  // ---------------------------------------------------------------------------
  // Rendering and mouse actions
  // ---------------------------------------------------------------------------

  render() {
    this.buttons = [];
    const ctx = this.ctx;
    renderScene(ctx, {
      track: this.track,
      karts: this.karts,
      cameraKart: this.cameraKart,
      player: this.player,
      field: this.field,
      time: this.time,
      skyOffset: this.skyOffset,
      shakeX: this.shake ? (Math.random() - 0.5) * this.shake : 0,
      shakeY: this.shake ? (Math.random() - 0.5) * this.shake * 0.7 : 0,
      showPlayerKart: this.state !== 'menu',
      revving: this.state === 'countdown',
      frame: this.frame,
    });

    if (this.state === 'menu') {
      drawMenu(ctx, this);
    } else {
      drawHud(ctx, this);
      if (this.state === 'countdown') drawCountdown(ctx, this);
      if (this.state === 'paused') drawPause(ctx, this);
      if (this.state === 'finished') drawResults(ctx, this);
    }
    this.handleClick();
  }

  handleClick() {
    if (!this.input.mouse.clicked || this.shotMode) return;
    const { x, y } = this.input.mouse;
    const button = this.buttons.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
    if (!button) return;
    const action = button.action;
    this.sound.unlock();
    if (action.startsWith('track:')) this.selectTrack(Number(action.slice(6)));
    else if (action.startsWith('difficulty:')) this.selectDifficulty(Number(action.slice(11)));
    else if (action === 'start' || action === 'again') this.startCountdown();
    else if (action === 'mute') this.toggleMute();
    else if (action === 'resume') this.resumeFromPause();
    else if (action === 'restart') this.startCountdown();
    else if (action === 'quit') this.quitToMenu();
  }

  // ---------------------------------------------------------------------------
  // Deterministic screenshot poses (?shot=cover|grid|items|finish)
  // ---------------------------------------------------------------------------

  setupShot(shot) {
    this.menu = { trackIndex: 0, difficultyIndex: 1 };
    this.setupRace(0, 1);
    this.time = 12.34;
    this.frame = 1;
    const L = this.track.length;
    const bySlot = (slot) => this.karts.find((k) => k.gridSlot === slot);
    const place = (kart, progress, x, speed) => {
      kart.progress = progress;
      kart.x = x;
      kart.speed = speed;
    };

    if (shot === 'grid') {
      this.state = 'countdown';
      this.countdown = { t: 0.55, phase: 0, flash: 0.4 };
      this.raceTime = 0;
    } else if (shot === 'cover') {
      this.state = 'race';
      const rowProgress = Math.floor(this.track.segments.length * 0.4) * 200;
      const base = L + rowProgress - 2150;
      place(this.player, base, -0.28, 11900);
      this.player.lap = 2;
      this.player.item = 'firecracker';
      this.player.coins = 7;
      this.player.bestLapTime = 38.42;
      this.player.drift = { active: true, dir: 1, charge: 1.5, tier: 1 };
      this.player.steerVisual = 0.8;
      this.player.boostTimer = 1.3;
      place(bySlot(0), base + 980, -0.58, 11200);
      place(bySlot(1), base + 1820, 0.52, 11400);
      bySlot(1).shieldTimer = 8;
      place(bySlot(2), base - 620, 0.82, 11600);
      place(bySlot(3), base - 1750, -0.62, 11000);
      place(bySlot(4), base - 3100, 0.3, 10800);
      place(bySlot(5), base - 4700, -0.35, 10600);
      place(bySlot(6), base - 6400, 0.55, 10400);
      this.addShotCoins(base + 1250);
      for (let i = 0; i < 5; i++) this.field.driftSparks(this.player, '#ffb347');
      this.raceTime = 47.82;
    } else if (shot === 'items') {
      this.state = 'race';
      const base = 48200;
      place(this.player, base, 0.12, 10400);
      this.player.item = 'firecracker';
      this.player.coins = 4;
      this.player.bestLapTime = null;
      const victim = bySlot(2);
      place(victim, base + 1350, 0.34, 4200);
      victim.spinTimer = 0.7;
      victim.spinAngle = 2.4;
      const shielded = bySlot(1);
      place(shielded, base + 2450, -0.52, 10900);
      shielded.shieldTimer = 9;
      place(bySlot(0), base + 3900, 0.42, 11100);
      place(bySlot(3), base + 5600, -0.3, 11000);
      place(bySlot(4), base - 900, -0.66, 10800);
      place(bySlot(5), base - 2300, 0.5, 10600);
      place(bySlot(6), base - 3900, -0.2, 10400);
      this.field.hazards.push({ progress: base + 1750, x: -0.78, owner: bySlot(0), age: 2 });
      this.field.projectiles.push({ progress: base + 1050, x: 0.2, speed: 17000, owner: this.player, travelled: 900 });
      this.field.explode(base + 1350, 0.34);
      this.addShotItemRow(base + 3300);
      this.showBanner('GOT FIRECRACKER!', 'Press E to launch it at the kart ahead.', '#ff4757', 99);
      this.banner.since = this.time - 0.4;
      this.raceTime = 24.16;
    } else if (shot === 'finish') {
      this.state = 'finished';
      // Just short of the line so the arch, checker line and confetti all frame
      // the podium panel: the crossing moment itself.
      const base = TOTAL_LAPS * L - 3300;
      place(this.player, base, -0.12, 9200);
      this.player.lap = TOTAL_LAPS;
      this.player.finished = true;
      this.player.finishTime = 102.36;
      this.player.bestLapTime = 33.18;
      this.player.coins = 9;
      this.player.item = 'boost';
      this.player.boostTimer = 1.1;
      const gaps = [950, 2150, 3500, 5100, 6900, 8900, 11200];
      gaps.forEach((gap, slot) => {
        const kart = bySlot(slot);
        place(kart, base - gap, Math.sin(slot * 2.1) * 0.55, 10800 - slot * 220);
        kart.lap = TOTAL_LAPS;
      });
      bySlot(0).shieldTimer = 6;
      this.field.confetti(base + 2400, this.player.x);
      this.field.confetti(base + 3400, this.player.x);
      this.raceTime = 102.36;
    } else {
      this.state = 'menu';
      this.setupAttract();
      return;
    }
    this.updateRankings();
    this.standings = this.sortedKarts();
  }

  addShotCoins(progress) {
    for (let k = 0; k < 5; k++) {
      const segment = findSegment(this.track, progress + k * 420);
      segment.coins.push({ x: -0.5 + k * 0.24, taken: false, bob: k * 0.8 });
    }
  }

  addShotItemRow(progress) {
    const segment = findSegment(this.track, progress);
    segment.itemRow = { boxes: [-0.8, -0.4, 0, 0.4, 0.8].map((x) => ({ x, taken: false, respawn: 0 })) };
    this.field.rowSegments.push(segment);
  }
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

const canvas = document.getElementById('game');
const game = new Game(canvas);

let lastTimestamp = performance.now();
function frame(now) {
  const dt = clamp((now - lastTimestamp) / 1000, 0, 1 / 30);
  lastTimestamp = now;
  game.update(dt);
  game.render();
  game.input.endFrame();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
