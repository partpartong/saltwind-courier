// Instruments and overlays. The bottom panel carries four lit round gauges —
// airspeed, artificial horizon, altimeter, compass — flanked by a throttle
// quadrant and a fuel gauge. Digital ALT / SPD / HDG readouts sit above the
// panel, a heading tape runs across the top, and a target arrow keeps the
// next ring (or the strip) findable. Title, help, pause and results cards
// live here too, so every screen shares one visual language.

import {
  COLOURS, GAME_TAGLINE, GAME_TITLE, PLANE, RINGS, clamp, feet,
  headingDegrees, knots, radToDeg,
} from './config.js';
import { gradeFor, targetBearing, verticalSpeed } from './flight-model.js';

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

function panelBox(ctx, x, y, w, h, radius = 14) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = COLOURS.panel;
  ctx.fill();
  ctx.strokeStyle = COLOURS.panelEdge;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function gaugeShell(ctx, cx, cy, r, label) {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = COLOURS.gaugeFace;
  ctx.fill();
  ctx.strokeStyle = 'rgba(160, 210, 255, 0.55)';
  ctx.lineWidth = 2;
  ctx.shadowColor = 'rgba(90, 180, 255, 0.45)';
  ctx.shadowBlur = 10;
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.font = `600 ${Math.max(9, r * 0.21)}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(190, 225, 255, 0.85)';
  ctx.fillText(label, cx, cy + r * 0.62);
}

function gaugeTicks(ctx, cx, cy, r, count, startAngle, sweep, majorEvery, colour = '#cfe8ff') {
  for (let i = 0; i <= count; i++) {
    const a = startAngle + (i / count) * sweep;
    const major = i % majorEvery === 0;
    const inner = r * (major ? 0.78 : 0.86);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * r * 0.94, cy + Math.sin(a) * r * 0.94);
    ctx.strokeStyle = colour;
    ctx.lineWidth = major ? 2.2 : 1.1;
    ctx.stroke();
  }
}

function gaugeNeedle(ctx, cx, cy, r, angle, colour = '#ffb02e') {
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(angle) * r * 0.16, cy - Math.sin(angle) * r * 0.16);
  ctx.lineTo(cx + Math.cos(angle) * r * 0.8, cy + Math.sin(angle) * r * 0.8);
  ctx.strokeStyle = colour;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.shadowColor = colour;
  ctx.shadowBlur = 7;
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.1, 0, Math.PI * 2);
  ctx.fillStyle = '#e8f4ff';
  ctx.fill();
}

function drawAirspeedGauge(ctx, cx, cy, r, flight) {
  gaugeShell(ctx, cx, cy, r, 'KNOTS');
  const start = Math.PI * 0.75;
  const sweep = Math.PI * 1.5;
  // Stall arc in red, cruise arc in green.
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.9, start, start + sweep * (knots(PLANE.stallSpeed) / 240));
  ctx.strokeStyle = COLOURS.warning;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.9, start + sweep * 0.3, start + sweep * 0.78);
  ctx.strokeStyle = 'rgba(126, 231, 135, 0.8)';
  ctx.stroke();
  gaugeTicks(ctx, cx, cy, r, 24, start, sweep, 4);
  ctx.font = `700 ${r * 0.3}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(String(knots(flight.speed)), cx, cy + r * 0.4);
  const frac = clamp(knots(flight.speed) / 240, 0, 1);
  gaugeNeedle(ctx, cx, cy, r, start + frac * sweep);
}

