// Lantern Drift GP — the three circuits.
// A track is a loop of segments. Each segment knows its curve, its height at both
// ends, the roadside sprites standing on it, and whether it carries an item-box
// row, a coin arc, a shortcut lane or a jump ramp.

import { SEGMENT_LENGTH, RUMBLE_LENGTH, wrap, mulberry32, clamp } from './config.js';

const CURVE = { none: 0, easy: 2, medium: 4, hard: 6 };
// Hill values are multiplied by SEGMENT_LENGTH in addRoad, so these are gentle
// climbs of a few hundred world units against a camera height of 1180.
const HILL = { none: 0, low: 2.2, medium: 4.2, high: 7 };

class TrackBuilder {
  constructor() {
    this.segments = [];
  }

  lastY() {
    const n = this.segments.length;
    return n === 0 ? 0 : this.segments[n - 1].y2;
  }

  addSegment(curve, y) {
    const index = this.segments.length;
    this.segments.push({
      index,
      curve,
      y1: this.lastY(),
      y2: y,
      z1: index * SEGMENT_LENGTH,
      z2: (index + 1) * SEGMENT_LENGTH,
      sprites: [],
      itemRow: null,      // { boxes: [{x, taken, respawn}] } when a row stands here
      coins: [],          // [{x, taken, bob}]
      shortcut: 0,        // -1 left alley, +1 right alley, 0 none
      ramp: false,        // jump ramp on the shortcut lane
      colorGroup: Math.floor(index / RUMBLE_LENGTH) % 2,
      // projection scratch space, filled by the renderer each frame
      looped: false, fog: 0, clip: 0,
      p1: { camera: { x: 0, y: 0, z: 0 }, screen: { x: 0, y: 0, w: 0, scale: 0 } },
      p2: { camera: { x: 0, y: 0, z: 0 }, screen: { x: 0, y: 0, w: 0, scale: 0 } },
    });
  }

  // Ease curve and height in, hold, ease out — the classic segment-road recipe.
  addRoad(enter, hold, leave, curve, hill) {
    const startY = this.lastY();
    const endY = startY + hill * SEGMENT_LENGTH;
    const total = enter + hold + leave;
    for (let n = 0; n < enter; n++) {
      this.addSegment(curve * (n / enter), easeInOut(startY, endY, n / total));
    }
    for (let n = 0; n < hold; n++) {
      this.addSegment(curve, easeInOut(startY, endY, (enter + n) / total));
    }
    for (let n = 0; n < leave; n++) {
      this.addSegment(curve * (1 - n / leave), easeInOut(startY, endY, (enter + hold + n) / total));
    }
  }

  straight(n = 28, hill = HILL.none) { this.addRoad(n, n, n, CURVE.none, hill); }
  curve(n, curve, hill = HILL.none) { this.addRoad(n, n, n, curve, hill); }
  hill(n, hill) { this.addRoad(n, n, n, CURVE.none, hill); }
  sCurves() {
    this.addRoad(14, 14, 14, -CURVE.easy, HILL.none);
    this.addRoad(14, 14, 14, CURVE.medium, HILL.low);
    this.addRoad(14, 14, 14, CURVE.easy, -HILL.low);
    this.addRoad(14, 14, 14, -CURVE.medium, HILL.medium);
    this.addRoad(14, 14, 14, -CURVE.easy, -HILL.medium);
  }

  // A shortcut is a run of segments whose side lane (past the road edge) is a
  // narrow alley: shorter than the road it cuts, so progress runs faster there,
  // but the walls are close and the surface is unforgiving.
  markShortcut(fromFraction, lengthSegments, side, withRamp = false) {
    const start = Math.floor(this.segments.length * fromFraction);
    for (let i = 0; i < lengthSegments; i++) {
      const seg = this.segments[(start + i) % this.segments.length];
      seg.shortcut = side;
      if (withRamp && i === Math.floor(lengthSegments * 0.55)) seg.ramp = true;
    }
    return start;
  }

