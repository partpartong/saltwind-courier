// The world renderer: a small software-3D painter on a 2D canvas. Terrain is
// a height-field mesh built around the aeroplane each frame, quads sorted
// far-to-near and fogged into a golden-hour horizon. On top of the mesh go
// the strip, the delivery rings with their beacons, pines, houses, the
// lighthouse, clouds and vapour trails. No images, no libraries — every
// pixel is drawn from the same maths that flies the aeroplane.

import { COLOURS, RINGS, RUNWAY, WORLD, clamp, degToRad, lerp } from './config.js';
import { LANDMARKS, groundHeight, hash2, landmarkHeight, scatterInCell, surfaceKind } from './terrain.js';
import { nextTarget } from './flight-model.js';

const SUN_YAW = degToRad(-58);      // low in the west-northwest
const SUN_ELEVATION = 0.17;
const scatterCache = new Map();

export function makeCamera(flight) {
  return {
    x: flight.x,
    y: flight.y + 7,
    z: flight.z,
    yaw: flight.yaw,
    pitch: flight.pitch * 0.82 - 0.035,
    roll: flight.roll,
  };
}

// Ease the camera after the aeroplane so the world swings smoothly instead
// of snapping with every stick input.
export function chaseCamera(cam, flight, dt) {
  const k = Math.min(1, dt * 5.5);
  cam.x = flight.x;
  cam.y = flight.y + 7;
  cam.z = flight.z;
  let dyaw = flight.yaw - cam.yaw;
  while (dyaw > Math.PI) dyaw -= Math.PI * 2;
  while (dyaw < -Math.PI) dyaw += Math.PI * 2;
  cam.yaw += dyaw * k;
  cam.pitch += (flight.pitch * 0.82 - 0.035 - cam.pitch) * k;
  cam.roll += (flight.roll - cam.roll) * Math.min(1, dt * 7);
  return cam;
}

class Projector {
  constructor(cam, width, height) {
    this.cam = cam;
    this.cx = width / 2;
    this.cy = height / 2;
    this.focal = height * 0.86;
    this.sinYaw = Math.sin(cam.yaw);
    this.cosYaw = Math.cos(cam.yaw);
    this.sinPitch = Math.sin(cam.pitch);
    this.cosPitch = Math.cos(cam.pitch);
    // The horizon tilts against the bank, but only part-way: a chase camera
    // rolls with the aeroplane a little.
    this.worldRoll = -cam.roll * 0.68;
    this.cosRoll = Math.cos(this.worldRoll);
    this.sinRoll = Math.sin(this.worldRoll);
  }

  // World point to camera space: x right, y up, z depth ahead.
  toCamera(x, y, z) {
    const dx = x - this.cam.x;
    const dy = y - this.cam.y;
    const dz = z - this.cam.z;
    const right = dx * this.cosYaw + dz * this.sinYaw;
    const ahead = dx * this.sinYaw - dz * this.cosYaw;
    return {
      x: right,
      y: dy * this.cosPitch - ahead * this.sinPitch,
      z: dy * this.sinPitch + ahead * this.cosPitch,
    };
  }

  // Camera-space point to screen. Caller guarantees z is safely positive.
  toScreen(p) {
    const sx = (p.x / p.z) * this.focal;
    const sy = -(p.y / p.z) * this.focal;
    return {
      x: this.cx + sx * this.cosRoll - sy * this.sinRoll,
      y: this.cy + sx * this.sinRoll + sy * this.cosRoll,
      depth: p.z,
      scale: this.focal / p.z,
    };
  }

  project(x, y, z) {
    const p = this.toCamera(x, y, z);
    if (p.z < 6) return null;
    return this.toScreen(p);
  }
}

// Clip a camera-space polygon against the near plane so terrain passing
// under the nose does not tear.
function clipNear(points, near = 14) {
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const aIn = a.z >= near;
    const bIn = b.z >= near;
    if (aIn) out.push(a);
    if (aIn !== bIn) {
      const t = (near - a.z) / (b.z - a.z);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: near });
    }
  }
  return out;
}