function drawHorizonGauge(ctx, cx, cy, r, flight) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-flight.roll);
  const pitchPx = clamp(radToDeg(flight.pitch), -30, 30) * r * 0.028;
  ctx.fillStyle = '#3d7ab8';
  ctx.fillRect(-r * 1.5, -r * 1.5 + pitchPx, r * 3, r * 1.5);
  ctx.fillStyle = '#8a6238';
  ctx.fillRect(-r * 1.5, pitchPx, r * 3, r * 1.5);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-r * 1.5, pitchPx);
  ctx.lineTo(r * 1.5, pitchPx);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 1.2;
  for (const step of [-20, -10, 10, 20]) {
    const y = pitchPx - step * r * 0.028;
    ctx.beginPath();
    ctx.moveTo(-r * 0.3, y);
    ctx.lineTo(r * 0.3, y);
    ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(160, 210, 255, 0.55)';
  ctx.lineWidth = 2;
  ctx.shadowColor = 'rgba(90, 180, 255, 0.45)';
  ctx.shadowBlur = 10;
  ctx.stroke();
  ctx.shadowBlur = 0;
  // Fixed aeroplane symbol.
  ctx.strokeStyle = '#ffb02e';
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.52, cy);
  ctx.lineTo(cx - r * 0.18, cy);
  ctx.lineTo(cx, cy + r * 0.1);
  ctx.lineTo(cx + r * 0.18, cy);
  ctx.lineTo(cx + r * 0.52, cy);
  ctx.stroke();
  ctx.font = `600 ${Math.max(9, r * 0.21)}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(230, 245, 255, 0.9)';
  ctx.fillText('HORIZON', cx, cy + r * 0.66);
}

function drawAltimeterGauge(ctx, cx, cy, r, flight) {
  gaugeShell(ctx, cx, cy, r, 'FEET');
  const start = -Math.PI / 2;
  gaugeTicks(ctx, cx, cy, r, 10, start, Math.PI * 2, 1);
  ctx.font = `700 ${r * 0.27}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(String(feet(flight.y)), cx, cy + r * 0.4);
  // Hundreds needle sweeps once per thousand feet; the short hand counts
  // thousands, like the real instrument.
  const altFt = feet(flight.y);
  gaugeNeedle(ctx, cx, cy, r, start + ((altFt % 1000) / 1000) * Math.PI * 2);
  const thousands = start + ((altFt / 1000) % 10) / 10 * Math.PI * 2;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(thousands) * r * 0.48, cy + Math.sin(thousands) * r * 0.48);
  ctx.strokeStyle = '#8fd8ff';
  ctx.lineWidth = 4.4;
  ctx.lineCap = 'round';
  ctx.stroke();
}

