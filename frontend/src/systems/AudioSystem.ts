// Retro chiptune-style audio system using the Web Audio API.
// All sounds are synthesized at runtime — no audio files needed.

// Chord progression for the looping background track (A minor: Am – F – C – G).
// Each bar gives a bass root, a held pad triad, and an arpeggio cycle.
const MUSIC_CHORDS = [
  { bass: 110.0, pad: [110.0, 130.81, 164.81], arp: [220.0, 261.63, 329.63, 261.63] }, // Am
  { bass: 87.31, pad: [87.31, 130.81, 174.61], arp: [174.61, 261.63, 349.23, 261.63] }, // F
  { bass: 130.81, pad: [130.81, 164.81, 196.0], arp: [261.63, 329.63, 392.0, 329.63] }, // C
  { bass: 98.0, pad: [98.0, 146.83, 196.0], arp: [196.0, 246.94, 293.66, 246.94] }, // G
];

export class AudioSystem {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private enabled = true;

  // Music engine
  private musicOn = true;
  private musicGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private freqData: Uint8Array | null = null;
  private musicTimer: number | null = null;
  private nextNoteTime = 0;
  private step16 = 0;
  private readonly bpm = 96;

  constructor() {}

  private ensureContext(): void {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.3;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (this.masterGain) {
      this.masterGain.gain.value = enabled ? 0.3 : 0;
    }
  }