  finish() {
    // Close the loop: ease the final heights back to the start line's height.
    const total = this.segments.length;
    const startY = this.segments[0].y1;
    const easeSpan = 72;
    for (let i = 0; i < easeSpan; i++) {
      const seg = this.segments[total - easeSpan + i];
      const t = (i + 1) / easeSpan;
      seg.y2 = seg.y2 + (startY - seg.y2) * t * t;
      if (i > 0) seg.y1 = this.segments[total - easeSpan + i - 1].y2;
    }
    this.segments[total - 1].y2 = startY;
    return this.segments;
  }
}

function easeInOut(a, b, t) {
  return a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5);
}

// ---------------------------------------------------------------------------
// Track definitions. Each returns raw segments plus theme data for the renderer.
// ---------------------------------------------------------------------------

function buildNightMarketStreet() {
  const b = new TrackBuilder();
  b.straight(16);                       // start / finish straight under the arch
  b.curve(22, CURVE.medium);            // lantern corner
  b.straight(12, HILL.low);
  b.curve(20, -CURVE.hard, HILL.low);   // dumpling hairpin
  b.sCurves();                          // stall slalom
  b.curve(24, CURVE.easy, HILL.medium); // climb past the tea houses
  b.curve(18, -CURVE.medium, -HILL.medium);
  b.straight(14);
  b.curve(26, CURVE.hard);              // pepper-pot sweeper (shortcut cuts it)
  b.curve(16, -CURVE.easy, HILL.low);
  b.hill(16, -HILL.low);
  b.curve(20, -CURVE.medium);           // final bend onto the main street
  b.straight(18);
  const segments = b.finish();
  return {
    id: 'night-market',
    name: 'Night Market Main Street',
    shortName: 'NIGHT MARKET',
    tagline: 'Stalls, steam and a dumpling hairpin. The alley behind the pepper pots cuts the sweeper.',
    shortcutName: 'Pepper-Pot Alley',
    segments,
    theme: {
      sky: ['#12082e', '#2b1055', '#7b2d8b', '#ff7e47'],
      fog: '#3a1663',
      ground: ['#1d1440', '#241a52'],
      road: ['#2e3157', '#353a63'],
      edge: ['#ff2e88', '#22d3ee'],
      lane: '#ffd32a',
      spriteSet: 'market',
    },
    shortcut: { at: 0.62, length: 96, side: 1, ramp: false },
  };
}

function buildRiversideLanternFair() {
  const b = new TrackBuilder();
  b.straight(18);                       // pier straight
  b.curve(26, CURVE.easy, HILL.low);    // long river bend
  b.curve(18, -CURVE.medium);
  b.hill(18, HILL.medium);              // bridge climb
  b.curve(20, CURVE.hard, -HILL.medium); // lantern-boat hairpin
  b.straight(16);
  b.sCurves();                          // willow esses
  b.curve(24, -CURVE.easy, HILL.low);
  b.curve(20, CURVE.medium, -HILL.low);
  b.straight(12, HILL.low);
  b.curve(22, -CURVE.hard);             // pavilion corner (boardwalk shortcut)
  b.curve(18, CURVE.easy, -HILL.low);
  b.straight(20);
  const segments = b.finish();
  return {
    id: 'riverside',
    name: 'Riverside Lantern Fair',
    shortName: 'RIVERSIDE',
    tagline: 'Floating lanterns, a bridge climb and a boardwalk that skips the pavilion corner.',
    shortcutName: 'Boardwalk Cut',
    segments,
    theme: {
      sky: ['#04102e', '#0b2a5b', '#155e8a', '#ff9e57'],
      fog: '#123a6b',
      ground: ['#0a2e3f', '#0d3a4d'],
      road: ['#27324f', '#2f3c5e'],
      edge: ['#22d3ee', '#facc15'],
      lane: '#a5f3fc',
      spriteSet: 'river',
    },
    shortcut: { at: 0.7, length: 90, side: -1, ramp: false },
  };
}

