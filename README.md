# Saltwind Courier

[![make.fun bounty](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/partpartong/saltwind-courier/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/partpartong/saltwind-courier/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

The evening mail run over a sunset archipelago. You are the Saltwind
Courier: thread your little high-wing mail plane through ten glowing
delivery rings woven between the islands, then bring her home and land on
the island strip before the tank runs dry. Dead-centre ring passes and a
greased-on landing earn the big points; a stall, a hillside, or a swim
ends the run early.

Everything is drawn and synthesised in code — a software-3D terrain mesh
with fields, pine forest, a village, a lighthouse and a windmill, a chase
and cockpit view, four lit instrument gauges, and a WebAudio engine,
slipstream and ring chimes. No images, no fonts, no libraries, no network.

## How to play

- **Fly the stick** — arrow keys or WASD (↑ / W pushes the nose down,
  ↓ / S pulls it up, ← → / A D bank and turn)
- **Steer with the mouse** — move it away from the centre of the screen
  to bank and pitch; the wheel trims the throttle
- **Throttle** — Shift / Ctrl (or + / −)
- **Air brake** — hold Space (handy on final approach)
- **Camera** — V toggles chase / cockpit view
- **Pause · Help · Mute · Restart** — P · H · M · R

Climbing bleeds speed and diving gains it. Below about 74 kt the wing
stalls: nose down, add power. The amber ring is always next — follow the
beacon and the HUD arrow. Land lined up with the runway, under roughly
120 kt, with a gentle sink rate. Your best score is remembered.

## How to run

The game is static files under `game/` with no build step:

```sh
node serve.ts
# then open http://localhost:8080
```

Opening `game/index.html` directly in a desktop browser also works.

Screenshot scenes are built in, e.g. `game/index.html?shot=ring&seed=7`
(also `cockpit`, `approach`, `results`); `shots.json` lists the four
frames in `screenshots/`.

## Layout

- `game/index.html` — the page; loads the modules below, nothing external
- `game/src/config.js` — course, strip, aeroplane limits, scoring, colours
- `game/src/terrain.js` — the archipelago height field and scatter
- `game/src/flight-model.js` — pure flight maths: stall, rings, landing
- `game/src/renderer.js` — software-3D world: sky, mesh, rings, runway
- `game/src/aircraft.js` — the mail plane and cockpit frame, drawn in code
- `game/src/hud.js` — lit gauges, tapes, banners, title/help/results cards
- `game/src/input.js` — keyboard and mouse
- `game/src/audio.js` — synthesised engine, wind and chimes
- `game/src/shots.js` — deterministic screenshot scenes
- `game/src/main.js` — state machine and main loop
- `main.ts` — hands the entry in (copies `game/` + `screenshots/`, writes
  `dossier.json` via the vendored kit library)
- `serve.ts` — tiny static server for local play

MIT licensed; see `LICENSE`.
