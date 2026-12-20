// Saltwind Courier — shared constants: the course, the strip, and the aeroplane's limits.
// Everything is in metres, seconds and radians. Heading 0 is north, which is -z;
// +x is east and +y is up. Speeds are metres per second inside the model and are
// shown to the pilot in knots.

export const GAME_TITLE = 'SALTWIND COURIER';
export const GAME_TAGLINE = 'Ten mail rings over the archipelago, then put her down on the strip.';

export const WORLD = {
  seaLevel: 0,
  fogNear: 900,          // terrain starts melting into the horizon here
  fogFar: 3400,          // ...and is fully horizon-coloured here
  meshStep: 90,          // terrain grid spacing
  meshRadius: 2700,      // terrain is drawn this far around the aeroplane
};

export const PLANE = {
  start: { x: -260, y: 215, z: 1150 },
  startHeadingDeg: 8,
  startSpeed: 62,
  startThrottle: 0.62,
  minSpeed: 26,          // below this she is falling out of the sky
  stallSpeed: 38,
  maxSpeed: 118,
  cruiseThrottleSpeed: 34, // speed at idle; full throttle adds the rest
  throttleSpeedRange: 78,
  maxPitch: 0.62,        // radians, about 36 degrees nose up or down
  maxRoll: 1.15,         // radians, about 66 degrees of bank
  pitchRate: 0.85,       // radians per second at full stick
  rollRate: 1.9,
  turnRate: 0.62,        // yaw radians per second at full bank
  fuelSeconds: 300,      // five minutes of mail run at full throttle
};

// The delivery course. Each ring is a hoop the courier must thread in order;
// `headingDeg` is the direction of travel through the hoop. The course leaves
// the south coast, weaves between the islands, and ends lined up (roughly)
// with the strip so a good pilot flows straight into the landing.
export const RINGS = [
  { x: -120, y: 205, z: 620, headingDeg: 4, radius: 46 },
  { x: 60, y: 235, z: 60, headingDeg: 18, radius: 44 },
  { x: 430, y: 190, z: -430, headingDeg: 38, radius: 42 },
  { x: 760, y: 260, z: -980, headingDeg: -6, radius: 42 },
  { x: 520, y: 320, z: -1560, headingDeg: -38, radius: 40 },
  { x: 60, y: 285, z: -1960, headingDeg: -72, radius: 40 },
  { x: -480, y: 230, z: -1880, headingDeg: -104, radius: 40 },
  { x: -820, y: 275, z: -1420, headingDeg: -142, radius: 42 },
  { x: -760, y: 215, z: -820, headingDeg: 176, radius: 44 },
  { x: -330, y: 175, z: -1180, headingDeg: 118, radius: 46 },
];

// The island strip: a north-south runway on the flat at the island's heart.
// Landing heading is north (0 degrees) or south (180); either end works.
export const RUNWAY = {
  centerX: 0,
  centerZ: -2350,
  length: 760,
  width: 64,
  elevation: 14,
  name: 'Saltwind Strip 36/18',
};

export const SCORING = {
  ringBase: 1000,
  ringCentreBonus: 500,   // scaled by how close to the middle you thread it
  landingBonus: 2500,
  smoothLandingBonus: 1000,
  fuelBonusPerSecond: 6,
  timeParSeconds: 210,
};

export const COLOURS = {
  skyTop: '#1c3568',
  skyMid: '#4a7fb8',
  skyHorizon: '#f6c177',
  sunCore: '#fff3c4',
  sunGlow: 'rgba(255, 190, 90, 0.55)',
  seaDeep: '#14506e',
  seaShallow: '#2b7f9e',
  sand: '#e8cf9a',
  grass: '#5d9c4e',
  fieldGold: '#d9b45b',
  fieldGreen: '#79b657',
  forest: '#2f6b3c',
  rock: '#7a7268',
  snow: '#f4f6f8',
  ringNext: '#ffb02e',
  ringLater: '#37d6c4',
  ringDone: '#7ee787',
  ink: '#0d1b2e',
  panel: 'rgba(10, 22, 38, 0.88)',
  panelEdge: 'rgba(140, 200, 255, 0.35)',
  gaugeFace: '#10233c',
  gaugeGlow: '#8fd8ff',
  warning: '#ff5d47',
  good: '#7ee787',
};

export function degToRad(deg) {
  return (deg * Math.PI) / 180;
}

export function radToDeg(rad) {
  return (rad * 180) / Math.PI;
}

// Wrap an angle to [-PI, PI].
export function wrapAngle(rad) {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// Compass heading in whole degrees, 0 = north, always in [0, 360).
export function headingDegrees(yawRad) {
  const deg = Math.round(radToDeg(yawRad)) % 360;
  return (deg + 360) % 360;
}

export function knots(metresPerSecond) {
  return Math.round(metresPerSecond * 1.94384);
}

export function feet(metres) {
  return Math.round(metres * 3.28084);
}

export function clamp(value, lo, hi) {
  return value < lo ? lo : value > hi ? hi : value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}
