// Procedural WebAudio: engine, wind, ring chime, stall alarm. No audio files.
export class Sound {
  constructor() { this.ctx = null; this.muted = false; this.alarmT = 0; }
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(ctx.destination);
    // Engine: two detuned saws through a lowpass, pitch follows RPM.
    this.engGain = ctx.createGain(); this.engGain.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700; lp.Q.value = 2;
    this.engOsc = ctx.createOscillator(); this.engOsc.type = 'sawtooth'; this.engOsc.frequency.value = 55;
    this.engOsc2 = ctx.createOscillator(); this.engOsc2.type = 'square'; this.engOsc2.frequency.value = 28;
    const g2 = ctx.createGain(); g2.gain.value = 0.5;
    this.engOsc.connect(lp); this.engOsc2.connect(g2); g2.connect(lp);
    lp.connect(this.engGain); this.engGain.connect(this.master);
    this.engOsc.start(); this.engOsc2.start();
    // Wind: filtered noise, gain follows airspeed.
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0); let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.03 * w) / 1.03; d[i] = last * 3.2; }
    this.windSrc = ctx.createBufferSource(); this.windSrc.buffer = buf; this.windSrc.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.6;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    this.windSrc.connect(bp); bp.connect(this.windGain); this.windGain.connect(this.master);
    this.windSrc.start();
  }
  update(dt, throttle, speed, engineOn, stall) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = engineOn ? 0.25 + throttle * 0.75 : 0;
    this.engOsc.frequency.setTargetAtTime(45 + rpm * 95, t, 0.08);
    this.engOsc2.frequency.setTargetAtTime(23 + rpm * 48, t, 0.08);
    this.engGain.gain.setTargetAtTime(engineOn ? 0.05 + throttle * 0.10 : 0, t, 0.1);
    this.windGain.gain.setTargetAtTime(Math.min(0.22, Math.max(0, (speed - 12)) * 0.0035), t, 0.15);
    if (stall && engineOn) {
      this.alarmT -= dt;
      if (this.alarmT <= 0) { this.alarmT = 0.55; this.beep(1180, 0.16, 0.10, 'square'); }
    }
  }
  beep(freq, dur, vol, type = 'sine', when = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime + when;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  chime(combo) { const base = 660 * Math.pow(1.059, Math.min(combo, 8)); this.beep(base, 0.35, 0.14); this.beep(base * 1.5, 0.45, 0.11, 'sine', 0.07); }
  thud() { this.beep(58, 0.5, 0.3, 'sine'); this.beep(90, 0.3, 0.18, 'triangle', 0.02); }
  click() { this.beep(840, 0.07, 0.06, 'triangle'); }
  fanfare() { [523, 659, 784, 1047].forEach((f, i) => this.beep(f, 0.5, 0.13, 'triangle', i * 0.13)); }
  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.8;
    return this.muted;
  }
}
