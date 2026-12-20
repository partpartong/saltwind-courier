// The aeroplane: a forgiving arcade flight model with honest consequences.
// Pitch and bank come from the stick, bank turns the nose, throttle sets the
// speed the engine is pulling towards, climbing bleeds speed and diving
// gains it. Fly too slowly and she stalls; meet the ground wrong and the
// mail run ends there. This module is pure maths — no canvas, no DOM — so it
// can be exercised headlessly.

import { PLANE, RINGS, RUNWAY, SCORING, clamp, degToRad, wrapAngle } from './config.js';
import { groundHeight, isWater, onRunway } from './terrain.js';

export function newFlight() {
  return {
    x: PLANE.start.x,
    y: PLANE.start.y,
    z: PLANE.start.z,
    yaw: degToRad(PLANE.startHeadingDeg),
    pitch: 0.02,
    roll: 0,
    speed: PLANE.startSpeed,
    throttle: PLANE.startThrottle,
    fuel: PLANE.fuelSeconds,
    elapsed: 0,
    ringIndex: 0,          // next ring to thread
    ringsHit: 0,
    ringScores: [],
    score: 0,
    stalled: false,
    outcome: null,         // 'landed' | 'crashed' | 'ditched' | 'fuel'
    outcomeNote: '',
    touchdownSink: 0,
    message: '',
    messageUntil: 0,
  };
}

// Unit vector the nose points along.
export function forwardVector(flight) {
  const cp = Math.cos(flight.pitch);
  return {
    x: Math.sin(flight.yaw) * cp,
    y: Math.sin(flight.pitch),
    z: -Math.cos(flight.yaw) * cp,
  };
}

// Vertical speed in metres per second (negative is sinking).
export function verticalSpeed(flight) {
  return Math.sin(flight.pitch) * flight.speed - (flight.stalled ? 9 : 0);
}

export function altitudeAboveGround(flight) {
  return flight.y - Math.max(groundHeight(flight.x, flight.z), 0);
}

// Advance the flight by dt seconds. `stick` is {pitch, roll, throttleDelta,
// brake} with pitch/roll in [-1, 1] (positive pitch = nose up, positive roll
// = bank right). Returns a list of event strings for sound and banners:
// 'ring', 'stall-start', 'landed', 'crashed', 'ditched', 'fuel-empty'.
export function stepFlight(flight, stick, dt) {
  const events = [];
  if (flight.outcome) return events;
  flight.elapsed += dt;

  // Throttle and fuel. An empty tank means the engine stops pulling and the
  // pilot glides; the run is scored where she stops.
  flight.throttle = clamp(flight.throttle + (stick.throttleDelta || 0) * dt, 0, 1);
  if (flight.fuel > 0) {
    flight.fuel = Math.max(0, flight.fuel - dt * (0.35 + flight.throttle * 0.85));
    if (flight.fuel === 0) events.push('fuel-empty');
  }
  const enginePull = flight.fuel > 0 ? flight.throttle : 0;

  // Stick to attitude. Bank eases back towards level when the stick is
  // centred, the way a stable mail plane wants to fly.
  flight.pitch = clamp(flight.pitch + stick.pitch * PLANE.pitchRate * dt, -PLANE.maxPitch, PLANE.maxPitch);
  if (Math.abs(stick.roll) > 0.02) {
    flight.roll = clamp(flight.roll + stick.roll * PLANE.rollRate * dt, -PLANE.maxRoll, PLANE.maxRoll);
  } else {
    flight.roll -= flight.roll * Math.min(1, dt * 1.6);
  }
  // Banked lift turns the aeroplane; a stalled wing barely answers.
  const authority = flight.stalled ? 0.35 : 1;
  flight.yaw = wrapAngle(flight.yaw + Math.sin(flight.roll) * PLANE.turnRate * authority * dt);

  // Speed: the engine pulls towards its throttle speed, gravity trades
  // height for speed and back, the brake (or a hard bank) scrubs speed off.
  const target = PLANE.cruiseThrottleSpeed + enginePull * PLANE.throttleSpeedRange;
  flight.speed += (target - flight.speed) * Math.min(1, dt * 0.45);
  flight.speed -= Math.sin(flight.pitch) * 17 * dt;
  if (stick.brake) flight.speed -= 16 * dt;
  flight.speed -= Math.abs(Math.sin(flight.roll)) * 2.4 * dt;
  flight.speed = clamp(flight.speed, PLANE.minSpeed * 0.6, PLANE.maxSpeed);

  // Stall: too slow with the nose up and the wing lets go — nose drops,
  // sink builds, until speed recovers.
  const wasStalled = flight.stalled;
  flight.stalled = flight.speed < PLANE.stallSpeed;
  if (flight.stalled) {
    flight.pitch = clamp(flight.pitch - dt * 0.55, -PLANE.maxPitch, PLANE.maxPitch);
    if (!wasStalled) events.push('stall-start');
  }

  const prev = { x: flight.x, y: flight.y, z: flight.z };
  const fwd = forwardVector(flight);
  flight.x += fwd.x * flight.speed * dt;
  flight.y += (fwd.y * flight.speed - (flight.stalled ? 9 : 0)) * dt;
  flight.z += fwd.z * flight.speed * dt;
  flight.y = Math.min(flight.y, 900); // soft ceiling; the mail route is low

  checkRing(flight, prev, events);
  checkGround(flight, events);
  return events;
}