function buildMountainTownSteps() {
  const b = new TrackBuilder();
  b.straight(14, HILL.low);             // gate straight, already climbing
  b.curve(20, -CURVE.medium, HILL.medium);
  b.curve(20, CURVE.hard, HILL.medium); // stacked-house switchback
  b.straight(12, HILL.high);            // rooftop run
  b.curve(24, -CURVE.easy, -HILL.high); // the big descent
  b.sCurves();
  b.curve(18, CURVE.medium, HILL.low);
  b.hill(16, HILL.medium);
  b.curve(22, -CURVE.hard, -HILL.low);  // stone-lantern hairpin
  b.straight(14, -HILL.medium);
  b.curve(24, CURVE.easy);              // terrace sweep (jump-ramp shortcut)
  b.curve(16, -CURVE.medium, HILL.low);
  b.straight(16, -HILL.low);
  const segments = b.finish();
  return {
    id: 'mountain-town',
    name: 'Mountain Town Steps',
    shortName: 'MOUNTAIN TOWN',
    tagline: 'Switchbacks over stacked rooftops. The terrace ramp launches you over the sweep.',
    shortcutName: 'Terrace Jump',
    segments,
    theme: {
      sky: ['#160a33', '#33135e', '#8b2d6b', '#ffb347'],
      fog: '#401a5e',
      ground: ['#1a2b26', '#21382f'],
      road: ['#33304f', '#3b3860'],
      edge: ['#f97316', '#a3e635'],
      lane: '#fde68a',
      spriteSet: 'mountain',
    },
    shortcut: { at: 0.74, length: 86, side: 1, ramp: true },
  };
}

export const TRACK_BUILDERS = [buildNightMarketStreet, buildRiversideLanternFair, buildMountainTownSteps];

// ---------------------------------------------------------------------------
// Decoration: roadside sprites, item rows and coin arcs, seeded per track so
// every lap looks the same and shot mode is deterministic.
// ---------------------------------------------------------------------------

const SPRITE_SETS = {
  market: {
    near: ['stall', 'lanternPole', 'stall', 'crateStack', 'lanternPole'],
    far: ['shopHouse', 'shopHouse', 'lanternPole', 'shopHouse'],
    archEvery: 46,
  },
  river: {
    near: ['willow', 'lanternPole', 'boat', 'willow', 'stoneLantern'],
    far: ['pavilion', 'willow', 'boat', 'lanternPole'],
    archEvery: 52,
  },
  mountain: {
    near: ['stoneLantern', 'pine', 'stackedHouse', 'stoneLantern', 'pine'],
    far: ['stackedHouse', 'pine', 'stackedHouse', 'stoneLantern'],
    archEvery: 48,
  },
};

function decorate(track, seed) {
  const rand = mulberry32(seed);
  const segments = track.segments;
  const set = SPRITE_SETS[track.theme.spriteSet];
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    // Start gantry over the line, festival arches around the lap.
    if (i === 0) {
      seg.sprites.push({ type: 'startArch', offset: 0, seed: rand() });
      continue;
    }
    if (i % set.archEvery === 0 && i > 72 && i < segments.length - 72) {
      seg.sprites.push({ type: 'festivalArch', offset: 0, seed: rand() });
    }
    // Near props hug the road edge; far props fill the skyline.
    if (i % 2 === 0) {
      const side = rand() < 0.5 ? -1 : 1;
      seg.sprites.push({
        type: set.near[Math.floor(rand() * set.near.length)],
        offset: side * (1.95 + rand() * 0.65),
        seed: rand(),
      });
      if (rand() < 0.55) {
        seg.sprites.push({
          type: set.near[Math.floor(rand() * set.near.length)],
          offset: -side * (2.0 + rand() * 0.7),
          seed: rand(),
        });
      }
    }
    if (i % 3 === 0) {
      const side = rand() < 0.5 ? -1 : 1;
      seg.sprites.push({
        type: set.far[Math.floor(rand() * set.far.length)],
        offset: side * (3.7 + rand() * 1.9),
        seed: rand(),
      });
    }
    // Lantern strings strung across the road every so often.
    if (i % 17 === 8) seg.sprites.push({ type: 'lanternString', offset: 0, seed: rand() });
  }
}