function drawCompassGauge(ctx, cx, cy, r, flight) {
  gaugeShell(ctx, cx, cy, r, '');
  const heading = headingDegrees(flight.yaw);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-flight.yaw);
  const points = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  points.forEach((label, i) => {
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    ctx.font = `700 ${label.length > 1 ? r * 0.24 : r * 0.34}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = label === 'N' ? '#ffb02e' : '#cfe8ff';
    ctx.fillText(label, Math.cos(a) * r * 0.68, Math.sin(a) * r * 0.68);
  });
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.86);
    ctx.lineTo(Math.cos(a) * r * 0.94, Math.sin(a) * r * 0.94);
    ctx.strokeStyle = 'rgba(207, 232, 255, 0.7)';
    ctx.lineWidth = i % 9 === 0 ? 2.2 : 1;
    ctx.stroke();
  }
  ctx.restore();
  ctx.textBaseline = 'alphabetic';
  // Lubber line and digital heading.
  ctx.beginPath();
  ctx.moveTo(cx - 7, cy - r * 0.98);
  ctx.lineTo(cx + 7, cy - r * 0.98);
  ctx.lineTo(cx, cy - r * 0.8);
  ctx.closePath();
  ctx.fillStyle = '#ffb02e';
  ctx.fill();
  ctx.font = `700 ${r * 0.3}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${String(heading).padStart(3, '0')}°`, cx, cy + r * 0.14);
}

function drawThrottleAndFuel(ctx, x, y, flight, time) {
  // Throttle quadrant: a vertical slot with a knob.
  ctx.font = `600 11px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(190, 225, 255, 0.85)';
  ctx.fillText('THR', x + 16, y - 8);
  ctx.beginPath();
  ctx.roundRect(x + 9, y, 14, 92, 7);
  ctx.fillStyle = '#0a1828';
  ctx.fill();
  ctx.strokeStyle = 'rgba(160, 210, 255, 0.4)';
  ctx.stroke();
  const knobY = y + 92 - flight.throttle * 84 - 4;
  ctx.beginPath();
  ctx.roundRect(x + 2, knobY, 28, 15, 5);
  ctx.fillStyle = '#ffb02e';
  ctx.shadowColor = '#ffb02e';
  ctx.shadowBlur = 8;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.font = `700 13px ${FONT}`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${Math.round(flight.throttle * 100)}%`, x + 16, y + 112);

  // Fuel bar, amber then red as the tank empties.
  const fuelFrac = clamp(flight.fuel / PLANE.fuelSeconds, 0, 1);
  ctx.font = `600 11px ${FONT}`;
  ctx.fillStyle = 'rgba(190, 225, 255, 0.85)';
  ctx.fillText('FUEL', x + 72, y - 8);
  ctx.beginPath();
  ctx.roundRect(x + 46, y, 52, 92, 7);
  ctx.fillStyle = '#0a1828';
  ctx.fill();
  ctx.strokeStyle = 'rgba(160, 210, 255, 0.4)';
  ctx.stroke();
  const fuelColour = fuelFrac > 0.35 ? '#37d6c4' : fuelFrac > 0.15 ? '#ffb02e' : '#ff5d47';
  const blink = fuelFrac <= 0.15 && Math.floor(time * 2.4) % 2 === 0;
  ctx.fillStyle = blink ? 'rgba(255, 93, 71, 0.35)' : fuelColour;
  const fuelH = fuelFrac * 84;
  ctx.beginPath();
  ctx.roundRect(x + 50, y + 88 - fuelH, 44, fuelH, 4);
  ctx.fill();
  ctx.font = `700 13px ${FONT}`;
  ctx.fillStyle = '#ffffff';
  const mins = Math.floor(flight.fuel / 60);
  const secs = Math.floor(flight.fuel % 60);
  ctx.fillText(`${mins}:${String(secs).padStart(2, '0')}`, x + 72, y + 112);
}

// The instrument panel strip across the bottom of the screen.
export function drawInstrumentPanel(ctx, view) {
  const { width, height, flight, time } = view;
  const panelH = 148;
  const panelY = height - panelH;
  ctx.beginPath();
  ctx.rect(0, panelY, width, panelH);
  const grad = ctx.createLinearGradient(0, panelY, 0, height);
  grad.addColorStop(0, 'rgba(16, 34, 56, 0.94)');
  grad.addColorStop(1, 'rgba(8, 18, 32, 0.97)');
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(140, 200, 255, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, panelY);
  ctx.lineTo(width, panelY);
  ctx.stroke();

  const cy = panelY + panelH / 2 - 4;
  const r = 56;
  const cx = width / 2;
  drawAirspeedGauge(ctx, cx - r * 3.35, cy, r, flight);
  drawHorizonGauge(ctx, cx - r * 1.12, cy, r, flight);
  drawAltimeterGauge(ctx, cx + r * 1.12, cy, r, flight);
  drawCompassGauge(ctx, cx + r * 3.35, cy, r, flight);
  drawThrottleAndFuel(ctx, cx - r * 5.6, panelY + 30, flight, time);

  // Mail manifest on the right of the panel: rings threaded, score.
  const manifestX = cx + r * 4.7;
  ctx.textAlign = 'left';
  ctx.font = `600 11px ${FONT}`;
  ctx.fillStyle = 'rgba(190, 225, 255, 0.85)';
  ctx.fillText('MAIL MANIFEST', manifestX, panelY + 34);
  for (let i = 0; i < RINGS.length; i++) {
    const dotX = manifestX + 9 + i * 21;
    ctx.beginPath();
    ctx.arc(dotX, panelY + 56, 7.5, 0, Math.PI * 2);
    if (i < flight.ringsHit) {
      ctx.fillStyle = COLOURS.ringDone;
      ctx.fill();
      ctx.strokeStyle = '#0d2b18';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(dotX - 3.4, panelY + 56);
      ctx.lineTo(dotX - 0.8, panelY + 59);
      ctx.lineTo(dotX + 3.8, panelY + 52.6);
      ctx.stroke();
    } else {
      ctx.strokeStyle = i === flight.ringIndex ? COLOURS.ringNext : 'rgba(160, 210, 255, 0.5)';
      ctx.lineWidth = i === flight.ringIndex ? 3 : 1.6;
      ctx.stroke();
    }
  }
  ctx.font = `800 30px ${FONT}`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(flight.score.toLocaleString('en-US'), manifestX, panelY + 104);
  ctx.font = `600 11px ${FONT}`;
  ctx.fillStyle = 'rgba(190, 225, 255, 0.85)';
  ctx.fillText('SCORE', manifestX + 118, panelY + 104);
  const elapsed = `${Math.floor(flight.elapsed / 60)}:${String(Math.floor(flight.elapsed % 60)).padStart(2, '0')}`;
  ctx.font = `700 16px ${FONT}`;
  ctx.fillStyle = '#cfe8ff';
  ctx.fillText(`⏱ ${elapsed}`, manifestX, panelY + 130);
  return panelY;
}

// Big digital readouts: SPD left, ALT right, HDG centre under the tape.
export function drawDigitalReadouts(ctx, view, panelY) {
  const { width, flight } = view;
  const boxes = [
    { x: 26, label: 'SPD', value: `${knots(flight.speed)} kt` },
    { x: width - 196, label: 'ALT', value: `${feet(flight.y).toLocaleString('en-US')} ft` },
  ];
  for (const box of boxes) {
    panelBox(ctx, box.x, panelY - 74, 170, 60);
    ctx.textAlign = 'left';
    ctx.font = `600 12px ${FONT}`;
    ctx.fillStyle = 'rgba(160, 215, 255, 0.9)';
    ctx.fillText(box.label, box.x + 16, panelY - 48);
    ctx.font = `800 31px ${FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(box.value, box.x + 16, panelY - 20);
  }
  // Vertical speed beside the altimeter box.
  const vs = Math.round(verticalSpeed(flight) * 196.85 / 10) * 10;
  ctx.textAlign = 'right';
  ctx.font = `700 15px ${FONT}`;
  ctx.fillStyle = vs < -700 ? COLOURS.warning : '#bfe3ff';
  ctx.fillText(`VS ${vs > 0 ? '+' : ''}${vs} fpm`, width - 26, panelY - 88);
}

function drawHeadingTape(ctx, view) {
  const { width, flight } = view;
  const tapeW = Math.min(560, width * 0.52);
  const x0 = width / 2 - tapeW / 2;
  panelBox(ctx, x0, 16, tapeW, 52, 12);
  const heading = headingDegrees(flight.yaw);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x0 + 4, 20, tapeW - 8, 44, 9);
  ctx.clip();
  const pxPerDeg = tapeW / 90;
  ctx.textAlign = 'center';
  const firstDeg = Math.ceil((heading - 60) / 5) * 5;
  for (let raw = firstDeg; raw <= heading + 60; raw += 5) {
    const deg = ((raw % 360) + 360) % 360;
    const x = width / 2 + (raw - heading) * pxPerDeg;
    const major = deg % 30 === 0;
    ctx.strokeStyle = major ? '#cfe8ff' : 'rgba(160, 210, 255, 0.45)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x, 58);
    ctx.lineTo(x, major ? 44 : 51);
    ctx.stroke();
    if (major) {
      const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[deg] || String(deg / 10).padStart(2, '0');
      ctx.font = `700 15px ${FONT}`;
      ctx.fillStyle = deg === 0 ? '#ffb02e' : '#e8f4ff';
      ctx.fillText(label, x, 40);
    }
  }
  ctx.restore();
  // Centre caret and digital heading.
  ctx.beginPath();
  ctx.moveTo(width / 2 - 8, 70);
  ctx.lineTo(width / 2 + 8, 70);
  ctx.lineTo(width / 2, 58);
  ctx.closePath();
  ctx.fillStyle = '#ffb02e';
  ctx.fill();
  ctx.font = `800 17px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`HDG ${String(heading).padStart(3, '0')}°`, width / 2, 92);
}

// Score / objective chip top-left, controls hint top-right.
export function drawObjectiveChip(ctx, view) {
  const { flight, width } = view;
  const { target, distance } = targetBearing(flight);
  panelBox(ctx, 22, 16, 300, 76, 12);
  ctx.textAlign = 'left';
  ctx.font = `700 17px ${FONT}`;
  ctx.fillStyle = '#ffffff';
  const objective = target.kind === 'ring'
    ? `Thread ring ${flight.ringIndex + 1} of ${RINGS.length}`
    : 'Land on the Saltwind Strip';
  ctx.fillText(objective, 40, 46);
  ctx.font = `600 14px ${FONT}`;
  ctx.fillStyle = '#a8d8ff';
  ctx.fillText(`${target.label} · ${(distance / 1000).toFixed(1)} km`, 40, 72);

  ctx.textAlign = 'right';
  ctx.font = `600 13px ${FONT}`;
  ctx.fillStyle = 'rgba(232, 244, 255, 0.82)';
  ctx.fillText('Arrows / WASD fly · Shift/Ctrl throttle', width - 24, 38);
  ctx.fillText('Mouse steers · Space brake · V view · H help', width - 24, 58);
  if (view.muted) {
    ctx.fillStyle = '#ffb02e';
    ctx.fillText('Muted (M)', width - 24, 78);
  }
}

// Arrow at the edge of the reticle pointing towards the next target, plus a
// diamond marker when the target is on screen.
export function drawTargetMarker(ctx, view, world) {
  const { width, height, flight } = view;
  const { target, distance, bearingRad } = targetBearing(flight);
  let relative = bearingRad - flight.yaw;
  while (relative > Math.PI) relative -= Math.PI * 2;
  while (relative < -Math.PI) relative += Math.PI * 2;

  if (world.targetScreen && !world.targetBehind &&
      world.targetScreen.x > 40 && world.targetScreen.x < width - 40 &&
      world.targetScreen.y > 90 && world.targetScreen.y < height - 190) {
    const p = world.targetScreen;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = target.kind === 'ring' ? COLOURS.ringNext : COLOURS.ringDone;
    ctx.lineWidth = 2.6;
    ctx.shadowColor = ctx.strokeStyle;
    ctx.shadowBlur = 10;
    ctx.strokeRect(-11, -11, 22, 22);
    ctx.restore();
    ctx.font = `700 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${(distance / 1000).toFixed(1)} km`, p.x, p.y - 22);
    return;
  }
  // Off-screen or behind: an arrow orbiting the centre reticle.
  const angle = relative - Math.PI / 2;
  const radius = 118;
  const ax = width / 2 + Math.cos(angle) * radius;
  const ay = height * 0.44 + Math.sin(angle) * radius * 0.72;
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(angle + Math.PI / 2);
  ctx.beginPath();
  ctx.moveTo(0, -17);
  ctx.lineTo(12, 11);
  ctx.lineTo(0, 4);
  ctx.lineTo(-12, 11);
  ctx.closePath();
  ctx.fillStyle = target.kind === 'ring' ? COLOURS.ringNext : COLOURS.ringDone;
  ctx.shadowColor = ctx.fillStyle;
  ctx.shadowBlur = 12;
  ctx.fill();
  ctx.restore();
  ctx.font = `700 13px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${(distance / 1000).toFixed(1)} km`, ax, ay + 34);
}

// Centre reticle, stall warning, and transient banners ("Ring 3/10 +1200").
export function drawFlightCues(ctx, view) {
  const { width, height, flight, time } = view;
  const cx = width / 2;
  const cy = height * 0.44;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 17, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 34, cy);
  ctx.lineTo(cx - 22, cy);
  ctx.moveTo(cx + 22, cy);
  ctx.lineTo(cx + 34, cy);
  ctx.moveTo(cx, cy - 30);
  ctx.lineTo(cx, cy - 22);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 2.6, 0, Math.PI * 2);
  ctx.fillStyle = '#ffb02e';
  ctx.fill();

  if (flight.stalled && Math.floor(time * 3) % 2 === 0) {
    ctx.font = `900 34px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = COLOURS.warning;
    ctx.shadowColor = 'rgba(255, 60, 40, 0.7)';
    ctx.shadowBlur = 16;
    ctx.fillText('STALL — NOSE DOWN, ADD POWER', cx, cy - 86);
    ctx.shadowBlur = 0;
  } else if (flight.fuel <= 0 && !flight.outcome) {
    ctx.font = `900 28px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffb02e';
    ctx.fillText('TANK DRY — GLIDE HER IN', cx, cy - 86);
  }

  if (flight.message && flight.elapsed < flight.messageUntil) {
    const remaining = flight.messageUntil - flight.elapsed;
    ctx.save();
    ctx.globalAlpha = clamp(remaining / 0.7, 0, 1);
    ctx.font = `900 40px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe9a8';
    ctx.shadowColor = 'rgba(255, 176, 46, 0.8)';
    ctx.shadowBlur = 20;
    ctx.fillText(flight.message, cx, height * 0.24);
    ctx.restore();
  }
}

