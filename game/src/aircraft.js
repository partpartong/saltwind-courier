// The mail plane herself, drawn as vector shapes: a high-wing single with a
// cream fuselage, teal cheatline and a mail sack roundel on the tail. The
// chase view shows her from behind and slightly above, banking with the
// flight model; the cockpit view (V) puts the pilot behind the glareshield
// with the prop disc turning ahead of the nose.

import { clamp } from './config.js';

const CREAM = '#f3ead6';
const CREAM_SHADE = '#d8c9a8';
const TEAL = '#177e89';
const TEAL_DARK = '#0f5a63';
const GLASS = '#a8d8ea';
const GLASS_DARK = '#3d6e8a';

// Chase view: the aeroplane sits low-centre so the course ahead stays
// visible over her back. `bank` rotates the whole airframe; the wing flexes
// a touch under load and the tail wags with yaw.
export function drawAircraftChase(ctx, view) {
  const { width, height, flight, time } = view;
  const cx = width / 2 + Math.sin(flight.yaw * 0) ; // centred; yaw shows in the world
  const bob = Math.sin(time * 2.1) * 3 + Math.sin(time * 5.7) * 1.2;
  const cy = height * 0.66 + bob - flight.pitch * 46;
  const span = Math.min(width * 0.44, 560);
  const bank = flight.roll * 0.5;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(bank);
  const u = span / 100; // one unit = 1% of wingspan

  // Soft shadow of the airframe against the light below (a dark smudge
  // offset down-screen reads as depth without a ground projection).
  ctx.save();
  ctx.translate(0, 26 * u * 0.14);
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = '#10233c';
  ctx.beginPath();
  ctx.ellipse(0, 10 * u, 46 * u, 7 * u, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  drawWing(ctx, u, flight, time);
  drawFuselage(ctx, u, flight);
  drawTail(ctx, u, flight);
  drawNavLights(ctx, u, time);
  ctx.restore();
}

function drawWing(ctx, u, flight, time) {
  const flex = Math.abs(Math.sin(flight.roll)) * 2.2 + Math.sin(time * 7) * 0.25;
  for (const side of [-1, 1]) {
    // Main wing panel, tapering to a rounded tip, swept very slightly.
    ctx.beginPath();
    ctx.moveTo(side * 4 * u, -6.5 * u);
    ctx.lineTo(side * 47 * u, -10.5 * u - flex * u);
    ctx.quadraticCurveTo(side * 50.5 * u, -10 * u - flex * u, side * 49.5 * u, -6.8 * u - flex * u);
    ctx.lineTo(side * 44 * u, -1.5 * u - flex * 0.7 * u);
    ctx.lineTo(side * 5 * u, 1.5 * u);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, -12 * u, 0, 3 * u);
    grad.addColorStop(0, '#fbf4e2');
    grad.addColorStop(0.55, CREAM);
    grad.addColorStop(1, CREAM_SHADE);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(70, 60, 40, 0.35)';
    ctx.lineWidth = Math.max(1, u * 0.35);
    ctx.stroke();

    // Teal tip and aileron hinge line.
    ctx.beginPath();
    ctx.moveTo(side * 40 * u, -9.6 * u - flex * u);
    ctx.lineTo(side * 47 * u, -10.5 * u - flex * u);
    ctx.quadraticCurveTo(side * 50.5 * u, -10 * u - flex * u, side * 49.5 * u, -6.8 * u - flex * u);
    ctx.lineTo(side * 40 * u, -3.4 * u - flex * 0.8 * u);
    ctx.closePath();
    ctx.fillStyle = TEAL;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(side * 12 * u, -0.4 * u);
    ctx.lineTo(side * 42 * u, -4.4 * u - flex * 0.8 * u);
    ctx.strokeStyle = 'rgba(70, 60, 40, 0.4)';
    ctx.lineWidth = Math.max(1, u * 0.3);
    ctx.stroke();

    // Wing strut down to the fuselage.
    ctx.beginPath();
    ctx.moveTo(side * 20 * u, -3.5 * u);
    ctx.lineTo(side * 4.5 * u, 7.5 * u);
    ctx.strokeStyle = TEAL_DARK;
    ctx.lineWidth = Math.max(1.4, u * 0.8);
    ctx.stroke();
  }
}

