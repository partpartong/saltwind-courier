// Screenshot scenes. Opening the game with ?shot=<name>&seed=<n> poses the
// aeroplane in a deterministic, photogenic moment and renders that frame:
// the cover shot threading a ring over the coast, a cockpit view in the
// hills, final approach to the strip, and the delivered-mail results card.
// These are real frames of the game itself, posed — never composited.

import { RINGS, RUNWAY, degToRad } from './config.js';
import { makeCamera } from './renderer.js';

// Place the aeroplane `distance` metres short of a ring, lined up on the
// hoop's own heading, so the ring fills the windscreen.
function lineUpOnRing(flight, ringIndex, distance, altitudeOffset = 6) {
  const ring = RINGS[ringIndex];
  const heading = degToRad(ring.headingDeg);
  flight.x = ring.x - Math.sin(heading) * distance;
  flight.z = ring.z + Math.cos(heading) * distance;
  flight.y = ring.y + altitudeOffset;
  flight.yaw = heading;
  flight.ringIndex = ringIndex;
  flight.ringsHit = ringIndex;
  flight.ringScores = Array.from({ length: ringIndex }, () => 1240);
  flight.score = ringIndex * 1240;
}

// A short ribbon of wingtip vapour behind the aeroplane so still frames
// still read as motion.
function seedContrails(game) {
  const { flight } = game;
  const back = {
    x: -Math.sin(flight.yaw),
    z: Math.cos(flight.yaw),
  };
  const right = { x: Math.cos(flight.yaw), z: Math.sin(flight.yaw) };
  game.particles = [];
  for (let i = 0; i < 26; i++) {
    const behind = 14 + i * 9;
    for (const side of [-1, 1]) {
      game.particles.push({
        x: flight.x + back.x * behind + right.x * side * 11,
        y: flight.y - 1 - i * 0.22,
        z: flight.z + back.z * behind + right.z * side * 11,
        life: 1.5 - i * 0.045,
        maxLife: 1.5,
        size: 1.6 + i * 0.16,
        colour: '#ffffff',
        alpha: 0.34,
      });
    }
  }
}

export const SHOT_NAMES = ['ring', 'cockpit', 'approach', 'results'];

export function applyShot(name, game) {
  const { flight } = game;
  game.state = 'flying';
  game.cameraMode = 'chase';
  game.time = 14.25; // fixed clock: beacon blink, windsock and pulse agree
  flight.outcome = null;
  flight.outcomeNote = '';
  flight.stalled = false;
  flight.message = '';

  if (name === 'ring') {
    // Cover shot: banking onto the third ring over the east coast.
    lineUpOnRing(flight, 2, 300, 10);
    flight.roll = 0.42;
    flight.pitch = 0.03;
    flight.speed = 76;
    flight.throttle = 0.78;
    flight.fuel = 236;
    flight.elapsed = 74;
    flight.message = 'Ring 2/10  +1,280';
    flight.messageUntil = flight.elapsed + 2;
  } else if (name === 'cockpit') {
    // Behind the glareshield in the high country, ring five ahead.
    lineUpOnRing(flight, 4, 340, 4);
    game.cameraMode = 'cockpit';
    flight.roll = -0.24;
    flight.pitch = 0.05;
    flight.speed = 71;
    flight.throttle = 0.72;
    flight.fuel = 188;
    flight.elapsed = 128;
  } else if (name === 'approach') {
    // Final approach: strip ahead, village and tower to the right, slow
    // and configured with the brake out.
    flight.x = RUNWAY.centerX + 14;
    flight.z = RUNWAY.centerZ + RUNWAY.length / 2 + 400;
    flight.y = RUNWAY.elevation + 64;
    flight.yaw = degToRad(-3);
    flight.pitch = -0.07;
    flight.roll = 0.1;
    flight.speed = 47;
    flight.throttle = 0.34;
    flight.ringIndex = RINGS.length;
    flight.ringsHit = RINGS.length;
    flight.ringScores = Array.from({ length: RINGS.length }, () => 1240);
    flight.score = 12400;
    flight.fuel = 97;
    flight.elapsed = 203;
    flight.message = 'All rings threaded — bring her home';
    flight.messageUntil = flight.elapsed + 2;
  } else if (name === 'results') {
    // Rolled out on the strip, mail delivered, card up.
    flight.x = RUNWAY.centerX;
    flight.z = RUNWAY.centerZ + 60;
    flight.y = RUNWAY.elevation + 2.2;
    flight.yaw = 0;
    flight.pitch = 0;
    flight.roll = 0;
    flight.speed = 0;
    flight.throttle = 0;
    flight.ringIndex = RINGS.length;
    flight.ringsHit = RINGS.length;
    flight.ringScores = [1280, 1310, 1190, 1265, 1220, 1185, 1295, 1210, 1275, 1240];
    flight.score = flight.ringScores.reduce((a, b) => a + b, 0) + 3500 + 582;
    flight.fuel = 97;
    flight.elapsed = 218;
    flight.outcome = 'landed';
    flight.outcomeNote = 'A greaser — the tower barely heard the tyres kiss the strip.';
    game.state = 'results';
    game.bestScore = flight.score;
    game.isNewBest = true;
  } else {
    return false;
  }

  seedContrails(game);
  game.cam = makeCamera(flight);
  // Bank the camera with the posed aeroplane so the horizon tilt matches.
  game.cam.roll = flight.roll;
  return true;
}
