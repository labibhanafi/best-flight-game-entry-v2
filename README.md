[![make.fun](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/c/best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/labibhanafi/best-flight-game-entry-v2/rank.svg)](https://make.fun/c/best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/labibhanafi/best-flight-game-entry-v2/reward.svg)](https://make.fun/c/best-flight-game-20261126-0057)

# Ember Isles — Sunset Mail Run

An original 3D flight game built for the [make.fun best flight game bounty](https://make.fun/bounty/best-flight-game-20261126-0057): fly the mail plane through glowing sky rings over a volcanic archipelago at golden hour, mind your fuel, and bring her home to the Ember runway as the sun goes down.

This is v2 — a ground-up rebuild after v1 placed 2856th of 6258 in round 1. What changed: a sunset world with a live volcano, a lit harbour town and a lighthouse; a bigger, better-built mail plane with a spinning prop and nav lights; glowing glass instruments; five missions instead of three; and a rewritten autopilot (glideslope + flare, terrain avoidance, wind-drift compensation) that wins all five missions headlessly.

## How to play

Open `game/index.html` in desktop Chrome (or run `node serve.ts` and visit http://localhost:8080). No network, no build step — every file the game loads lives under `game/`.

| Control | Action |
| --- | --- |
| ↑ / W | Climb |
| ↓ / S | Dive |
| ← → / Q E | Bank and turn |
| Shift / Ctrl | Throttle up / down |
| Mouse drag | Steer like a yoke |
| Mouse wheel | Trim throttle |
| A | Autopilot assist |
| P | Pause · R restart |

## Missions

1. **Ring Run** — thread 12 sky rings, then land on Ember Strip at sunset.
2. **Island Hop** — fly the mail to Paloma Strip, touch down, race home. Two landings, one tank.
3. **Volcano Survey** — photograph four landmarks from the right altitude, then land.
4. **Storm Courier** — 9 rings in a gale with rain on the windscreen. Seven-minute clock.
5. **Night Mail** — dusk run: lit rings, lit runway, one careful landing in the dark.

Score: rings are 100 points each (25 bonus for a dead-centre pass), survey photos 150 each, landings 200 (100 bonus for a greased touchdown), plus fuel and time bonuses. Fly too slow and the wing stalls; land hard, ditch in the sea or clip the volcano and the sortie is lost.

## Autopilot proof

The autopilot (the same one the player toggles with `A`) was flown headlessly in Node against the real flight model and mission logic — `node autopilot-test.mjs` in the work dir:

- Ring Run **WON** 1657 — 12/12 rings, touchdown 1.39 m/s, 167 s, 78% fuel left
- Island Hop **WON** 756 — landings Paloma + Ember, 181 s, 78% fuel left
- Volcano Survey **WON** 1020 — 4/4 photos, 337 s, 60% fuel left
- Storm Courier **WON** 1784 — 9/9 rings, 202 s, 74% fuel left
- Night Mail **WON** 1068 — 6/6 rings, 126 s, 84% fuel left

## Layout

- `game/index.html` — the page: HUD, screens, import map for three.js
- `game/src/config.js` — world constants, missions, terrain math (pure, testable)
- `game/src/flightModel.js` — physics + autopilot (pure, testable in Node)
- `game/src/missions.js` — mission state and scoring (pure)
- `game/src/world.js` — three.js scenery: sunset sky, sea, volcano, town, lighthouse, runways, rings
- `game/src/aircraft.js` — the mail plane mesh
- `game/src/hud.js` — lit instruments: attitude, compass tape, fuel/throttle gauges
- `game/src/controls.js` — keyboard + mouse input
- `game/src/sound.js` — procedural WebAudio (engine, wind, chimes)
- `game/src/shotScenes.js` — screenshot staging (real flights, deterministic)
- `game/src/main.js` — the loop and the screens
- `game/vendor/three.module.min.js` — vendored three.js r160
- `main.ts` — the hand-in program (Node 22, stdlib only)
