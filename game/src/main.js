// Saltwind Courier — main loop and state machine. States: title (the mail
// plane circles the archipelago on autopilot behind the card), flying,
// paused, help, and results. The flight model, renderer, HUD, input and
// audio each live in their own module; this file wires them together,
// spawns vapour trails, and turns model events into banners and sounds.

import { RINGS, clamp } from './config.js';
import { newFlight, stepFlight } from './flight-model.js';
import { chaseCamera, drawWorld, makeCamera } from './renderer.js';
import { drawAircraftChase, drawCockpitFrame } from './aircraft.js';
import { drawHud } from './hud.js';
import { Input } from './input.js';
import { CourierAudio } from './audio.js';
import { applyShot } from './shots.js';

const WIDTH = 1280;
const HEIGHT = 720;
const BEST_KEY = 'saltwind-courier-best';

const canvas = document.getElementById('sky');
canvas.width = WIDTH;
canvas.height = HEIGHT;
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(window.location.search);
const seed = Number.parseInt(params.get('seed') || '7', 10) || 7;
const shotName = params.get('shot');

const input = new Input(canvas);
const audio = new CourierAudio();

const game = {
  state: 'title',
  previousState: 'title',
  flight: newFlight(),
  cam: null,
  seed,
  time: 0,
  particles: [],
  cameraMode: 'chase',
  muted: false,
  bestScore: loadBest(),
  isNewBest: false,
  outcomeAt: null,
  shake: 0,
};
game.cam = makeCamera(game.flight);

function loadBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) || '0', 10) || 0;
  } catch {
    return 0; // storage can be unavailable on file:// — the game flies on
  }
}

function saveBest(score) {
  try {
    window.localStorage.setItem(BEST_KEY, String(score));
  } catch {
    // Non-fatal: the results card still shows the score.
  }
}

function resetFlight() {
  game.flight = newFlight();
  game.cam = makeCamera(game.flight);
  game.particles = [];
  game.outcomeAt = null;
  game.isNewBest = false;
  game.shake = 0;
}

function startRun() {
  resetFlight();
  game.state = 'flying';
  audio.unlock();
  audio.click();
}

// Title-screen autopilot: a lazy banked circle over the south coast so the
// card sits over a living scene. The stick is synthetic; the model is real.
function autopilotStick(flight) {
  // Hold a gentle bank and a target altitude: stick inputs are proportional
  // to the error, so the attitude settles instead of winding to the stops.
  const desiredPitch = clamp((225 - flight.y) / 320, -0.1, 0.1);
  const pitch = clamp((desiredPitch - flight.pitch) * 2.4, -0.6, 0.6);
  const roll = clamp((0.36 - flight.roll) * 1.8, -0.7, 0.7);
  return { pitch, roll, throttleDelta: (0.66 - flight.throttle) * 0.8, brake: false };
}

function spawnTrails(dt) {
  const { flight } = game;
  if (game.state !== 'flying' && game.state !== 'title') return;
  const back = { x: -Math.sin(flight.yaw), z: Math.cos(flight.yaw) };
  const right = { x: Math.cos(flight.yaw), z: Math.sin(flight.yaw) };
  const loadFactor = Math.abs(Math.sin(flight.roll));
  // Wingtip vapour when she is working in a bank.
  if (loadFactor > 0.28 && flight.speed > 52) {
    for (const side of [-1, 1]) {
      game.particles.push({
        x: flight.x + back.x * 12 + right.x * side * 11,
        y: flight.y - 1,
        z: flight.z + back.z * 12 + right.z * side * 11,
        life: 1.4,
        maxLife: 1.4,
        size: 1.7,
        colour: '#ffffff',
        alpha: 0.3,
      });
    }
  }
  // Exhaust puffs at high throttle.
  if (flight.throttle > 0.72 && Math.random() < dt * 22) {
    game.particles.push({
      x: flight.x + back.x * 8 + right.x * 2,
      y: flight.y - 2,
      z: flight.z + back.z * 8 + right.z * 2,
      life: 0.9,
      maxLife: 0.9,
      size: 1.2,
      colour: '#cfd8e2',
      alpha: 0.22,
    });
  }
}

function burstAtRing() {
  const ring = RINGS[game.flight.ringIndex - 1];
  if (!ring) return;
  for (let i = 0; i < 42; i++) {
    const a = (i / 42) * Math.PI * 2;
    game.particles.push({
      x: ring.x + Math.cos(a) * ring.radius * 0.55,
      y: ring.y + Math.sin(a) * ring.radius * 0.55,
      z: ring.z,
      life: 1.1,
      maxLife: 1.1,
      size: 2.1,
      colour: i % 3 ? '#ffb02e' : '#ffe9a8',
      alpha: 0.85,
    });
  }
}

function updateParticles(dt) {
  for (const particle of game.particles) particle.life -= dt;
  game.particles = game.particles.filter((p) => p.life > 0);
  if (game.particles.length > 700) game.particles.splice(0, game.particles.length - 700);
}

