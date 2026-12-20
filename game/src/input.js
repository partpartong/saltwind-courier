// Keyboard and mouse for the courier. Arrow keys and WASD fly the stick,
// Shift/Ctrl (or W/S held with the throttle keys) work the throttle, the
// mouse steers when it moves, and the wheel trims the throttle. One-shot
// actions (pause, help, mute, restart, camera) are queued as events the
// main loop drains each frame.

const STICK_KEYS = {
  ArrowUp: 'pitchDown',   // stick forward, nose down — like a real yoke
  KeyW: 'pitchDown',
  ArrowDown: 'pitchUp',
  KeyS: 'pitchUp',
  ArrowLeft: 'rollLeft',
  KeyA: 'rollLeft',
  ArrowRight: 'rollRight',
  KeyD: 'rollRight',
};

const ACTION_KEYS = {
  KeyP: 'pause',
  Escape: 'pause',
  KeyH: 'help',
  KeyM: 'mute',
  KeyR: 'restart',
  KeyV: 'camera',
  Enter: 'confirm',
  Space: 'confirm',
};

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.held = new Set();
    this.actions = [];
    this.mouseX = 0.5;       // normalised 0..1 across the canvas
    this.mouseY = 0.5;
    this.mouseActiveUntil = 0;
    this.wheelThrottle = 0;  // accumulated wheel ticks, drained by the loop
    this.pointerDown = false;
    this.bind();
  }

  bind() {
    window.addEventListener('keydown', (event) => {
      if (STICK_KEYS[event.code] || event.code === 'Space') event.preventDefault();
      if (event.repeat) return;
      this.held.add(event.code);
      const action = ACTION_KEYS[event.code];
      if (action) this.actions.push(action);
    });
    window.addEventListener('keyup', (event) => {
      this.held.delete(event.code);
    });
    window.addEventListener('blur', () => this.held.clear());

    this.canvas.addEventListener('pointermove', (event) => {
      const rect = this.canvas.getBoundingClientRect();
      this.mouseX = (event.clientX - rect.left) / rect.width;
      this.mouseY = (event.clientY - rect.top) / rect.height;
      this.mouseActiveUntil = performance.now() + 2600;
    });
    this.canvas.addEventListener('pointerdown', () => {
      this.pointerDown = true;
      this.actions.push('confirm');
    });
    window.addEventListener('pointerup', () => {
      this.pointerDown = false;
    });
    this.canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      this.wheelThrottle += event.deltaY < 0 ? 0.06 : -0.06;
    }, { passive: false });
  }

  // Current stick position. Keys win while they are held; otherwise a
  // recently moved mouse steers by its offset from the middle of the screen,
  // with a dead zone so the aeroplane can fly straight hands-off.
  stick(nowMs) {
    let pitch = 0;
    let roll = 0;
    for (const code of this.held) {
      const name = STICK_KEYS[code];
      if (name === 'pitchUp') pitch += 1;
      if (name === 'pitchDown') pitch -= 1;
      if (name === 'rollRight') roll += 1;
      if (name === 'rollLeft') roll -= 1;
    }
    const keysFlying = pitch !== 0 || roll !== 0;
    if (!keysFlying && nowMs < this.mouseActiveUntil) {
      const dx = this.mouseX - 0.5;
      const dy = this.mouseY - 0.5;
      if (Math.abs(dx) > 0.06) roll = Math.max(-1, Math.min(1, dx * 2.6));
      if (Math.abs(dy) > 0.06) pitch = Math.max(-1, Math.min(1, -dy * 2.4));
    }
    let throttleDelta = this.wheelThrottle;
    this.wheelThrottle = 0;
    if (this.held.has('ShiftLeft') || this.held.has('ShiftRight')) throttleDelta += 0.55;
    if (this.held.has('ControlLeft') || this.held.has('ControlRight')) throttleDelta -= 0.55;
    if (this.held.has('Equal')) throttleDelta += 0.55;
    if (this.held.has('Minus')) throttleDelta -= 0.55;
    return {
      pitch,
      roll,
      throttleDelta,
      brake: this.held.has('Space') && this.flying,
    };
  }

  // The main loop tells input whether Space means "brake" (in flight) or
  // "confirm" (on the title and results cards).
  setFlying(flying) {
    this.flying = flying;
  }

  drainActions() {
    const drained = this.actions;
    this.actions = [];
    return drained;
  }
}