function drawFuselage(ctx, u, flight) {
  // Body from tail (near the viewer, low) to the cabin and cowling ahead.
  const bodyGrad = ctx.createLinearGradient(-8 * u, 0, 8 * u, 0);
  bodyGrad.addColorStop(0, CREAM_SHADE);
  bodyGrad.addColorStop(0.38, CREAM);
  bodyGrad.addColorStop(0.62, '#fbf4e2');
  bodyGrad.addColorStop(1, '#cbb98f');
  ctx.beginPath();
  ctx.moveTo(-3.4 * u, 13 * u);
  ctx.quadraticCurveTo(-7.6 * u, 6 * u, -7.2 * u, -3 * u);
  ctx.quadraticCurveTo(-6.8 * u, -11 * u, -3.6 * u, -15.5 * u);
  ctx.quadraticCurveTo(0, -17.5 * u, 3.6 * u, -15.5 * u);
  ctx.quadraticCurveTo(6.8 * u, -11 * u, 7.2 * u, -3 * u);
  ctx.quadraticCurveTo(7.6 * u, 6 * u, 3.4 * u, 13 * u);
  ctx.quadraticCurveTo(0, 15 * u, -3.4 * u, 13 * u);
  ctx.closePath();
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(70, 60, 40, 0.35)';
  ctx.lineWidth = Math.max(1, u * 0.35);
  ctx.stroke();

  // Teal cheatline sweeping along the flank.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 3.2 * u, 12.4 * u);
    ctx.quadraticCurveTo(side * 7.4 * u, 4 * u, side * 6.6 * u, -8 * u);
    ctx.lineTo(side * 4.6 * u, -8.6 * u);
    ctx.quadraticCurveTo(side * 5.2 * u, 3 * u, side * 2.2 * u, 11.6 * u);
    ctx.closePath();
    ctx.fillStyle = TEAL;
    ctx.fill();
  }

  // Cabin glass with a sky reflection and the pilot's silhouette.
  const glassGrad = ctx.createLinearGradient(0, -16 * u, 0, -6 * u);
  glassGrad.addColorStop(0, GLASS);
  glassGrad.addColorStop(1, GLASS_DARK);
  ctx.beginPath();
  ctx.moveTo(-5.4 * u, -6.5 * u);
  ctx.quadraticCurveTo(-5.8 * u, -13.5 * u, -2.6 * u, -15.8 * u);
  ctx.quadraticCurveTo(0, -16.6 * u, 2.6 * u, -15.8 * u);
  ctx.quadraticCurveTo(5.8 * u, -13.5 * u, 5.4 * u, -6.5 * u);
  ctx.quadraticCurveTo(0, -4.6 * u, -5.4 * u, -6.5 * u);
  ctx.closePath();
  ctx.fillStyle = glassGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(30, 50, 70, 0.55)';
  ctx.stroke();
  // Window frames.
  ctx.beginPath();
  ctx.moveTo(0, -16.4 * u);
  ctx.lineTo(0, -5.4 * u);
  ctx.moveTo(-5.5 * u, -10.5 * u);
  ctx.quadraticCurveTo(0, -9.2 * u, 5.5 * u, -10.5 * u);
  ctx.strokeStyle = 'rgba(30, 50, 70, 0.4)';
  ctx.lineWidth = Math.max(1, u * 0.4);
  ctx.stroke();
  // Pilot head and shoulders, seen from behind.
  ctx.fillStyle = 'rgba(24, 34, 48, 0.82)';
  ctx.beginPath();
  ctx.arc(0, -10.8 * u, 2.1 * u, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, -6.4 * u, 3.1 * u, 1.9 * u, 0, Math.PI, Math.PI * 2);
  ctx.fill();
  // Headset band.
  ctx.beginPath();
  ctx.arc(0, -11 * u, 2.25 * u, Math.PI * 1.08, Math.PI * 1.92);
  ctx.strokeStyle = '#d9534f';
  ctx.lineWidth = Math.max(1, u * 0.55);
  ctx.stroke();

  // Cowling hint and exhaust stub ahead of the cabin.
  ctx.beginPath();
  ctx.ellipse(0, -16.8 * u, 3.4 * u, 1.7 * u, 0, 0, Math.PI * 2);
  ctx.fillStyle = TEAL_DARK;
  ctx.fill();
  if (flight.throttle > 0.05) {
    ctx.fillStyle = 'rgba(90, 90, 90, 0.5)';
    ctx.beginPath();
    ctx.ellipse(4.6 * u, -13.5 * u, 0.9 * u, 1.6 * u, 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTail(ctx, u, flight) {
  const wag = clamp(flight.roll, -1, 1) * 1.1;
  // Horizontal stabiliser.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 2.4 * u, 10.5 * u);
    ctx.lineTo(side * 16.5 * u, 8.2 * u + wag * side * u * 0.4);
    ctx.quadraticCurveTo(side * 18 * u, 9.6 * u, side * 16.8 * u, 11.8 * u);
    ctx.lineTo(side * 3 * u, 13.6 * u);
    ctx.closePath();
    ctx.fillStyle = CREAM;
    ctx.fill();
    ctx.strokeStyle = 'rgba(70, 60, 40, 0.35)';
    ctx.lineWidth = Math.max(1, u * 0.3);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(side * 13 * u, 8.9 * u);
    ctx.lineTo(side * 16.5 * u, 8.2 * u + wag * side * u * 0.4);
    ctx.quadraticCurveTo(side * 18 * u, 9.6 * u, side * 16.8 * u, 11.8 * u);
    ctx.lineTo(side * 13 * u, 12.4 * u);
    ctx.closePath();
    ctx.fillStyle = TEAL;
    ctx.fill();
  }
  // Vertical fin with the mail roundel.
  ctx.beginPath();
  ctx.moveTo(-1.1 * u, 13.4 * u);
  ctx.quadraticCurveTo(-1.4 * u, 4 * u, 0.6 * u, -0.5 * u);
  ctx.quadraticCurveTo(2.6 * u, -0.8 * u, 3.1 * u, 3.5 * u);
  ctx.quadraticCurveTo(3.4 * u, 9 * u, 2.6 * u, 13.4 * u);
  ctx.closePath();
  const finGrad = ctx.createLinearGradient(0, 0, 0, 14 * u);
  finGrad.addColorStop(0, TEAL);
  finGrad.addColorStop(1, TEAL_DARK);
  ctx.fillStyle = finGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(10, 40, 45, 0.5)';
  ctx.stroke();
  // Roundel: a cream disc with an envelope glyph.
  ctx.beginPath();
  ctx.arc(1 * u, 6.4 * u, 2.5 * u, 0, Math.PI * 2);
  ctx.fillStyle = '#f7efdb';
  ctx.fill();
  ctx.strokeStyle = TEAL_DARK;
  ctx.lineWidth = Math.max(1, u * 0.35);
  ctx.strokeRect(-0.5 * u, 5.4 * u, 3 * u, 2 * u);
  ctx.beginPath();
  ctx.moveTo(-0.5 * u, 5.4 * u);
  ctx.lineTo(1 * u, 6.7 * u);
  ctx.lineTo(2.5 * u, 5.4 * u);
  ctx.stroke();
  // Registration on the rear fuselage.
  ctx.font = `700 ${2.6 * u}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(23, 60, 70, 0.85)';
  ctx.fillText('SW-07', 0, 12.6 * u);
}

function drawNavLights(ctx, u, time) {
  const blink = (time % 1.1) < 0.14;
  const lights = [
    { x: -49.6 * u, y: -8.4 * u, colour: '#ff4d4d' },  // port red
    { x: 49.6 * u, y: -8.4 * u, colour: '#39e75f' },   // starboard green
  ];
  for (const light of lights) {
    ctx.beginPath();
    ctx.arc(light.x, light.y, 1.15 * u, 0, Math.PI * 2);
    ctx.fillStyle = light.colour;
    ctx.shadowColor = light.colour;
    ctx.shadowBlur = 12;
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  if (blink) {
    ctx.beginPath();
    ctx.arc(1 * u, -0.6 * u, 1.3 * u, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = '#ffffff';
    ctx.shadowBlur = 18;
    ctx.fill();
    ctx.shadowBlur = 0;
  }
}

// Cockpit view: window frame, glareshield, the nose and a translucent prop
// disc. The instrument panel itself is drawn by the HUD module so both views
// share the same lit gauges.
export function drawCockpitFrame(ctx, view) {
  const { width, height, flight, time } = view;
  const cx = width / 2;
  const horizonDip = flight.pitch * 60;

  // Prop disc ahead of the nose.
  const propY = height * 0.652 + horizonDip;
  const propR = height * 0.30;
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, propY, propR * 0.96, propR, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(220, 230, 240, 0.07)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(230, 240, 250, 0.20)';
  ctx.lineWidth = 3;
  ctx.stroke();
  // Two blurred blade sweeps turning with the engine.
  const bladeAngle = time * (14 + flight.throttle * 30);
  for (let i = 0; i < 2; i++) {
    const a = bladeAngle + i * Math.PI;
    ctx.beginPath();
    ctx.moveTo(cx, propY);
    ctx.lineTo(cx + Math.cos(a) * propR * 0.94, propY + Math.sin(a) * propR * 0.98);
    ctx.strokeStyle = 'rgba(40, 44, 52, 0.35)';
    ctx.lineWidth = 9;
    ctx.stroke();
  }
  ctx.restore();

  // Engine cowling, low enough to see the strip over it on final.
  ctx.beginPath();
  ctx.moveTo(cx - width * 0.15, height * 0.78);
  ctx.quadraticCurveTo(cx - width * 0.115, height * 0.655 + horizonDip, cx, height * 0.64 + horizonDip);
  ctx.quadraticCurveTo(cx + width * 0.115, height * 0.655 + horizonDip, cx + width * 0.15, height * 0.78);
  ctx.closePath();
  const cowlGrad = ctx.createLinearGradient(cx - width * 0.15, 0, cx + width * 0.15, 0);
  cowlGrad.addColorStop(0, TEAL_DARK);
  cowlGrad.addColorStop(0.5, TEAL);
  cowlGrad.addColorStop(1, '#0a454d');
  ctx.fillStyle = cowlGrad;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx, height * 0.652 + horizonDip, width * 0.02, height * 0.026, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#e8dcc0';
  ctx.fill();

  // Window pillars and roof.
  ctx.fillStyle = '#16283e';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(width * 0.16, 0);
  ctx.lineTo(width * 0.075, height * 0.82);
  ctx.lineTo(0, height * 0.82);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(width, 0);
  ctx.lineTo(width * 0.84, 0);
  ctx.lineTo(width * 0.925, height * 0.82);
  ctx.lineTo(width, height * 0.82);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(0, 0, width, height * 0.055);
  ctx.fillRect(cx - 3.5, 0, 7, height * 0.16);
  // Rivet line along the pillars.
  ctx.fillStyle = 'rgba(180, 205, 230, 0.5)';
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    ctx.beginPath();
    ctx.arc(width * (0.145 - t * 0.062), height * (0.08 + t * 0.66), 2.4, 0, Math.PI * 2);
    ctx.arc(width * (0.855 + t * 0.062), height * (0.08 + t * 0.66), 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
}