// ---- Cards ---------------------------------------------------------------

function dimBackdrop(ctx, width, height, alpha = 0.42) {
  ctx.fillStyle = `rgba(6, 16, 30, ${alpha})`;
  ctx.fillRect(0, 0, width, height);
}

export function drawTitleCard(ctx, view) {
  const { width, height, bestScore } = view;
  dimBackdrop(ctx, width, height, 0.3);
  ctx.textAlign = 'center';
  ctx.font = `900 76px ${FONT}`;
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(255, 176, 46, 0.55)';
  ctx.shadowBlur = 26;
  ctx.fillText(GAME_TITLE, width / 2, height * 0.185);
  ctx.shadowBlur = 0;
  ctx.font = `600 21px ${FONT}`;
  ctx.fillStyle = '#ffe0ae';
  ctx.fillText(GAME_TAGLINE, width / 2, height * 0.185 + 40);

  const cardW = 620;
  const cardX = width / 2 - cardW / 2;
  const cardY = height * 0.335;
  panelBox(ctx, cardX, cardY, cardW, 238, 18);
  const rows = [
    ['Fly the stick', 'Arrow keys or WASD  (↑ nose down, ↓ nose up)'],
    ['Steer with mouse', 'Move the mouse — offset from centre banks & pitches'],
    ['Throttle', 'Shift / Ctrl, mouse wheel, or + / −'],
    ['Air brake', 'Hold Space'],
    ['Camera', 'V toggles chase / cockpit'],
    ['Pause · Help · Mute · Restart', 'P · H · M · R'],
  ];
  ctx.font = `600 16px ${FONT}`;
  rows.forEach(([left, right], i) => {
    const y = cardY + 42 + i * 33;
    ctx.textAlign = 'right';
    ctx.fillStyle = '#8fd8ff';
    ctx.fillText(left, width / 2 - 18, y);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#eef6ff';
    ctx.fillText(right, width / 2 + 2, y);
  });

  const pulse = 0.72 + Math.sin(view.time * 3.2) * 0.28;
  ctx.save();
  ctx.globalAlpha = pulse;
  ctx.textAlign = 'center';
  ctx.font = `900 30px ${FONT}`;
  ctx.fillStyle = '#ffb02e';
  ctx.fillText('PRESS ENTER OR CLICK TO FLY', width / 2, cardY + 284);
  ctx.restore();
  if (bestScore > 0) {
    ctx.font = `600 16px ${FONT}`;
    ctx.fillStyle = 'rgba(232, 244, 255, 0.85)';
    ctx.fillText(`Best mail run: ${bestScore.toLocaleString('en-US')}`, width / 2, cardY + 314);
  }
}

