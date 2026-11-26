// Ember Isles — procedural sound. One clear job: every sound the game makes,
// synthesised with WebAudio (no audio files, no network). Engine hum follows the
// throttle, wind follows speed, and rings / touchdowns / crashes get a chime.

export class GameSound {
  constructor() {
    this.ctx = null;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
    this.enabled = true;
  }

  ensure() {
    if (this.ctx) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 55;
      const engineFilter = this.ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 320;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(engineFilter).connect(this.engineGain).connect(this.ctx.destination);
      this.engineOsc.start();
      // Wind: looped noise through a bandpass.
      const len = this.ctx.sampleRate * 2;
      const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      const band = this.ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 500;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0;
      noise.connect(band).connect(this.windGain).connect(this.ctx.destination);
      noise.start();
    } catch {
      this.ctx = null;
    }
  }

  /** Call every frame: engine + wind follow the flight state. */
  update(flight) {
    if (!this.ctx || !this.enabled) return;
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    const t = this.ctx.currentTime;
    this.engineOsc.frequency.setTargetAtTime(48 + flight.throttle * 70 + flight.speed * 0.4, t, 0.1);
    this.engineGain.gain.setTargetAtTime(flight.onGround ? 0.02 : 0.035 + flight.throttle * 0.05, t, 0.1);
    this.windGain.gain.setTargetAtTime(Math.min(0.12, flight.speed * 0.0012), t, 0.2);
  }

  blip(freq, dur, type, vol) {
    if (!this.ctx || !this.enabled) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + dur);
  }

  ring() {
    this.blip(880, 0.25, 'sine', 0.16);
    setTimeout(() => this.blip(1318, 0.35, 'sine', 0.14), 90);
  }

  touchdown() {
    this.blip(140, 0.3, 'triangle', 0.25);
  }

  crash() {
    this.blip(70, 0.8, 'sawtooth', 0.3);
    setTimeout(() => this.blip(45, 0.9, 'sawtooth', 0.22), 120);
  }

  win() {
    [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.blip(f, 0.4, 'sine', 0.15), i * 130));
  }
}