function fillWorldPolygon(ctx, proj, worldPoints, fillStyle, sealSeams = false) {
  const camPoints = worldPoints.map((p) => proj.toCamera(p.x, p.y, p.z));
  const clipped = clipNear(camPoints);
  if (clipped.length < 3) return false;
  ctx.beginPath();
  clipped.forEach((p, i) => {
    const s = proj.toScreen(p);
    if (i === 0) ctx.moveTo(s.x, s.y);
    else ctx.lineTo(s.x, s.y);
  });
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();
  if (sealSeams) {
    // Stroking in the fill colour closes the hairline gaps antialiasing
    // leaves between neighbouring terrain quads.
    ctx.strokeStyle = fillStyle;
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  return true;
}

function mixColour(hexA, hexB, t) {
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const r = Math.round(lerp((a >> 16) & 255, (b >> 16) & 255, t));
  const g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, t));
  const bl = Math.round(lerp(a & 255, b & 255, t));
  return `rgb(${r},${g},${bl})`;
}

function shadeColour(hex, factor) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(Math.round(((n >> 16) & 255) * factor), 0, 255);
  const g = clamp(Math.round(((n >> 8) & 255) * factor), 0, 255);
  const b = clamp(Math.round((n & 255) * factor), 0, 255);
  return `rgb(${r},${g},${b})`;
}

const FOG_COLOUR = '#d9b48f';
const FIELD_PALETTE = ['#79b657', '#5d9c4e', '#d9b45b', '#8fbf5a', '#6aa84f', '#c9a44e'];

function quadColour(kind, cellX, cellZ, avgHeight, slopeShade, distance, seed) {
  let base;
  switch (kind) {
    case 'sea': {
      const glitter = hash2(cellX, cellZ, seed + 31);
      base = glitter > 0.94 ? '#3d93b5' : avgHeight > -8 ? COLOURS.seaShallow : COLOURS.seaDeep;
      break;
    }
    case 'sand': base = COLOURS.sand; break;
    case 'apron': base = '#8a9a5b'; break;
    case 'snow': base = COLOURS.snow; break;
    case 'rock': base = COLOURS.rock; break;
    case 'forest': base = hash2(cellX, cellZ, seed + 7) > 0.5 ? COLOURS.forest : '#356f42'; break;
    default: base = FIELD_PALETTE[Math.floor(hash2(cellX, cellZ, seed + 13) * FIELD_PALETTE.length)];
  }
  const shaded = shadeColour(base, slopeShade);
  const fogT = clamp((distance - WORLD.fogNear) / (WORLD.fogFar - WORLD.fogNear), 0, 1);
  if (fogT <= 0) return shaded;
  // shaded is rgb(); blend towards fog by re-parsing the channels.
  const m = shaded.match(/\d+/g).map(Number);
  const f = [217, 180, 143];
  const r = Math.round(lerp(m[0], f[0], fogT * fogT));
  const g = Math.round(lerp(m[1], f[1], fogT * fogT));
  const b = Math.round(lerp(m[2], f[2], fogT * fogT));
  return `rgb(${r},${g},${b})`;
}

