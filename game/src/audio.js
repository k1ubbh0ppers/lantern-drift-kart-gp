// Lantern Drift GP — all sound is synthesised with WebAudio. No audio files.
// Engine hum, drift squeal, item jingles, firecracker pops and a light festival
// music loop, all from oscillators and filtered noise.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.engineFilter = null;
    this.skidSource = null;
    this.skidGain = null;
    this.musicTimer = 0;
    this.musicStep = 0;
    this.musicOn = false;
  }

  // Must be called from a user gesture at least once.
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    this.ctx = new AudioCtor();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.85;
    this.master.connect(this.ctx.destination);
    this.buildEngine();
    this.buildSkid();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.85;
  }

  buildEngine() {
    const ctx = this.ctx;
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc2.type = 'square';
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 700;
    this.engineFilter.Q.value = 2.5;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    const sub = ctx.createGain();
    sub.gain.value = 0.5;
    this.engineOsc.connect(this.engineFilter);
    this.engineOsc2.connect(sub);
    sub.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    this.engineOsc2.start();
  }

  buildSkid() {
    const ctx = this.ctx;
    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buffer;
    this.skidSource = ctx.createBufferSource();
    this.skidSource.buffer = buffer;
    this.skidSource.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1400;
    band.Q.value = 6;
    this.skidGain = ctx.createGain();
    this.skidGain.gain.value = 0;
    this.skidSource.connect(band);
    band.connect(this.skidGain);
    this.skidGain.connect(this.master);
    this.skidSource.start();
  }

  // speedRatio 0..1.4, drifting bool, racing bool (engine off in menus).
  updateEngine(speedRatio, drifting, racing, dt) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const freq = 55 + speedRatio * 235;
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(freq * 0.5 + 2, t, 0.05);
    this.engineFilter.frequency.setTargetAtTime(500 + speedRatio * 1800, t, 0.08);
    this.engineGain.gain.setTargetAtTime(racing ? 0.045 + speedRatio * 0.05 : 0, t, 0.1);
    this.skidGain.gain.setTargetAtTime(drifting && racing ? 0.05 : 0, t, 0.06);
    if (this.musicOn) this.scheduleMusic(dt);
  }

  tone(freq, duration, { type = 'sine', volume = 0.16, slideTo = null, delay = 0 } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), start + duration);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  noiseBurst(duration, { volume = 0.3, lowpass = 2400, delay = 0 } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + delay;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.playbackRate.value = 0.7 + Math.random() * 0.6;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(lowpass, start);
    filter.frequency.exponentialRampToValueAtTime(120, start + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(start);
    source.stop(start + duration + 0.05);
  }

  // --- named effects -----------------------------------------------------------
  countdownBeep(final) {
    this.tone(final ? 880 : 440, final ? 0.55 : 0.22, { type: 'square', volume: 0.14 });
  }

  coin() {
    this.tone(1320, 0.09, { type: 'square', volume: 0.07 });
    this.tone(1760, 0.16, { type: 'square', volume: 0.07, delay: 0.06 });
  }

  itemPickup() {
    [660, 880, 1108, 1318].forEach((f, i) =>
      this.tone(f, 0.14, { type: 'triangle', volume: 0.15, delay: i * 0.07 }));
  }

  itemUse() {
    this.tone(520, 0.18, { type: 'triangle', volume: 0.14, slideTo: 980 });
  }

  boostWhoosh() {
    this.noiseBurst(0.7, { volume: 0.16, lowpass: 3200 });
    this.tone(220, 0.6, { type: 'sawtooth', volume: 0.05, slideTo: 660 });
  }

  driftTierUp(tier) {
    this.tone(740 + tier * 220, 0.12, { type: 'square', volume: 0.08 });
  }

  explosion() {
    this.noiseBurst(0.55, { volume: 0.42, lowpass: 3000 });
    this.tone(150, 0.5, { type: 'sine', volume: 0.3, slideTo: 38 });
    // Firecracker crackle after the main pop.
    for (let i = 0; i < 5; i++) {
      this.noiseBurst(0.07, { volume: 0.12, lowpass: 5200, delay: 0.08 + i * 0.07 + Math.random() * 0.04 });
    }
  }

  spinOut() {
    this.tone(900, 0.7, { type: 'triangle', volume: 0.16, slideTo: 180 });
  }

  shieldBlock() {
    this.tone(1046, 0.25, { type: 'sine', volume: 0.16 });
    this.tone(1568, 0.35, { type: 'sine', volume: 0.12, delay: 0.05 });
  }

  bump() {
    this.noiseBurst(0.16, { volume: 0.2, lowpass: 900 });
    this.tone(110, 0.16, { type: 'sine', volume: 0.18, slideTo: 60 });
  }

  lapFanfare(finalLap) {
    const notes = finalLap ? [784, 988, 1175, 1568] : [659, 784, 988];
    notes.forEach((f, i) => this.tone(f, 0.22, { type: 'triangle', volume: 0.16, delay: i * 0.11 }));
  }

  finishFanfare(won) {
    const notes = won ? [523, 659, 784, 1046, 784, 1046, 1318] : [523, 659, 784, 659];
    notes.forEach((f, i) => this.tone(f, 0.34, { type: 'triangle', volume: 0.17, delay: i * 0.16 }));
  }

  uiClick() {
    this.tone(880, 0.07, { type: 'triangle', volume: 0.1 });
  }

  // --- festival music loop -------------------------------------------------------
  // A pentatonic pluck pattern over a soft bass, scheduled a step at a time.
  startMusic() { this.musicOn = true; }
  stopMusic() { this.musicOn = false; }

  scheduleMusic(dt) {
    this.musicTimer -= dt;
    if (this.musicTimer > 0) return;
    this.musicTimer = 0.21; // ~143bpm eighth notes
    const step = this.musicStep++;
    const melody = [523, 0, 659, 784, 0, 659, 880, 784, 659, 0, 587, 659, 523, 0, 440, 523];
    const bass = [131, 0, 0, 196, 0, 0, 175, 0, 147, 0, 0, 196, 131, 0, 165, 0];
    const m = melody[step % melody.length];
    const b = bass[step % bass.length];
    if (m) this.tone(m, 0.24, { type: 'triangle', volume: 0.055 });
    if (b) this.tone(b, 0.3, { type: 'sine', volume: 0.09 });
    if (step % 8 === 4) this.noiseBurst(0.05, { volume: 0.02, lowpass: 6000 });
  }
}
