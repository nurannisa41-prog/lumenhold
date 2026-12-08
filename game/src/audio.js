// audio.js — procedural Web Audio: no sound files, everything synthesized.
// A tiny synth: break thock (noise burst + low sine), place click, pickup
// chime, beacon chord, lantern hum, and a quiet wind pad underneath.

export class AudioSys {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.padNodes = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    this.startPad();
  }

  startPad() {
    const ctx = this.ctx;
    // Wind: looped noise through a slow-wandering lowpass filter.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass'; filt.frequency.value = 320; filt.Q.value = 0.6;
    const g = ctx.createGain(); g.gain.value = 0.035;
    src.connect(filt); filt.connect(g); g.connect(this.master);
    src.start();
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 140;
    lfo.connect(lfoGain); lfoGain.connect(filt.frequency);
    lfo.start();
    this.padNodes = { src, lfo };
  }

  tone(freq, dur, type = 'sine', vol = 0.2, slideTo = null) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    o.connect(g); g.connect(this.master);
    o.start(); o.stop(ctx.currentTime + dur);
  }

  noiseBurst(dur, vol, freq = 1200) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass'; filt.frequency.value = freq;
    const g = ctx.createGain(); g.gain.value = vol;
    src.connect(filt); filt.connect(g); g.connect(this.master);
    src.start();
  }

  breakBlock() { this.noiseBurst(0.12, 0.5, 900); this.tone(90, 0.12, 'sine', 0.3, 50); }
  placeBlock() { this.tone(220, 0.07, 'square', 0.12, 180); this.noiseBurst(0.05, 0.2, 2000); }
  pickup() { this.tone(660, 0.09, 'sine', 0.18); setTimeout(() => this.tone(990, 0.12, 'sine', 0.15), 70); }
  corePickup() { this.tone(523, 0.15, 'sine', 0.2); setTimeout(() => this.tone(784, 0.2, 'sine', 0.2), 90); setTimeout(() => this.tone(1046, 0.3, 'sine', 0.18), 180); }
  craft() { this.tone(440, 0.08, 'triangle', 0.2); setTimeout(() => this.tone(587, 0.1, 'triangle', 0.2), 80); }
  ignite() {
    [262, 330, 392, 523].forEach((f, i) => setTimeout(() => this.tone(f, 0.5, 'sine', 0.2), i * 90));
    this.noiseBurst(0.4, 0.12, 4000);
  }
  deny() { this.tone(160, 0.15, 'square', 0.12, 110); }
  jump() { this.noiseBurst(0.06, 0.08, 600); }
  hurt() { this.tone(220, 0.25, 'sawtooth', 0.2, 90); }
  win() {
    [523, 659, 784, 1046, 1318].forEach((f, i) => setTimeout(() => this.tone(f, 0.4, 'triangle', 0.2), i * 120));
  }
  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }
}