// A ring counts when the flight path crosses the hoop's plane inside its
// radius, travelling roughly the way the hoop faces. Only the next ring in
// the course is live, so the route has an order.
function checkRing(flight, prev, events) {
  const ring = RINGS[flight.ringIndex];
  if (!ring) return;
  const facing = degToRad(ring.headingDeg);
  const normal = { x: Math.sin(facing), z: -Math.cos(facing) };
  const sideBefore = (prev.x - ring.x) * normal.x + (prev.z - ring.z) * normal.z;
  const sideAfter = (flight.x - ring.x) * normal.x + (flight.z - ring.z) * normal.z;
  if (sideBefore >= 0 || sideAfter < 0) return; // must cross front to back
  const t = sideBefore / (sideBefore - sideAfter || 1);
  const crossX = prev.x + (flight.x - prev.x) * t;
  const crossY = prev.y + (flight.y - prev.y) * t;
  const crossZ = prev.z + (flight.z - prev.z) * t;
  // Radial distance from the hoop's centre in the hoop's own plane.
  const right = { x: Math.cos(facing), z: Math.sin(facing) };
  const lateral = (crossX - ring.x) * right.x + (crossZ - ring.z) * right.z;
  const vertical = crossY - ring.y;
  const radial = Math.sqrt(lateral * lateral + vertical * vertical);
  if (radial > ring.radius) return;
  const centreBonus = Math.round(SCORING.ringCentreBonus * (1 - radial / ring.radius));
  const gained = SCORING.ringBase + centreBonus;
  flight.ringScores.push(gained);
  flight.ringsHit += 1;
  flight.ringIndex += 1;
  flight.score += gained;
  flight.message = radial < ring.radius * 0.3 ? `Dead centre! +${gained}` : `Ring ${flight.ringsHit}/${RINGS.length}  +${gained}`;
  flight.messageUntil = flight.elapsed + 2.6;
  events.push('ring');
}

// Meeting the ground: a landing if it is the strip, slow, flat and lined up;
// a ditching in the sea; a crash anywhere else. A gentle arrival on flat
// grass is a rough field landing and still ends the run, for fewer points.
function checkGround(flight, events) {
  const ground = Math.max(groundHeight(flight.x, flight.z), 0);
  if (flight.y > ground + 2.2) return;
  flight.y = ground + 2.2;
  flight.touchdownSink = verticalSpeed(flight);
  const headingDeg = ((flight.yaw * 180) / Math.PI % 360 + 360) % 360;
  const aligned = headingDeg < 24 || headingDeg > 336 || (headingDeg > 156 && headingDeg < 204);
  const gentle = flight.touchdownSink > -7 && Math.abs(flight.roll) < 0.35;
  const slowEnough = flight.speed < 62;

  if (isWater(flight.x, flight.z)) {
    flight.outcome = 'ditched';
    flight.outcomeNote = 'She settled into the swell. The mail is damp, the pilot is fine.';
    events.push('ditched');
  } else if (onRunway(flight.x, flight.z) && aligned && gentle && slowEnough) {
    flight.outcome = 'landed';
    const smooth = flight.touchdownSink > -3.2;
    flight.score += SCORING.landingBonus + (smooth ? SCORING.smoothLandingBonus : 0);
    flight.score += Math.round(flight.fuel * SCORING.fuelBonusPerSecond);
    flight.outcomeNote = smooth
      ? 'A greaser — the tower barely heard the tyres kiss the strip.'
      : 'Down safe on the strip, mail intact.';
    events.push('landed');
  } else if (onRunway(flight.x, flight.z)) {
    flight.outcome = 'crashed';
    flight.outcomeNote = !aligned
      ? 'Across the strip instead of along it. The fence did not survive.'
      : 'Too hot and too steep for the strip. The undercarriage folded.';
    events.push('crashed');
  } else if (gentle && flight.speed < 48 && ground < 60) {
    flight.outcome = 'landed';
    flight.score += Math.round(SCORING.landingBonus * 0.4);
    flight.outcomeNote = 'A rough field landing short of the strip. The farmer will want a word.';
    events.push('landed');
  } else {
    flight.outcome = 'crashed';
    flight.outcomeNote = 'The hillside arrived before the strip did.';
    events.push('crashed');
  }
}

// Where the pilot should point next: the live ring, or the strip once the
// course is done. Used by the HUD arrow and the beacon.
export function nextTarget(flight) {
  const ring = RINGS[flight.ringIndex];
  if (ring) return { x: ring.x, y: ring.y, z: ring.z, kind: 'ring', label: `Ring ${flight.ringIndex + 1}` };
  return { x: RUNWAY.centerX, y: RUNWAY.elevation + 30, z: RUNWAY.centerZ, kind: 'runway', label: RUNWAY.name };
}

export function targetBearing(flight) {
  const target = nextTarget(flight);
  const dx = target.x - flight.x;
  const dz = target.z - flight.z;
  return {
    target,
    distance: Math.sqrt(dx * dx + dz * dz),
    bearingRad: Math.atan2(dx, -dz),
  };
}

// Letter grade for the results card.
export function gradeFor(flight) {
  if (flight.outcome !== 'landed') return flight.ringsHit >= 7 ? 'C' : '—';
  const maxScore = RINGS.length * (SCORING.ringBase + SCORING.ringCentreBonus) +
    SCORING.landingBonus + SCORING.smoothLandingBonus;
  const ratio = flight.score / maxScore;
  if (flight.ringsHit === RINGS.length && ratio > 0.82) return 'S';
  if (ratio > 0.66) return 'A';
  if (ratio > 0.48) return 'B';
  return 'C';
}