  private playTone(freq: number, duration: number, type: OscillatorType = 'square', volume = 0.3): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx || !this.masterGain) return;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(volume, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start();
    osc.stop(this.ctx.currentTime + duration);
  }

  private playSweep(fromFreq: number, toFreq: number, duration: number, type: OscillatorType = 'square', volume = 0.3): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx || !this.masterGain) return;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(fromFreq, this.ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(toFreq, this.ctx.currentTime + duration);
    gain.gain.setValueAtTime(volume, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start();
    osc.stop(this.ctx.currentTime + duration);
  }

  private playNoise(duration: number, volume = 0.2): void {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx || !this.masterGain) return;

    const bufferSize = this.ctx.sampleRate * duration;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    const gain = this.ctx.createGain();
    gain.gain.value = volume;
    noise.connect(gain);
    gain.connect(this.masterGain);
    noise.start();
  }

  // ---- Sound effects ----
  public cardDeal(): void {
    this.playSweep(800, 400, 0.08, 'square', 0.15);
  }

  public cardFlip(): void {
    this.playTone(600, 0.05, 'square', 0.2);
    setTimeout(() => this.playTone(900, 0.05, 'square', 0.15), 30);
  }

  public chipBet(): void {
    this.playTone(300, 0.05, 'square', 0.25);
    setTimeout(() => this.playTone(200, 0.08, 'square', 0.2), 40);
  }

  public fold(): void {
    this.playSweep(400, 100, 0.2, 'sawtooth', 0.2);
  }

  public check(): void {
    this.playTone(500, 0.05, 'square', 0.2);
    setTimeout(() => this.playTone(700, 0.05, 'square', 0.15), 50);
  }

  public raise(): void {
    this.playSweep(300, 800, 0.15, 'square', 0.25);
  }

  public win(): void {
    const notes = [523, 659, 784, 1047];
    notes.forEach((n, i) => {
      setTimeout(() => this.playTone(n, 0.15, 'square', 0.3), i * 80);
    });
  }

  public lose(): void {
    const notes = [400, 350, 300, 250];
    notes.forEach((n, i) => {
      setTimeout(() => this.playTone(n, 0.2, 'sawtooth', 0.2), i * 100);
    });
  }

  public buttonClick(): void {
    this.playTone(800, 0.03, 'square', 0.15);
  }

  public timerTick(): void {
    this.playTone(1000, 0.02, 'square', 0.1);
  }

  public shuffle(): void {
    this.playNoise(0.3, 0.15);
  }

  public potCollect(): void {
    this.playSweep(200, 600, 0.2, 'square', 0.2);
    setTimeout(() => this.playSweep(600, 1000, 0.15, 'square', 0.15), 100);
  }

  // ===================== Music engine =====================

  private ensureMusicNodes(): void {
    if (!this.ctx) return;
    if (this.musicGain) return;
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.0;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 2600;
    filter.Q.value = 0.4;
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 128;
    this.analyser.smoothingTimeConstant = 0.78;
    this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
    this.musicGain.connect(filter);
    filter.connect(this.analyser);
    this.analyser.connect(this.ctx.destination);
  }

  // Call on the first user gesture (autoplay policies require a gesture).
  public unlock(): void {
    this.ensureContext();
    if (this.musicOn) this.startMusic();
  }

  public isMusicOn(): boolean {
    return this.musicOn;
  }

  public toggleMusic(): boolean {
    if (this.musicOn) this.stopMusic();
    else this.startMusic();
    return this.musicOn;
  }

  public startMusic(): void {
    this.ensureContext();
    this.ensureMusicNodes();
    if (!this.ctx || !this.musicGain) return;
    this.musicOn = true;
    this.musicGain.gain.cancelScheduledValues(this.ctx.currentTime);
    this.musicGain.gain.setTargetAtTime(0.55, this.ctx.currentTime, 0.4);
    if (this.musicTimer != null) return; // already scheduling
    this.nextNoteTime = this.ctx.currentTime + 0.1;
    this.step16 = 0;
    this.musicTimer = window.setInterval(() => this.musicScheduler(), 25);
  }

  public stopMusic(): void {
    this.musicOn = false;
    if (this.ctx && this.musicGain) {
      this.musicGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.musicGain.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.25);
    }
    if (this.musicTimer != null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  // Frequency-band levels (0..1) for visualizers. Returns zeros if music is off.
  public getMusicLevels(n: number): number[] {
    const out = new Array(n).fill(0);
    if (!this.musicOn || !this.analyser || !this.freqData) return out;
    this.analyser.getByteFrequencyData(this.freqData as Uint8Array<ArrayBuffer>);
    const bins = this.freqData.length;
    const usable = Math.max(n, Math.floor(bins * 0.62));
    for (let i = 0; i < n; i++) {
      const start = Math.floor((i / n) * usable);
      const end = Math.floor(((i + 1) / n) * usable);
      let sum = 0, c = 0;
      for (let j = start; j <= end && j < bins; j++) { sum += this.freqData[j]; c++; }
      out[i] = c ? Math.min(1, (sum / c / 255) * 1.4) : 0;
    }
    return out;
  }

  private musicScheduler(): void {
    if (!this.ctx) return;
    const sec16 = 60 / this.bpm / 4;
    while (this.nextNoteTime < this.ctx.currentTime + 0.12) {
      this.scheduleStep(this.step16, this.nextNoteTime, sec16);
      this.nextNoteTime += sec16;
      this.step16 = (this.step16 + 1) % 64; // 4 bars × 16 sixteenths
    }
  }

  private scheduleStep(step: number, time: number, sec16: number): void {
    if (!this.ctx || !this.musicGain) return;
    const M = this.musicGain;
    const bar = Math.floor(step / 16) % 4;
    const s = step % 16;
    const ch = MUSIC_CHORDS[bar];

    if (s === 0) {
      for (const f of ch.pad) this.musicNote(f, time, sec16 * 15, 'triangle', 0.045, M);
      this.musicNote(ch.bass, time, sec16 * 6.5, 'triangle', 0.14, M);
    }
    if (s === 8) this.musicNote(ch.bass, time, sec16 * 5, 'triangle', 0.12, M);
    // arpeggio on the off-sixteenths
    if (s % 2 === 1) {
      const a = ch.arp[(step >> 1) % ch.arp.length];
      this.musicNote(a, time, sec16 * 1.5, 'square', 0.04, M);
    }
    // groove
    if (s % 4 === 0) this.drum(time, 'kick');
    if (s === 4 || s === 12) this.drum(time, 'snare');
    if (s % 2 === 0) this.drum(time, 'hat');
  }

  private musicNote(freq: number, time: number, dur: number, type: OscillatorType, peak: number, dest: AudioNode): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(peak, time + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    osc.connect(g);
    g.connect(dest);
    osc.start(time);
    osc.stop(time + dur + 0.03);
  }

  private drum(time: number, kind: 'kick' | 'snare' | 'hat'): void {
    if (!this.ctx || !this.musicGain) return;
    if (kind === 'kick') {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.frequency.setValueAtTime(150, time);
      o.frequency.exponentialRampToValueAtTime(45, time + 0.12);
      g.gain.setValueAtTime(0.5, time);
      g.gain.exponentialRampToValueAtTime(0.001, time + 0.18);
      o.connect(g);
      g.connect(this.musicGain);
      o.start(time);
      o.stop(time + 0.2);
      return;
    }
    const dur = kind === 'snare' ? 0.18 : 0.045;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = kind === 'snare' ? 1300 : 7000;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(kind === 'snare' ? 0.16 : 0.07, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.musicGain);
    src.start(time);
    src.stop(time + dur);
  }
}