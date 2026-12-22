# Lantern Drift GP — Night Market Kart Cup

[![make.fun bounty](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/k1ubbh0ppers/lantern-drift-kart-gp/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/k1ubbh0ppers/lantern-drift-kart-gp/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)

A complete, original kart racer that runs offline in a desktop browser from its
own static files. Eight racers, three laps, glowing item boxes, drift boosts and
a festival that never dims: race the night-market main street, the riverside
lantern fair and the stacked rooftops of a mountain town, and cross the finish
line first.

Open `game/index.html` in Chrome (or serve `game/` with any static server) and
play. No network, no build step, no external assets — every sprite is drawn with
canvas shapes and every sound is synthesised with WebAudio.

## The cup

- **Night Market Main Street** — stalls, steam and a dumpling hairpin. The
  Pepper-Pot Alley behind the sweeper cuts the corner if you dare thread it.
- **Riverside Lantern Fair** — floating lanterns, a bridge climb, willow esses
  and a boardwalk shortcut past the pavilion corner.
- **Mountain Town Steps** — switchbacks over stacked rooftops, a big descent,
  and the Terrace Jump ramp that launches you over the sweep.

Each track is a pseudo-3D segment road with hills, festival arches, lantern
strings, roadside stalls, boats, pavilions and stacked houses, plus one shortcut
lane per circuit: a narrow glowing alley that runs progress faster than the road
it cuts, lined with coins, with walls close enough to punish greed.

## Racing

- **8 racers** — you start at the back of the grid against MOMO, BAO, PEPPER,
  NOODLE, TOFU, PLUM and GINGER. The AI picks racing lines, brakes for corners,
  drifts the fast ones, dives for shortcuts on higher difficulties, uses its
  items, and is kept honest by a gentle rubber band so the pack never strings out.
- **Drift boosts** — hold drift through a corner and the sparks charge blue,
  orange, then violet; release for a boost that grows with the charge.
- **Items from glowing boxes** — rows of five boxes refill around the lap, and
  the further back you run, the stronger your roll:
  - *Lantern Boost* — a lit-lantern rocket for 2.4 seconds of big speed.
  - *Firecracker* — homes at the kart ahead and spins it exactly once.
  - *Chili Oil* — drop a slick behind you; one spin, no stun-lock chains.
  - *Bubble Shield* — a soap bubble that eats one hit.
  - *Coin Magnet* — pulls nearby coins in for 8 seconds.
- **Coins** — arcs on the racing line and a rich line down every shortcut. Each
  coin raises your top speed a little, up to ten; a spin spills half of them.
- **Full race loop** — menu with a live attract race behind it, track and
  difficulty select, countdown with start lights and a rocket-start rev bonus,
  three laps with lap banners and best-lap tracking, pause, restart, and a
  podium results screen with the full standings.
- **HUD** — big lap counter, position, race clock, item slot, coin count,
  speedometer, drift-charge meter and a live minimap with all eight racers.
- **Sound** — synthesised engine, drift squeal, item jingles, firecracker pops,
  countdown beeps, lap fanfares and a pentatonic festival music loop.

## Controls

| Action | Keys |
| --- | --- |
| Drive / steer | `WASD` or arrow keys |
| Drift (hold, release for boost) | `SPACE` or `SHIFT` |
| Use item | `E` or `ENTER` |
| Pause | `P` or `ESC` |
| Restart race | `R` |
| Mute | `M` |
| Menus | mouse, or arrows + `ENTER` |

## Structure

One file, one job, under `game/src/`:

- `config.js` — constants, racer roster, item catalogue, difficulties
- `tracks.js` — the three circuits as segment data, decoration, minimap outline
- `input.js` — keyboard and mouse
- `audio.js` — WebAudio synthesis: engine, effects, music
- `kart-physics.js` — driving, drifting, boosts, spin-outs, shortcut lanes
- `ai-racers.js` — racing lines, corner braking, rubber band, item decisions
- `items.js` — item rolls, pickups, hazards, projectiles, particles
- `render-track.js` — pseudo-3D road, sky, sprites, pickups, particles
- `render-karts.js` — the kart painter: liveries, flames, bubbles, spin-outs
- `hud.js` — HUD, minimap, menus, countdown, pause, podium results
- `main.js` — game state machine, main loop, screenshot poses

`main.ts` at the repository root hands the game in: it copies `game/` and
`screenshots/` to the output directory and writes `dossier.json` with the kit's
`buildDossier` from `vendor/makefun-game.ts`.
