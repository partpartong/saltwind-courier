// The archipelago itself: a deterministic height field made of island humps,
// a ridge of hills down the main island, and a flattened apron for the strip.
// No noise tables and no assets — the same maths paints the mesh, decides
// where trees and houses sit, and tells the flight model where the ground is.

import { RUNWAY, WORLD, clamp } from './config.js';

// Island humps: centre, radius and peak height. The big one in the middle
// carries the strip; the ring course threads the gaps between the others.
const ISLANDS = [
  { x: 0, z: -1400, radius: 1500, peak: 150 },     // main island
  { x: -1150, z: -500, radius: 720, peak: 120 },   // west island, lighthouse point
  { x: 1250, z: -1100, radius: 780, peak: 135 },   // east island
  { x: 900, z: 500, radius: 620, peak: 85 },       // south-east islet
  { x: -950, z: 750, radius: 560, peak: 70 },      // south-west islet
  { x: 150, z: -3300, radius: 900, peak: 170 },    // far north island, backdrop
  { x: -1900, z: -2100, radius: 800, peak: 110 },
  { x: 2000, z: -2400, radius: 850, peak: 125 },
];

// A small deterministic hash so fields, trees and houses are stable between
// frames and between runs with the same seed.
export function hash2(ix, iz, seed = 0) {
  let h = (ix * 374761393 + iz * 668265263 + seed * 974634211) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

function islandHeight(island, x, z) {
  const dx = x - island.x;
  const dz = z - island.z;
  const d = Math.sqrt(dx * dx + dz * dz) / island.radius;
  if (d >= 1) return 0;
  // Smooth dome with a flattened top, so the middle reads as high ground
  // rather than a spike.
  const dome = Math.cos(d * Math.PI * 0.5);
  return island.peak * dome * dome * (0.72 + 0.28 * dome);
}

// Rolling detail so slopes are not billiard-table smooth: two sine octaves,
// stronger on high ground, fading out at the shoreline.
function detailHeight(x, z, base) {
  const lift = clamp(base / 90, 0, 1);
  const a = Math.sin(x * 0.0042 + z * 0.0017) * Math.cos(z * 0.0036 - x * 0.0011);
  const b = Math.sin(x * 0.013 + 1.7) * Math.sin(z * 0.011 - 0.6);
  return (a * 16 + b * 5) * lift;
}

// How strongly the strip apron flattens the ground at a point: 1 on the
// runway itself, easing to 0 at the edge of the graded area. The graded
// area runs well past both thresholds, carving a flat approach corridor
// through the hills so a normal glidepath clears the ground on final.
function apronWeight(x, z) {
  const dx = Math.abs(x - RUNWAY.centerX);
  const dz = Math.abs(z - RUNWAY.centerZ);
  const halfW = RUNWAY.width / 2 + 130;
  const halfL = RUNWAY.length / 2 + 820;
  if (dx > halfW || dz > halfL) return 0;
  const tx = 1 - dx / halfW;
  const tz = 1 - dz / halfL;
  const t = Math.min(tx, tz);
  return clamp(t * 3, 0, 1);
}

// Ground height in metres. Negative means seabed; the renderer clamps the
// mesh to sea level and the flight model treats anything at or below zero
// as water.
export function groundHeight(x, z) {
  let h = -26; // seabed
  for (const island of ISLANDS) h += islandHeight(island, x, z);
  if (h > 0) h += detailHeight(x, z, h);
  const w = apronWeight(x, z);
  if (w > 0) h = h * (1 - w) + RUNWAY.elevation * w;
  return h;
}

export function isWater(x, z) {
  return groundHeight(x, z) <= WORLD.seaLevel + 0.5;
}

// True when a point is over the paved strip (with a small shoulder margin).
export function onRunway(x, z, margin = 6) {
  return (
    Math.abs(x - RUNWAY.centerX) <= RUNWAY.width / 2 + margin &&
    Math.abs(z - RUNWAY.centerZ) <= RUNWAY.length / 2 + margin
  );
}

// Surface kind at a point, used for mesh colouring and for deciding what a
// touchdown means. `cellX/cellZ` identify the mesh quad for field patchwork.
export function surfaceKind(x, z, height) {
  if (height <= 0.6) return 'sea';
  if (onRunway(x, z, 26)) return 'apron';
  if (height < 4) return 'sand';
  if (height > 138) return 'snow';
  if (height > 96) return 'rock';
  if (height > 58) return 'forest';
  return 'field';
}

// Deterministic scatter: trees on forested slopes, houses near the strip and
// along the south coast. Positions are generated per grid cell so the
// renderer only asks for the cells around the aeroplane.
export function scatterInCell(cellX, cellZ, seed) {
  const items = [];
  const cx = cellX * 160;
  const cz = cellZ * 160;
  const roll = hash2(cellX, cellZ, seed);
  const h = groundHeight(cx, cz);
  if (h > 22 && h < 120 && roll < 0.82) {
    const count = 2 + Math.floor(hash2(cellZ, cellX, seed + 5) * 4);
    for (let i = 0; i < count; i++) {
      const px = cx + (hash2(cellX + i * 7, cellZ, seed + 11) - 0.5) * 150;
      const pz = cz + (hash2(cellX, cellZ + i * 13, seed + 17) - 0.5) * 150;
      const ph = groundHeight(px, pz);
      if (ph > 14 && ph < 125 && !onRunway(px, pz, 90)) {
        items.push({ kind: 'pine', x: px, y: ph, z: pz, size: 13 + hash2(i, cellX, seed) * 10 });
      }
    }
  }
  // The village: a loose cluster south of the strip and a few farmhouses.
  const nearVillage = Math.abs(cx - 210) < 420 && Math.abs(cz - (RUNWAY.centerZ + 620)) < 380;
  if (nearVillage && h > 4 && roll > 0.45 && !onRunway(cx, cz, 120)) {
    items.push({
      kind: 'house',
      x: cx + (roll - 0.5) * 60,
      y: h,
      z: cz + (hash2(cellZ, cellX, seed + 3) - 0.5) * 60,
      size: 10 + roll * 6,
      roof: roll > 0.72 ? '#b5502e' : '#7a4a35',
    });
  }
  return items;
}

// Landmarks the pilot can navigate by.
export const LANDMARKS = [
  { kind: 'lighthouse', x: -760, z: -260, label: 'West Light' },
  { kind: 'tower', x: 150, z: RUNWAY.centerZ + 470, label: 'Saltwind Tower' },
  { kind: 'windmill', x: 640, z: -620, label: 'East Mill' },
];

export function landmarkHeight(landmark) {
  return Math.max(groundHeight(landmark.x, landmark.z), 2);
}
