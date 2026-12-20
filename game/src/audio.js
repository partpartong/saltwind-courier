// Every sound is synthesised with WebAudio — no audio files. A low sawtooth
// putter for the engine whose pitch follows the throttle, filtered noise for
// the slipstream, a bright two-note chime for a ring, a warning beep for the
// stall, and a soft thump or crunch for arrivals. Audio only starts after a
// user gesture, as browsers require; M mutes everything.

export class CourierAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
    this.lastStallBeep = 0;
  }

  // Call from a click or keypress. Safe to call repeatedly.
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    this.ctx = new AudioCtor();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(this.ctx.destination);
    this.startEngine();
    this.startWind();
  }

  startEngine() {
    const ctx = this.ctx;
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 62;
    const putter = ctx.createOscillator();
    putter.type = 'square';
    putter.frequency.value = 31;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 2;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(filter);
    putter.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    putter.start();
    this.putter = putter;
    this.engineFilter = filter;
  }

  startWind() {
    const ctx = this.ctx;
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      // Pinkish noise: white noise through a one-pole low pass.
      const white = Math.random() * 2 - 1;
      last = last * 0.94 + white * 0.06;
      data[i] = last * 3.2;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 700;
    filter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    source.connect(filter);
    filter.connect(this.windGain);
    this.windGain.connect(this.master);
    source.start();
  }

  // Continuous state: call every frame while flying.
  update(throttle, speed, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = flying ? 46 + throttle * 74 : 0;
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.putter.frequency.setTargetAtTime(rpm / 2, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(320 + throttle * 620, t, 0.1);
    this.engineGain.gain.setTargetAtTime(flying ? 0.05 + throttle * 0.075 : 0, t, 0.12);
    this.windGain.gain.setTargetAtTime(flying ? Math.min(0.16, speed / 900) : 0, t, 0.2);
  }

  tone(freq, startOffset, duration, type = 'sine', volume = 0.18) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = ctx.currentTime + startOffset;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  ringChime(centreQuality) {
    this.tone(880, 0, 0.32, 'sine', 0.16);
    this.tone(1318, 0.09, 0.42, 'sine', 0.16);
    if (centreQuality > 0.7) this.tone(1760, 0.18, 0.5, 'triangle', 0.14);
  }

  stallBeep(nowMs) {
    if (nowMs - this.lastStallBeep < 650) return;
    this.lastStallBeep = nowMs;
    this.tone(1180, 0, 0.16, 'square', 0.05);
  }

  touchdown(smooth) {
    this.tone(smooth ? 196 : 130, 0, 0.35, 'sine', 0.22);
    this.tone(392, 0.12, 0.5, 'triangle', 0.1);
    this.tone(523, 0.24, 0.6, 'triangle', 0.1);
    this.tone(659, 0.36, 0.8, 'triangle', 0.1);
  }

  crash() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const length = ctx.sampleRate * 0.5;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 500;
    const gain = ctx.createGain();
    gain.gain.value = 0.4;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start();
    this.tone(72, 0, 0.7, 'sine', 0.3);
  }

  splash() {
    this.tone(320, 0, 0.4, 'sine', 0.12);
    this.tone(210, 0.15, 0.55, 'sine', 0.1);
  }

  click() {
    this.tone(660, 0, 0.08, 'triangle', 0.08);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
    return this.muted;
  }
}