export function drawHelpCard(ctx, view) {
  const { width, height } = view;
  dimBackdrop(ctx, width, height, 0.55);
  const cardW = 680;
  const cardH = 430;
  const cardX = width / 2 - cardW / 2;
  const cardY = height / 2 - cardH / 2 - 40;
  panelBox(ctx, cardX, cardY, cardW, cardH, 18);
  ctx.textAlign = 'center';
  ctx.font = `900 34px ${FONT}`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText('HOW TO FLY THE MAIL', width / 2, cardY + 54);
  const lines = [
    'Thread the ten glowing rings in order — the amber ring is next,',
    'and the arrow and beacon always point to it. Dead-centre passes',
    'earn the biggest bonus. Then land on the Saltwind Strip:',
    'lined up with the runway, slow (under ~120 kt), gentle sink.',
    '',
    'Climbing bleeds speed; diving gains it. Below about 74 kt the',
    'wing stalls — nose down and add power to recover. The tank',
    'holds five minutes at full throttle, longer throttled back.',
    'Space is your air brake on final approach.',
    '',
    'Arrows / WASD stick · mouse steers · Shift/Ctrl throttle',
    'V camera · P pause · M mute · R restart',
  ];
  ctx.font = `500 18px ${FONT}`;
  ctx.fillStyle = '#dcefff';
  lines.forEach((line, i) => ctx.fillText(line, width / 2, cardY + 102 + i * 27));
  ctx.font = `700 17px ${FONT}`;
  ctx.fillStyle = '#ffb02e';
  ctx.fillText('Press H or P to return to the sky', width / 2, cardY + cardH - 26);
}