function placeItemRowsAndCoins(track) {
  const segments = track.segments;
  const n = segments.length;
  // Four item-box rows per lap, five boxes across the road.
  for (const fraction of [0.16, 0.4, 0.64, 0.87]) {
    const seg = segments[Math.floor(n * fraction)];
    seg.itemRow = {
      boxes: [-0.8, -0.4, 0, 0.4, 0.8].map((x) => ({ x, taken: false, respawn: 0 })),
    };
  }
  // Coin arcs: short lines that reward the racing line, some on the shortcut.
  const coinSpots = [0.07, 0.24, 0.33, 0.5, 0.57, 0.76, 0.93];
  for (const fraction of coinSpots) {
    const start = Math.floor(n * fraction);
    const lane = Math.sin(fraction * 40) * 0.55;
    for (let k = 0; k < 6; k++) {
      const seg = segments[(start + k * 2) % n];
      seg.coins.push({ x: clamp(lane + Math.sin(k * 0.9) * 0.22, -0.85, 0.85), taken: false, bob: k * 0.7 });
    }
  }
  // A rich line of coins down the shortcut alley: risk pays.
  const sc = track.shortcut;
  const scStart = Math.floor(n * sc.at);
  for (let k = 2; k < sc.length - 2; k += 3) {
    const seg = segments[(scStart + k) % n];
    seg.coins.push({ x: sc.side * 1.38, taken: false, bob: k });
  }
}

// Integrate segment curves into a closed outline for the minimap.
function buildMinimapPoints(segments) {
  // Integrate the segment curves into a heading, then distribute the closure
  // error evenly so the outline is one clean closed circuit.
  const factor = 0.0062;
  const totalTurn = segments.reduce((sum, seg) => sum + seg.curve, 0) * factor;
  const targetTurn = (totalTurn >= 0 ? 1 : -1) * Math.PI * 2;
  const correction = (targetTurn - totalTurn) / segments.length;
  const points = [];
  let heading = -Math.PI / 2;
  let x = 0;
  let y = 0;
  for (const seg of segments) {
    points.push({ x, y });
    heading += seg.curve * factor + correction;
    x += Math.cos(heading);
    y += Math.sin(heading);
  }
  // Pull the endpoint back to the start with a linear drift correction.
  for (let i = 0; i < points.length; i++) {
    const t = i / points.length;
    points[i].x -= x * t;
    points[i].y -= y * t;
  }
  // Normalise into a 0..1 box, preserving aspect.
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const span = Math.max(maxX - minX, maxY - minY) || 1;
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  return points.map((p) => ({ x: 0.5 + (p.x - cx) / span, y: 0.5 + (p.y - cy) / span }));
}

// Build a fresh, fully decorated copy of a circuit (item rows reset each race).
export function buildTrack(trackIndex) {
  const track = TRACK_BUILDERS[trackIndex]();
  const builder = new TrackBuilder();
  builder.segments = track.segments;
  builder.markShortcut(track.shortcut.at, track.shortcut.length, track.shortcut.side, track.shortcut.ramp);
  decorate(track, 1234 + trackIndex * 777);
  placeItemRowsAndCoins(track);
  track.index = trackIndex;
  track.length = track.segments.length * SEGMENT_LENGTH;
  track.minimap = buildMinimapPoints(track.segments);
  return track;
}

export function findSegment(track, z) {
  const index = Math.floor(wrap(z, track.length) / SEGMENT_LENGTH) % track.segments.length;
  return track.segments[index];
}

export function segmentProgressPercent(track, z) {
  return wrap(z, SEGMENT_LENGTH) / SEGMENT_LENGTH;
}

// Height of the road surface at a given z, interpolated inside its segment.
export function roadHeightAt(track, z) {
  const seg = findSegment(track, z);
  const t = segmentProgressPercent(track, z);
  return seg.y1 + (seg.y2 - seg.y1) * t;
}

// The curve a kart is about to meet, for AI braking and drift decisions.
export function curveAhead(track, z, lookaheadSegments) {
  let worst = 0;
  const base = findSegment(track, z).index;
  for (let i = 0; i < lookaheadSegments; i++) {
    const seg = track.segments[(base + i) % track.segments.length];
    if (Math.abs(seg.curve) > Math.abs(worst)) worst = seg.curve;
  }
  return worst;
}