function drawSky(ctx, proj, width, height, time) {
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, COLOURS.skyTop);
  gradient.addColorStop(0.42, COLOURS.skyMid);
  gradient.addColorStop(0.68, '#e8a56b');
  gradient.addColorStop(0.8, COLOURS.skyHorizon);
  gradient.addColorStop(1, '#8a6a52');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  // The sun, low over the water, with a wide warm glow.
  const sunDir = {
    x: Math.sin(SUN_YAW) * Math.cos(SUN_ELEVATION),
    y: Math.sin(SUN_ELEVATION),
    z: -Math.cos(SUN_YAW) * Math.cos(SUN_ELEVATION),
  };
  const sunAt = proj.project(
    proj.cam.x + sunDir.x * 6000,
    proj.cam.y + sunDir.y * 6000,
    proj.cam.z + sunDir.z * 6000,
  );
  if (sunAt) {
    const glow = ctx.createRadialGradient(sunAt.x, sunAt.y, 10, sunAt.x, sunAt.y, 420);
    glow.addColorStop(0, 'rgba(255, 224, 150, 0.95)');
    glow.addColorStop(0.25, COLOURS.sunGlow);
    glow.addColorStop(1, 'rgba(255, 170, 80, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunAt.x - 420, sunAt.y - 420, 840, 840);
    ctx.beginPath();
    ctx.arc(sunAt.x, sunAt.y, 34, 0, Math.PI * 2);
    ctx.fillStyle = COLOURS.sunCore;
    ctx.fill();
  }

  // High cirrus bands drifting almost imperceptibly.
  ctx.save();
  ctx.globalAlpha = 0.09;
  ctx.fillStyle = '#ffe3c2';
  for (let i = 0; i < 5; i++) {
    const y = height * (0.1 + i * 0.09) + Math.sin(time * 0.01 + i) * 4;
    const offset = ((time * 2.2 + i * 340) % (width + 900)) - 450;
    ctx.beginPath();
    ctx.ellipse(offset, y, 430, 5 + i * 1.6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawTerrain(ctx, proj, seed) {
  const step = WORLD.meshStep;
  const radius = WORLD.meshRadius;
  const originX = Math.floor((proj.cam.x - radius) / step) * step;
  const originZ = Math.floor((proj.cam.z - radius) / step) * step;
  const count = Math.floor((radius * 2) / step) + 1;

  // Vertex heights, clamped to sea level so the water is a flat sheet.
  const heights = new Float32Array(count * count);
  for (let iz = 0; iz < count; iz++) {
    for (let ix = 0; ix < count; ix++) {
      const h = groundHeight(originX + ix * step, originZ + iz * step);
      heights[iz * count + ix] = Math.max(h, 0);
    }
  }

  const quads = [];
  for (let iz = 0; iz < count - 1; iz++) {
    for (let ix = 0; ix < count - 1; ix++) {
      const x0 = originX + ix * step;
      const z0 = originZ + iz * step;
      const cx = x0 + step / 2;
      const cz = z0 + step / 2;
      const centreCam = proj.toCamera(cx, 0, cz);
      const distance = Math.hypot(cx - proj.cam.x, cz - proj.cam.z);
      if (distance > radius + step) continue;
      if (centreCam.z < -step * 1.6) continue; // well behind the camera
      const h00 = heights[iz * count + ix];
      const h10 = heights[iz * count + ix + 1];
      const h01 = heights[(iz + 1) * count + ix];
      const h11 = heights[(iz + 1) * count + ix + 1];
      const avg = (h00 + h10 + h01 + h11) / 4;
      // Sunset light rakes in from the west: west-facing slopes glow,
      // east-facing slopes fall into shade.
      const slopeShade = clamp(1 + ((h00 + h01 - h10 - h11) / step) * 0.55, 0.62, 1.28);
      const kind = surfaceKind(cx, cz, avg);
      quads.push({
        depth: centreCam.z,
        colour: quadColour(kind, Math.floor(cx / step), Math.floor(cz / step), avg, slopeShade, distance, seed),
        corners: [
          { x: x0, y: h00, z: z0 },
          { x: x0 + step, y: h10, z: z0 },
          { x: x0 + step, y: h11, z: z0 + step },
          { x: x0, y: h01, z: z0 + step },
        ],
      });
    }
  }
  quads.sort((a, b) => b.depth - a.depth);
  for (const quad of quads) fillWorldPolygon(ctx, proj, quad.corners, quad.colour, true);
}

function drawRunway(ctx, proj, time) {
  const { centerX, centerZ, length, width, elevation } = RUNWAY;
  const halfL = length / 2;
  const halfW = width / 2;
  const y = elevation + 0.6;
  const corner = (dx, dz) => ({ x: centerX + dx, y, z: centerZ + dz });

  // Paved strip with a pale shoulder.
  fillWorldPolygon(ctx, proj, [corner(-halfW - 7, -halfL - 7), corner(halfW + 7, -halfL - 7),
    corner(halfW + 7, halfL + 7), corner(-halfW - 7, halfL + 7)], '#5b6068');
  fillWorldPolygon(ctx, proj, [corner(-halfW, -halfL), corner(halfW, -halfL),
    corner(halfW, halfL), corner(-halfW, halfL)], '#3c4149');

  // Threshold piano keys at both ends.
  for (const end of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const x = -halfW + 6 + i * ((width - 12) / 6);
      const zNear = end * (halfL - 4);
      const zFar = end * (halfL - 46);
      fillWorldPolygon(ctx, proj, [
        { x: centerX + x, y: y + 0.15, z: centerZ + zNear },
        { x: centerX + x + 6, y: y + 0.15, z: centerZ + zNear },
        { x: centerX + x + 6, y: y + 0.15, z: centerZ + zFar },
        { x: centerX + x, y: y + 0.15, z: centerZ + zFar },
      ], '#e9edf2');
    }
  }
  // Centreline dashes.
  for (let z = -halfL + 70; z < halfL - 70; z += 64) {
    fillWorldPolygon(ctx, proj, [
      { x: centerX - 1.6, y: y + 0.15, z: centerZ + z },
      { x: centerX + 1.6, y: y + 0.15, z: centerZ + z },
      { x: centerX + 1.6, y: y + 0.15, z: centerZ + z + 34 },
      { x: centerX - 1.6, y: y + 0.15, z: centerZ + z + 34 },
    ], '#f2e7c9');
  }
  // Edge lights, warm and lit, plus green threshold lights.
  for (let z = -halfL; z <= halfL; z += 95) {
    for (const side of [-1, 1]) {
      const p = proj.project(centerX + side * (halfW + 4), y + 1.6, centerZ + z);
      if (!p) continue;
      const r = clamp(p.scale * 1.5, 1.2, 5);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#ffd98a';
      ctx.shadowColor = '#ffb02e';
      ctx.shadowBlur = 9;
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }
  // Approach light row leading in from the south, flashing in sequence.
  for (let i = 0; i < 7; i++) {
    const p = proj.project(centerX, y + 2, centerZ + halfL + 40 + i * 55);
    if (!p) continue;
    const lit = Math.floor(time * 2.4 - i) % 7 === 0;
    ctx.beginPath();
    ctx.arc(p.x, p.y, clamp(p.scale * (lit ? 2.6 : 1.5), 1.4, 7), 0, Math.PI * 2);
    ctx.fillStyle = lit ? '#ffffff' : '#bfe3ff';
    ctx.shadowColor = '#9fd8ff';
    ctx.shadowBlur = lit ? 16 : 6;
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  // Windsock beside the strip, streaming in the evening breeze.
  const sockBase = proj.project(centerX + halfW + 46, elevation, centerZ + 120);
  const sockTop = proj.project(centerX + halfW + 46, elevation + 17, centerZ + 120);
  if (sockBase && sockTop) {
    ctx.strokeStyle = '#d7dde6';
    ctx.lineWidth = Math.max(1, sockTop.scale * 0.5);
    ctx.beginPath();
    ctx.moveTo(sockBase.x, sockBase.y);
    ctx.lineTo(sockTop.x, sockTop.y);
    ctx.stroke();
    const flap = Math.sin(time * 3.1) * 0.16;
    const sockLen = sockTop.scale * 13;
    ctx.beginPath();
    ctx.moveTo(sockTop.x, sockTop.y);
    ctx.lineTo(sockTop.x + sockLen, sockTop.y + sockLen * (0.14 + flap));
    ctx.lineTo(sockTop.x + sockLen * 0.92, sockTop.y + sockLen * (0.34 + flap));
    ctx.lineTo(sockTop.x, sockTop.y + sockLen * 0.2);
    ctx.closePath();
    ctx.fillStyle = '#ff7a3c';
    ctx.fill();
  }
}

function ringPoints(ring, segments = 44) {
  const facing = degToRad(ring.headingDeg);
  const right = { x: Math.cos(facing), z: Math.sin(facing) };
  const points = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    points.push({
      x: ring.x + right.x * Math.cos(a) * ring.radius,
      y: ring.y + Math.sin(a) * ring.radius,
      z: ring.z + right.z * Math.cos(a) * ring.radius,
    });
  }
  return points;
}

function drawRings(ctx, proj, flight, time) {
  const ordered = RINGS.map((ring, index) => {
    const cam = proj.toCamera(ring.x, ring.y, ring.z);
    return { ring, index, depth: cam.z };
  }).filter((entry) => entry.depth > 24 && !(entry.index < flight.ringIndex && entry.depth > 850))
    .sort((a, b) => b.depth - a.depth);

  for (const { ring, index, depth } of ordered) {
    const isNext = index === flight.ringIndex;
    const done = index < flight.ringIndex;
    const colour = done ? COLOURS.ringDone : isNext ? COLOURS.ringNext : COLOURS.ringLater;
    const pulse = isNext ? 0.82 + Math.sin(time * 4.2) * 0.18 : 1;

    // Beacon pillar for the live ring so it can be found across the island.
    if (isNext) {
      const groundY = Math.max(groundHeight(ring.x, ring.z), 0);
      fillWorldPolygon(ctx, proj, [
        { x: ring.x - 2.4, y: groundY, z: ring.z },
        { x: ring.x + 2.4, y: groundY, z: ring.z },
        { x: ring.x + 2.4, y: ring.y + ring.radius + 130, z: ring.z },
        { x: ring.x - 2.4, y: ring.y + ring.radius + 130, z: ring.z },
      ], 'rgba(255, 176, 46, 0.10)');
    }

    const points = ringPoints(ring)
      .map((p) => proj.project(p.x, p.y, p.z))
      .filter(Boolean);
    if (points.length < 8) continue;

    if (isNext) {
      ctx.beginPath();
      points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 176, 46, 0.10)';
      ctx.fill();
    }
    const widthPx = clamp((ring.radius / depth) * proj.focal * 0.085, 1.6, 22) * pulse;
    ctx.beginPath();
    points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.strokeStyle = colour;
    ctx.lineWidth = widthPx;
    ctx.globalAlpha = done ? 0.22 : 0.96;
    if (isNext) {
      ctx.shadowColor = colour;
      ctx.shadowBlur = 22;
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    // A bright core line inside the hoop.
    ctx.beginPath();
    points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = Math.max(1, widthPx * 0.32);
    ctx.stroke();

    // Number pennant above the hoop.
    const top = proj.project(ring.x, ring.y + ring.radius + 16, ring.z);
    if (top && depth < 2600) {
      const fontPx = clamp(top.scale * 26, 11, 34);
      ctx.font = `700 ${fontPx}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = colour;
      ctx.fillText(String(index + 1), top.x, top.y);
    }
    // Bobbing chevrons over the live ring.
    if (isNext && depth < 2400) {
      const bob = Math.sin(time * 3.4) * 7;
      const anchor = proj.project(ring.x, ring.y + ring.radius + 52, ring.z);
      if (anchor) {
        ctx.fillStyle = COLOURS.ringNext;
        for (let i = 0; i < 2; i++) {
          const cy = anchor.y + bob + i * 15;
          ctx.beginPath();
          ctx.moveTo(anchor.x - 17, cy);
          ctx.lineTo(anchor.x + 17, cy);
          ctx.lineTo(anchor.x, cy + 13);
          ctx.closePath();
          ctx.globalAlpha = 0.95 - i * 0.35;
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    }
  }
}

function drawScatter(ctx, proj, seed) {
  const cell = 160;
  const range = 7; // cells each way: a little over a kilometre of detail
  const baseX = Math.floor(proj.cam.x / cell);
  const baseZ = Math.floor(proj.cam.z / cell);
  const items = [];
  for (let cz = baseZ - range; cz <= baseZ + range; cz++) {
    for (let cx = baseX - range; cx <= baseX + range; cx++) {
      const key = `${cx},${cz},${seed}`;
      if (!scatterCache.has(key)) scatterCache.set(key, scatterInCell(cx, cz, seed));
      for (const item of scatterCache.get(key)) {
        const cam = proj.toCamera(item.x, item.y, item.z);
        if (cam.z > 30) items.push({ item, depth: cam.z });
      }
    }
  }
  if (scatterCache.size > 4000) scatterCache.clear();
  items.sort((a, b) => b.depth - a.depth);

  for (const { item, depth } of items) {
    const base = proj.project(item.x, item.y, item.z);
    if (!base) continue;
    const px = item.size * base.scale;
    if (px < 2.5) continue;
    if (item.kind === 'pine') {
      const fade = clamp(1 - depth / 1500, 0.25, 1);
      ctx.globalAlpha = fade;
      ctx.strokeStyle = '#4a3421';
      ctx.lineWidth = Math.max(1, px * 0.07);
      ctx.beginPath();
      ctx.moveTo(base.x, base.y);
      ctx.lineTo(base.x, base.y - px * 0.32);
      ctx.stroke();
      for (let tier = 0; tier < 3; tier++) {
        const tierY = base.y - px * (0.22 + tier * 0.26);
        const tierW = px * (0.62 - tier * 0.16);
        ctx.beginPath();
        ctx.moveTo(base.x - tierW / 2, tierY);
        ctx.lineTo(base.x + tierW / 2, tierY);
        ctx.lineTo(base.x, tierY - px * 0.42);
        ctx.closePath();
        ctx.fillStyle = tier === 2 ? '#2e6b3e' : '#265434';
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else if (item.kind === 'house') {
      const w = px * 1.15;
      const h = px * 0.62;
      ctx.fillStyle = '#e8dcc4';
      ctx.fillRect(base.x - w / 2, base.y - h, w, h);
      ctx.beginPath();
      ctx.moveTo(base.x - w * 0.62, base.y - h);
      ctx.lineTo(base.x + w * 0.62, base.y - h);
      ctx.lineTo(base.x, base.y - h - px * 0.5);
      ctx.closePath();
      ctx.fillStyle = item.roof;
      ctx.fill();
      ctx.fillStyle = '#ffd98a';
      const win = Math.max(1.4, px * 0.11);
      ctx.fillRect(base.x - w * 0.28, base.y - h * 0.62, win, win);
      ctx.fillRect(base.x + w * 0.14, base.y - h * 0.62, win, win);
    }
  }
}

function drawLandmarks(ctx, proj, time) {
  for (const mark of LANDMARKS) {
    const baseY = landmarkHeight(mark);
    const base = proj.project(mark.x, baseY, mark.z);
    if (!base || base.depth > 4200) continue;
    const s = base.scale;
    if (mark.kind === 'lighthouse') {
      const heightPx = 62 * s;
      const wBottom = 13 * s;
      const wTop = 8 * s;
      for (let band = 0; band < 4; band++) {
        const y0 = base.y - (heightPx * band) / 4;
        const y1 = base.y - (heightPx * (band + 1)) / 4;
        const w0 = lerp(wBottom, wTop, band / 4);
        const w1 = lerp(wBottom, wTop, (band + 1) / 4);
        ctx.beginPath();
        ctx.moveTo(base.x - w0 / 2, y0);
        ctx.lineTo(base.x + w0 / 2, y0);
        ctx.lineTo(base.x + w1 / 2, y1);
        ctx.lineTo(base.x - w1 / 2, y1);
        ctx.closePath();
        ctx.fillStyle = band % 2 ? '#c33d2e' : '#f2ede2';
        ctx.fill();
      }
      const lampY = base.y - heightPx - 5 * s;
      ctx.fillStyle = '#22303f';
      ctx.fillRect(base.x - wTop * 0.62, lampY - 7 * s, wTop * 1.24, 9 * s);
      ctx.beginPath();
      ctx.arc(base.x, lampY - 2.5 * s, Math.max(2, 4.4 * s), 0, Math.PI * 2);
      ctx.fillStyle = '#ffe9a8';
      ctx.shadowColor = '#ffd98a';
      ctx.shadowBlur = 18;
      ctx.fill();
      ctx.shadowBlur = 0;
      // Rotating beam sweeping the water.
      const beamAngle = time * 0.55;
      ctx.save();
      ctx.globalAlpha = 0.13;
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath();
      ctx.moveTo(base.x, lampY - 2.5 * s);
      ctx.lineTo(base.x + Math.cos(beamAngle) * 340 * s, lampY + Math.sin(beamAngle) * 60 * s + 26 * s);
      ctx.lineTo(base.x + Math.cos(beamAngle) * 340 * s, lampY + Math.sin(beamAngle) * 60 * s + 74 * s);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else if (mark.kind === 'tower') {
      const heightPx = 44 * s;
      ctx.fillStyle = '#d9d2c2';
      ctx.fillRect(base.x - 5 * s, base.y - heightPx, 10 * s, heightPx);
      ctx.fillStyle = '#2c4a63';
      ctx.fillRect(base.x - 11 * s, base.y - heightPx - 12 * s, 22 * s, 12 * s);
      ctx.fillStyle = '#bfe3ff';
      ctx.fillRect(base.x - 9 * s, base.y - heightPx - 10 * s, 18 * s, 6 * s);
      ctx.beginPath();
      ctx.moveTo(base.x - 12 * s, base.y - heightPx - 12 * s);
      ctx.lineTo(base.x + 12 * s, base.y - heightPx - 12 * s);
      ctx.lineTo(base.x, base.y - heightPx - 20 * s);
      ctx.closePath();
      ctx.fillStyle = '#8a3b2a';
      ctx.fill();
    } else if (mark.kind === 'windmill') {
      const heightPx = 40 * s;
      ctx.beginPath();
      ctx.moveTo(base.x - 9 * s, base.y);
      ctx.lineTo(base.x + 9 * s, base.y);
      ctx.lineTo(base.x + 5 * s, base.y - heightPx);
      ctx.lineTo(base.x - 5 * s, base.y - heightPx);
      ctx.closePath();
      ctx.fillStyle = '#e6dcc6';
      ctx.fill();
      const hubY = base.y - heightPx - 4 * s;
      ctx.strokeStyle = '#5a4632';
      ctx.lineWidth = Math.max(1, 2.2 * s);
      for (let blade = 0; blade < 4; blade++) {
        const a = time * 0.7 + (blade * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(base.x, hubY);
        ctx.lineTo(base.x + Math.cos(a) * 26 * s, hubY + Math.sin(a) * 26 * s);
        ctx.stroke();
      }
    }
  }
}

function drawClouds(ctx, proj, seed, time) {
  const cell = 760;
  const baseX = Math.floor(proj.cam.x / cell);
  const baseZ = Math.floor(proj.cam.z / cell);
  const clouds = [];
  for (let cz = baseZ - 4; cz <= baseZ + 4; cz++) {
    for (let cx = baseX - 4; cx <= baseX + 4; cx++) {
      const roll = hash2(cx, cz, seed + 41);
      if (roll < 0.38) continue;
      const x = cx * cell + hash2(cx, cz, seed + 43) * cell;
      const z = cz * cell + hash2(cz, cx, seed + 47) * cell;
      const y = 360 + hash2(cx + 9, cz, seed + 53) * 190;
      const cam = proj.toCamera(x, y, z);
      if (cam.z > 120) clouds.push({ x, y, z, depth: cam.z, roll });
    }
  }
  clouds.sort((a, b) => b.depth - a.depth);
  for (const cloud of clouds) {
    const p = proj.project(cloud.x, cloud.y, cloud.z);
    if (!p) continue;
    const w = (190 + cloud.roll * 190) * p.scale;
    if (w < 14) continue;
    ctx.save();
    ctx.globalAlpha = clamp(0.75 - cloud.depth / 5200, 0.18, 0.72);
    for (let puff = 0; puff < 5; puff++) {
      const px = p.x + (puff - 2) * w * 0.3;
      const py = p.y + Math.sin(puff * 1.7 + cloud.roll * 9) * w * 0.045;
      const pw = w * (0.34 - Math.abs(puff - 2) * 0.055);
      const grad = ctx.createRadialGradient(px, py - pw * 0.18, pw * 0.1, px, py, pw);
      grad.addColorStop(0, 'rgba(255, 244, 230, 0.95)');
      grad.addColorStop(0.7, 'rgba(250, 205, 170, 0.55)');
      grad.addColorStop(1, 'rgba(240, 180, 150, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(px, py, pw, pw * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawParticles(ctx, proj, particles) {
  for (const particle of particles) {
    const p = proj.project(particle.x, particle.y, particle.z);
    if (!p) continue;
    const lifeT = particle.life / particle.maxLife;
    const r = clamp(particle.size * p.scale * (1.6 - lifeT), 1, 30);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = particle.colour;
    ctx.globalAlpha = lifeT * particle.alpha;
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// Draw the whole scene behind the aeroplane and HUD. Returns the screen
// position of the current target (or null when it is behind) for the HUD.
export function drawWorld(ctx, view) {
  const { flight, cam, seed, time, particles, width, height } = view;
  const proj = new Projector(cam, width, height);
  drawSky(ctx, proj, width, height, time);
  drawTerrain(ctx, proj, seed);
  drawRunway(ctx, proj, time);
  drawScatter(ctx, proj, seed);
  drawLandmarks(ctx, proj, time);
  drawRings(ctx, proj, flight, time);
  drawClouds(ctx, proj, seed, time);
  drawParticles(ctx, proj, particles);

  const target = nextTarget(flight);
  const screen = proj.project(target.x, target.y, target.z);
  const camPoint = proj.toCamera(target.x, target.y, target.z);
  return { targetScreen: screen, targetBehind: camPoint.z <= 6, projector: proj };
}