function handleEvents(events) {
  for (const event of events) {
    if (event === 'ring') {
      const gained = game.flight.ringScores[game.flight.ringScores.length - 1] || 1000;
      audio.ringChime((gained - 1000) / 500);
      burstAtRing();
      if (game.flight.ringIndex >= RINGS.length) {
        game.flight.message = 'All rings threaded — bring her home';
        game.flight.messageUntil = game.flight.elapsed + 3.2;
      }
    } else if (event === 'stall-start') {
      audio.stallBeep(performance.now());
    } else if (event === 'fuel-empty') {
      game.flight.message = 'Tank dry — glide her in';
      game.flight.messageUntil = game.flight.elapsed + 3;
    } else if (event === 'landed') {
      audio.touchdown(game.flight.touchdownSink > -3.2);
      game.outcomeAt = game.time;
    } else if (event === 'ditched') {
      audio.splash();
      game.outcomeAt = game.time;
    } else if (event === 'crashed') {
      audio.crash();
      game.shake = 14;
      game.outcomeAt = game.time;
      for (let i = 0; i < 36; i++) {
        game.particles.push({
          x: game.flight.x + (Math.random() - 0.5) * 18,
          y: game.flight.y + Math.random() * 9,
          z: game.flight.z + (Math.random() - 0.5) * 18,
          life: 1.8,
          maxLife: 1.8,
          size: 3.2,
          colour: i % 4 ? '#5a5148' : '#ff8a3c',
          alpha: 0.55,
        });
      }
    }
  }
}

function handleActions() {
  for (const action of input.drainActions()) {
    if (action === 'mute') {
      audio.unlock();
      game.muted = audio.toggleMute();
    } else if (action === 'camera') {
      game.cameraMode = game.cameraMode === 'chase' ? 'cockpit' : 'chase';
      audio.click();
    } else if (action === 'pause') {
      if (game.state === 'flying') game.state = 'paused';
      else if (game.state === 'paused' || game.state === 'help') game.state = game.previousState === 'help' ? 'flying' : game.previousState;
      if (game.state === 'paused') game.previousState = 'flying';
    } else if (action === 'help') {
      if (game.state === 'help') game.state = game.previousState;
      else if (game.state === 'flying' || game.state === 'title' || game.state === 'paused') {
        game.previousState = game.state === 'paused' ? 'flying' : game.state;
        game.state = 'help';
      }
    } else if (action === 'restart') {
      if (game.state !== 'title') startRun();
    } else if (action === 'confirm') {
      audio.unlock();
      if (game.state === 'title' || game.state === 'results') startRun();
      else if (game.state === 'help') game.state = game.previousState;
    }
  }
  input.setFlying(game.state === 'flying');
}

function finishRunIfReady() {
  if (game.outcomeAt === null || game.state !== 'flying') return;
  if (game.time - game.outcomeAt < 1.7) return;
  game.state = 'results';
  if (game.flight.score > game.bestScore) {
    game.bestScore = game.flight.score;
    game.isNewBest = true;
    saveBest(game.bestScore);
  }
}

function update(dt) {
  game.time += dt;
  handleActions();

  if (game.state === 'title') {
    // Keep her circling behind the card; wrap her back if she drifts far.
    stepFlight(game.flight, autopilotStick(game.flight), dt);
    if (Math.hypot(game.flight.x, game.flight.z + 700) > 2600) resetFlight();
    game.flight.fuel = 300;
    game.flight.elapsed = 0;
    spawnTrails(dt);
  } else if (game.state === 'flying') {
    const stick = input.stick(performance.now());
    const events = stepFlight(game.flight, stick, dt);
    handleEvents(events);
    if (game.flight.stalled) audio.stallBeep(performance.now());
    spawnTrails(dt);
    finishRunIfReady();
  }
  updateParticles(dt);
  chaseCamera(game.cam, game.flight, dt);
  audio.update(game.flight.throttle, game.flight.speed, game.state === 'flying');
  game.shake = Math.max(0, game.shake - dt * 22);
}

function render() {
  ctx.save();
  if (game.shake > 0) {
    ctx.translate((Math.random() - 0.5) * game.shake, (Math.random() - 0.5) * game.shake);
  }
  const view = {
    flight: game.flight,
    cam: game.cam,
    seed: game.seed,
    time: game.time,
    particles: game.particles,
    width: WIDTH,
    height: HEIGHT,
    state: game.state,
    muted: game.muted,
    bestScore: game.bestScore,
    isNewBest: game.isNewBest,
  };
  const world = drawWorld(ctx, view);
  if (game.cameraMode === 'cockpit' && game.state !== 'title') {
    drawCockpitFrame(ctx, view);
  } else {
    drawAircraftChase(ctx, view);
  }
  drawHud(ctx, view, world);
  ctx.restore();
}

// Screenshot mode: pose the scene and render one exact frame. The render is
// repeated on the next animation frame so headless captures that wait for
// a frame still see the posed scene.
if (shotName && applyShot(shotName, game)) {
  document.title = `Saltwind Courier — ${shotName}`;
  render();
  requestAnimationFrame(() => {
    render();
    window.__shotReady = shotName;
  });
} else {
  let last = performance.now();
  const frame = (now) => {
    const dt = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    update(dt);
    render();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

// A small handle for headless checks and curious pilots in the console.
window.__saltwind = game;
