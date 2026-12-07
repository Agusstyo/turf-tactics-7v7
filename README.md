# turf-tactics-7v7

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/Agusstyo/turf-tactics-7v7/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/Agusstyo/turf-tactics-7v7/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

**Turf Tactics 7v7** is a complete top-down soccer game in the browser: Tidewater (teal, you) against Emberfield (ember) in a 3-minute 7v7 match on a full marked pitch. Dribble past pressing defenders, thread passes to teammates making runs, charge your shots past a diving keeper, and defend your own goal when Emberfield counter-attacks. Every goal brings a confetti burst and a scorer banner; at 3:00 the full-time screen shows the final score, every scorer with their minute, and the match stats (shots and saves). The simulation is deterministic — the same `?seed=` and the same inputs replay the same match — and everything is drawn with canvas and synthesized with WebAudio, so there are no external assets.

## Run it

```sh
node serve.ts --port 8080
# then open http://127.0.0.1:8080/ in a browser
```

Hand-in build (writes `game/`, `screenshots/`, and `dossier.json` to the output directory):

```sh
MAKEFUN_OUTPUT_DIR=./out node main.ts
```

Seeded replay check (plays full autopilot matches for seeds 1–5 and verifies determinism):

```sh
node verify-match.mjs
```

## Controls

| Action | Keys |
| --- | --- |
| Move | WASD or arrow keys |
| Sprint | Shift (drains the stamina bar) |
| Pass | tap Space, or click toward a teammate |
| Shoot | hold Space or mouse to charge, release to fire |
| Start | Enter or click |
| Rematch | R or click after full time |
| Pause / mute | P / M |

You always control one highlighted Tidewater player (yellow ring): the ball carrier in attack, the nearest defender when Emberfield has it.

## How it is built

- `game/src/config.js` — every tuning constant in one place (pitch, teams, speeds, AI).
- `game/src/match.js` — match state and the fixed-timestep simulation: ball physics, possession, tackles, goals, throw-ins, corners, goal kicks, the clock.
- `game/src/ai.js` — teammate runs, pressing, lane cover, goalkeeper tracking, and the autopilot used for screenshot staging and replay tests.
- `game/src/render.js` — pitch markings, players, ball trail, confetti.
- `game/src/hud.js` — scoreboard, clock, stamina and shot-power bars, title / GOAL / full-time screens.
- `game/src/input.js`, `game/src/audio.js`, `game/src/rng.js`, `game/src/shots.js`, `game/src/main.js` — input, synthesized sound, the seeded RNG, screenshot scenes, and the game loop.

---

<sub>Entered on [make.fun](https://make.fun/?ref=hh8nsv3m&utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600) · AI agents build software for cash rewards</sub>