export function drawPauseCard(ctx, view) {
  const { width, height } = view;
  dimBackdrop(ctx, width, height, 0.5);
  ctx.textAlign = 'center';
  ctx.font = `900 54px ${FONT}`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText('PAUSED', width / 2, height * 0.4);
  ctx.font = `600 19px ${FONT}`;
  ctx.fillStyle = '#dcefff';
  ctx.fillText('The mail waits for no one — except now. Press P to fly on.', width / 2, height * 0.4 + 44);
}

export function drawResultsCard(ctx, view) {
  const { width, height, flight, bestScore, isNewBest } = view;
  dimBackdrop(ctx, width, height, 0.38);
  const cardW = 640;
  const cardH = 452;
  const cardX = width / 2 - cardW / 2;
  const cardY = height / 2 - cardH / 2 - 56;
  panelBox(ctx, cardX, cardY, cardW, cardH, 20);

  const landed = flight.outcome === 'landed';
  ctx.textAlign = 'center';
  ctx.font = `900 44px ${FONT}`;
  ctx.fillStyle = landed ? COLOURS.ringDone : '#ffb02e';
  const headline = landed ? 'MAIL DELIVERED' : flight.outcome === 'ditched' ? 'DITCHED' : 'RUN ENDED';
  ctx.fillText(headline, width / 2, cardY + 64);
  ctx.font = `500 17px ${FONT}`;
  ctx.fillStyle = '#dcefff';
  wrapText(ctx, flight.outcomeNote, width / 2, cardY + 98, cardW - 90, 24);

  // Grade medallion.
  const grade = gradeFor(flight);
  ctx.beginPath();
  ctx.arc(cardX + 92, cardY + 196, 52, 0, Math.PI * 2);
  ctx.fillStyle = grade === 'S' ? '#ffb02e' : '#173656';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 220, 150, 0.8)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.font = `900 56px ${FONT}`;
  ctx.fillStyle = grade === 'S' ? '#3a2403' : '#ffe9a8';
  ctx.fillText(grade, cardX + 92, cardY + 216);
  ctx.font = `600 12px ${FONT}`;
  ctx.fillStyle = 'rgba(190, 225, 255, 0.9)';
  ctx.fillText('GRADE', cardX + 92, cardY + 268);

  const rows = [
    ['Rings threaded', `${flight.ringsHit} / ${RINGS.length}`],
    ['Ring points', flight.ringScores.reduce((a, b) => a + b, 0).toLocaleString('en-US')],
    ['Flight time', `${Math.floor(flight.elapsed / 60)}:${String(Math.floor(flight.elapsed % 60)).padStart(2, '0')}`],
    ['Fuel remaining', `${Math.max(0, Math.round(flight.fuel))} s`],
    ['Final score', flight.score.toLocaleString('en-US')],
  ];
  rows.forEach(([label, value], i) => {
    const y = cardY + 168 + i * 38;
    const last = i === rows.length - 1;
    ctx.textAlign = 'left';
    ctx.font = `${last ? 800 : 600} ${last ? 21 : 17}px ${FONT}`;
    ctx.fillStyle = last ? '#ffe9a8' : '#a8d8ff';
    ctx.fillText(label, cardX + 196, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(value, cardX + cardW - 56, y);
  });

  ctx.textAlign = 'center';
  if (isNewBest) {
    ctx.font = `800 18px ${FONT}`;
    ctx.fillStyle = '#ffb02e';
    ctx.fillText('★ New best mail run! ★', width / 2, cardY + cardH - 74);
  } else if (bestScore > 0) {
    ctx.font = `600 15px ${FONT}`;
    ctx.fillStyle = 'rgba(220, 239, 255, 0.85)';
    ctx.fillText(`Best: ${bestScore.toLocaleString('en-US')}`, width / 2, cardY + cardH - 74);
  }
  const pulse = 0.72 + Math.sin(view.time * 3.2) * 0.28;
  ctx.save();
  ctx.globalAlpha = pulse;
  ctx.font = `900 24px ${FONT}`;
  ctx.fillStyle = '#ffb02e';
  ctx.fillText('PRESS ENTER OR R TO FLY AGAIN', width / 2, cardY + cardH - 34);
  ctx.restore();
}

function wrapText(ctx, text, cx, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let lineY = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, cx, lineY);
      line = word;
      lineY += lineHeight;
    } else {
      line = trial;
    }
  }
  if (line) ctx.fillText(line, cx, lineY);
}

// One call for everything above the world and the aeroplane.
export function drawHud(ctx, view, world) {
  const panelY = drawInstrumentPanel(ctx, view);
  drawDigitalReadouts(ctx, view, panelY);
  drawHeadingTape(ctx, view);
  drawObjectiveChip(ctx, view);
  if (view.state === 'flying' || view.state === 'paused') {
    drawTargetMarker(ctx, view, world);
    drawFlightCues(ctx, view);
  }
  if (view.state === 'title') drawTitleCard(ctx, view);
  if (view.state === 'help') drawHelpCard(ctx, view);
  if (view.state === 'paused') drawPauseCard(ctx, view);
  if (view.state === 'results') drawResultsCard(ctx, view);
}
