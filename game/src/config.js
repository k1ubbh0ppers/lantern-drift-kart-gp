// Lantern Drift GP — shared constants, racer roster, item catalogue, difficulties.
// Everything the other modules agree on lives here so tuning happens in one place.

export const VIEW_WIDTH = 1280;
export const VIEW_HEIGHT = 720;

// --- pseudo-3D road geometry -------------------------------------------------
export const SEGMENT_LENGTH = 200;      // world units per road segment
export const RUMBLE_LENGTH = 3;         // segments per colour band
export const ROAD_WIDTH = 2100;         // half-width of the road in world units
export const CAMERA_HEIGHT = 1180;      // camera height above the road surface
export const CAMERA_DEPTH = 0.84;       // focal depth of the projection
export const DRAW_DISTANCE = 96;        // segments drawn ahead of the camera
export const FOG_DENSITY = 4.6;         // exponential fog strength
export const PLAYER_Z = CAMERA_HEIGHT * CAMERA_DEPTH; // camera-to-kart distance

// --- kart performance ---------------------------------------------------------
export const MAX_SPEED = 12400;                       // world units per second
export const ACCELERATION = MAX_SPEED / 4.2;          // reaches top speed in ~4s
export const BRAKING = -MAX_SPEED / 1.1;
export const DECELERATION = -MAX_SPEED / 6;           // coasting drag
export const OFFROAD_LIMIT = MAX_SPEED * 0.42;        // grass / plaza crawl
export const OFFROAD_DECEL = -MAX_SPEED / 1.4;
export const BOOST_TOP_SPEED = MAX_SPEED * 1.38;      // while a boost burns
export const CENTRIFUGAL = 0.235;                     // curve push on the kart
export const STEER_RATE = 2.35;                       // lateral units per second
export const TOTAL_LAPS = 3;
export const RACER_COUNT = 8;
export const MAX_COINS = 10;                          // each coin: +0.45% top speed
export const COIN_TOP_SPEED_BONUS = 0.0045;

// Drift charge tiers: hold a drift this long, release for a boost of that length.
export const DRIFT_TIERS = [
  { charge: 0.65, boost: 0.55, spark: '#57c8ff', name: 'blue' },
  { charge: 1.35, boost: 1.05, spark: '#ffb347', name: 'orange' },
  { charge: 2.15, boost: 1.7, spark: '#e879ff', name: 'violet' },
];

// --- the eight racers ----------------------------------------------------------
// Food-stall names, saturated liveries, each with a helmet stripe so the grid
// reads at thumbnail size.
export const RACERS = [
  { name: 'YOU',    body: '#ff4757', accent: '#ffd32a', helmet: '#ff4757', stripe: '#ffffff', skin: '#f2c49b' },
  { name: 'MOMO',   body: '#ff9ff3', accent: '#5f27cd', helmet: '#f368e0', stripe: '#ffffff', skin: '#f7d7b5' },
  { name: 'BAO',    body: '#1dd1a1', accent: '#065f46', helmet: '#10ac84', stripe: '#fef9c3', skin: '#e8b48a' },
  { name: 'PEPPER', body: '#ff6b35', accent: '#7c2d12', helmet: '#e84118', stripe: '#ffd32a', skin: '#c98a5e' },
  { name: 'NOODLE', body: '#54a0ff', accent: '#1e3a8a', helmet: '#2e86de', stripe: '#ffffff', skin: '#f2c49b' },
  { name: 'TOFU',   body: '#f5f6fa', accent: '#e84118', helmet: '#dfe6e9', stripe: '#e84118', skin: '#f7d7b5' },
  { name: 'PLUM',   body: '#8854d0', accent: '#2d1b4e', helmet: '#6c3fb5', stripe: '#ff9ff3', skin: '#e8b48a' },
  { name: 'GINGER', body: '#f7b731', accent: '#92400e', helmet: '#fa8231', stripe: '#065f46', skin: '#c98a5e' },
];

// --- items ---------------------------------------------------------------------
// Rolled from glowing item boxes. The further back you run, the stronger the roll:
// leaders get defence, tail-enders get comebacks.
export const ITEMS = {
  boost:      { name: 'Lantern Boost',   short: 'BOOST',    color: '#ffb020', blurb: 'A lit lantern rocket: big speed for 2.4s.' },
  firecracker:{ name: 'Firecracker',     short: 'CRACKER',  color: '#ff4757', blurb: 'Homes at the kart ahead and spins it once.' },
  oil:        { name: 'Chili Oil',       short: 'OIL',      color: '#e84118', blurb: 'Drop a slick behind you. One spin, no chains.' },
  shield:     { name: 'Bubble Shield',   short: 'SHIELD',   color: '#57c8ff', blurb: 'A soap bubble that eats one hit.' },
  magnet:     { name: 'Coin Magnet',     short: 'MAGNET',   color: '#ffd32a', blurb: 'Pulls nearby coins in for 8 seconds.' },
};

// Weight tables by position band: [front (1-2), mid (3-5), back (6-8)].
export const ITEM_WEIGHTS = {
  boost:       [6, 26, 38],
  firecracker: [10, 24, 30],
  oil:         [38, 20, 8],
  shield:      [34, 18, 8],
  magnet:      [12, 12, 16],
};

export const BOOST_ITEM_TIME = 2.4;
export const SHIELD_TIME = 12;
export const MAGNET_TIME = 8;
export const SPIN_TIME = 1.15;          // exactly one spin per hit
export const SPIN_GRACE = 1.6;          // brief immunity after a spin, no stun-locks
export const ITEM_RESPAWN_TIME = 6;     // seconds before a taken box row refills

// --- difficulties ---------------------------------------------------------------
export const DIFFICULTIES = [
  { id: 'easy',   name: 'EASY',   aiTopSpeed: 0.885, aiCorner: 0.82, rubberBand: 0.075, itemRate: 0.45, shortcutRate: 0.0 },
  { id: 'normal', name: 'NORMAL', aiTopSpeed: 0.93,  aiCorner: 0.9,  rubberBand: 0.055, itemRate: 0.8,  shortcutRate: 0.25 },
  { id: 'hard',   name: 'HARD',   aiTopSpeed: 0.972, aiCorner: 0.97, rubberBand: 0.035, itemRate: 1.15, shortcutRate: 0.6 },
];

// --- helpers --------------------------------------------------------------------
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const wrap = (v, max) => ((v % max) + max) % max;

// Deterministic PRNG so shot mode and track decoration are stable frame to frame.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Blend two #rrggbb colours; used for fogging road bands toward the horizon.
export function mixColor(hexA, hexB, t) {
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const r = Math.round(lerp((a >> 16) & 255, (b >> 16) & 255, t));
  const g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, t));
  const bl = Math.round(lerp(a & 255, b & 255, t));
  return `rgb(${r},${g},${bl})`;
}

export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '--:--.--';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

export function ordinal(n) {
  const suffix = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (suffix[(v - 20) % 10] || suffix[v] || suffix[0]);
}
