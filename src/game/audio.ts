/**
 * All audio is synthesised at runtime with Web Audio.
 *
 * Why: no binary assets means the whole build stays far under Poki's 8 MB
 * initial-load limit, and there is zero licensing risk for portals.
 *
 * Music is a small synthwave sequencer (bass, arp, pad, kick, hat) that gains
 * a filter opening as the threat level rises, instead of just getting louder.
 */

type SfxName =
  | 'jump'
  | 'slide'
  | 'land'
  | 'pickup'
  | 'shield'
  | 'shieldBreak'
  | 'hit'
  | 'nearMiss'
  | 'milestone'
  | 'ui'
  | 'buy'
  | 'deny';

const CHORDS: number[][] = [
  [57, 60, 64], // Am
  [53, 57, 60], // F
  [48, 52, 55], // C
  [55, 59, 62], // G
];

const ARP_PATTERN = [0, 1, 2, 1, 2, 0, 1, 2, 0, 2, 1, 2, 0, 1, 2, 1];

function midiToHz(note: number): number {
  return 440 * Math.pow(2, (note - 69) / 12);
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private musicFilter!: BiquadFilterNode;
  private delay!: DelayNode;
  private feedback!: GainNode;
  private noiseBuffer: AudioBuffer | null = null;

  private musicOn = true;
  private sfxOn = true;
  private playing = false;
  private step = 0;
  private nextNoteTime = 0;
  private timer: number | null = null;
  private intensity = 0;

  /** Must be called from a user gesture the first time. */
  init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }

    type Ctor = typeof AudioContext;
    const Ctor: Ctor | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: Ctor }).webkitAudioContext;
    if (!Ctor) return;

    let ctx: AudioContext;
    try {
      ctx = new Ctor();
    } catch {
      // Some embedded webviews throw when audio is constructed without a
      // gesture. The game stays silent rather than failing to boot.
      return;
    }
    this.ctx = ctx;

    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(ctx.destination);

    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = this.sfxOn ? 0.55 : 0;
    this.sfxBus.connect(this.master);

    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0;
    this.musicFilter = ctx.createBiquadFilter();
    this.musicFilter.type = 'lowpass';
    this.musicFilter.frequency.value = 1100;
    this.musicFilter.Q.value = 0.6;

    this.delay = ctx.createDelay(1);
    this.delay.delayTime.value = 0.28;
    this.feedback = ctx.createGain();
    this.feedback.gain.value = 0.32;
    this.delay.connect(this.feedback);
    this.feedback.connect(this.delay);

    this.musicBus.connect(this.musicFilter);
    this.musicFilter.connect(this.delay);
    this.musicFilter.connect(this.master);

    // quiet noise buffer reused by hats / impacts
    const len = Math.floor(ctx.sampleRate * 0.5);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buffer;

    if (this.musicOn) this.startMusic();
  }

  get ready(): boolean {
    return !!this.ctx;
  }

  setMusic(on: boolean): void {
    this.musicOn = on;
    if (!this.ctx) return;
    if (on) this.startMusic();
    else this.stopMusic();
  }

  setSfx(on: boolean): void {
    this.sfxOn = on;
    if (this.ctx) {
      this.sfxBus.gain.setTargetAtTime(on ? 0.55 : 0, this.ctx.currentTime, 0.02);
    }
  }

  /** 0..1 — opens the music filter and lifts the pad as danger grows. */
  setIntensity(v: number): void {
    const clamped = Math.max(0, Math.min(1, v));
    // Called every frame; only touch the audio graph when it actually moves.
    if (Math.abs(clamped - this.intensity) < 0.02) return;
    this.intensity = clamped;
    if (!this.ctx) return;
    const f = 900 + this.intensity * 3200;
    this.musicFilter.frequency.setTargetAtTime(f, this.ctx.currentTime, 0.6);
  }

  duck(): void {
    if (!this.ctx || !this.playing) return;
    this.musicBus.gain.setTargetAtTime(0.02, this.ctx.currentTime, 0.08);
  }

  unduck(): void {
    if (!this.ctx || !this.playing) return;
    this.musicBus.gain.setTargetAtTime(0.14, this.ctx.currentTime, 0.4);
  }

  /* ------------------------------------------------------------------ */
  /* music                                                              */
  /* ------------------------------------------------------------------ */

  private startMusic(): void {
    if (!this.ctx || this.playing) return;
    this.playing = true;
    this.step = 0;
    this.nextNoteTime = this.ctx.currentTime + 0.08;
    this.musicBus.gain.setTargetAtTime(0.14, this.ctx.currentTime, 0.8);
    this.timer = window.setInterval(() => this.schedule(), 25);
  }

  private stopMusic(): void {
    this.playing = false;
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.ctx) this.musicBus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.25);
  }

  /** Seconds per 16th note. */
  private get stepDuration(): number {
    return 60 / 100 / 4;
  }

  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx || !this.playing) return;
    const horizon = ctx.currentTime + 0.15;
    let guard = 0;
    while (this.nextNoteTime < horizon && guard++ < 32) {
      this.playStep(this.step, this.nextNoteTime);
      this.nextNoteTime += this.stepDuration;
      this.step = (this.step + 1) % 64;
    }
  }

  private playStep(step: number, time: number): void {
    const ctx = this.ctx!;
    const bar = Math.floor(step / 16);
    const chord = CHORDS[bar % CHORDS.length];
    const s = step % 16;
    const gate = this.musicBus;
    const loud = 0.55 + this.intensity * 0.45;

    // kick on 1 and 3
    if (s === 0 || s === 8) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(140, time);
      osc.frequency.exponentialRampToValueAtTime(44, time + 0.13);
      g.gain.setValueAtTime(0.5 * loud, time);
      g.gain.exponentialRampToValueAtTime(0.0001, time + 0.22);
      osc.connect(g).connect(gate);
      osc.start(time);
      osc.stop(time + 0.24);
    }

    // bass on a driving dotted pattern
    if (s % 4 === 0 || s === 6 || s === 14) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 340 + this.intensity * 700;
      osc.type = 'sawtooth';
      const root = chord[0] - 24;
      osc.frequency.value = midiToHz(root);
      g.gain.setValueAtTime(0, time);
      g.gain.linearRampToValueAtTime(0.22 * loud, time + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, time + 0.19);
      osc.connect(filter).connect(g).connect(gate);
      osc.start(time);
      osc.stop(time + 0.2);
    }

    // arpeggio through the delay send
    if (s % 2 === 0) {
      const note = chord[ARP_PATTERN[s] % chord.length] + 12;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = midiToHz(note);
      const cutoff = 1200 + this.intensity * 2600;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = cutoff;
      g.gain.setValueAtTime(0, time);
      g.gain.linearRampToValueAtTime(0.05 * loud, time + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);
      osc.connect(lp).connect(g);
      g.connect(gate);
      g.connect(this.delay);
      osc.start(time);
      osc.stop(time + 0.18);
    }

    // pad once per bar
    if (s === 0) {
      const dur = this.stepDuration * 16;
      for (const n of chord) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.value = midiToHz(n + 12);
        osc.detune.value = Math.random() * 12 - 6;
        g.gain.setValueAtTime(0, time);
        g.gain.linearRampToValueAtTime(0.022, time + 0.5);
        g.gain.linearRampToValueAtTime(0, time + dur);
        osc.connect(g).connect(gate);
        osc.start(time);
        osc.stop(time + dur + 0.05);
      }
    }

    // hat
    if (this.noiseBuffer && s % 4 === 2) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 7000;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.06 * loud, time);
      g.gain.exponentialRampToValueAtTime(0.0001, time + 0.05);
      src.connect(hp).connect(g).connect(gate);
      src.start(time);
      src.stop(time + 0.06);
    }
  }

  /* ------------------------------------------------------------------ */
  /* sound effects                                                      */
  /* ------------------------------------------------------------------ */

  play(name: SfxName): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxOn) return;
    const t = ctx.currentTime;

    switch (name) {
      case 'jump':
        this.sweep('triangle', 300, 720, 0.13, 0.16, t);
        break;
      case 'slide':
        this.noiseHit(0.26, 0.1, 520, 'lowpass', t);
        break;
      case 'land':
        this.sweep('sine', 180, 90, 0.08, 0.09, t);
        break;
      case 'pickup':
        this.blip('sine', 880, 0.06, 0.1, t);
        this.blip('sine', 1320, 0.07, 0.08, t + 0.05);
        break;
      case 'shield':
        this.blip('triangle', 523, 0.16, 0.11, t);
        this.blip('triangle', 784, 0.2, 0.09, t + 0.02);
        break;
      case 'shieldBreak':
        this.noiseHit(0.32, 0.22, 1800, 'bandpass', t);
        this.sweep('sawtooth', 620, 120, 0.3, 0.12, t);
        break;
      case 'hit':
        this.noiseHit(0.4, 0.28, 900, 'lowpass', t);
        this.sweep('sawtooth', 240, 40, 0.45, 0.18, t);
        break;
      case 'nearMiss':
        this.blip('triangle', 1568, 0.12, 0.07, t);
        break;
      case 'milestone':
        [523, 659, 784, 1046].forEach((f, i) =>
          this.blip('triangle', f, 0.14, 0.08, t + i * 0.07),
        );
        break;
      case 'ui':
        this.blip('square', 660, 0.04, 0.035, t);
        break;
      case 'buy':
        [659, 880, 1174].forEach((f, i) => this.blip('sine', f, 0.1, 0.07, t + i * 0.05));
        break;
      case 'deny':
        this.blip('square', 220, 0.12, 0.06, t);
        break;
    }
  }

  private blip(
    type: OscillatorType,
    freq: number,
    dur: number,
    gain: number,
    time: number,
  ): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0, time);
    g.gain.linearRampToValueAtTime(gain, time + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    osc.connect(g).connect(this.sfxBus);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private sweep(
    type: OscillatorType,
    from: number,
    to: number,
    dur: number,
    gain: number,
    time: number,
  ): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, time);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), time + dur);
    g.gain.setValueAtTime(gain, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    osc.connect(g).connect(this.sfxBus);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private noiseHit(
    dur: number,
    gain: number,
    freq: number,
    type: BiquadFilterType,
    time: number,
  ): void {
    if (!this.noiseBuffer) return;
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    src.connect(f).connect(g).connect(this.sfxBus);
    src.start(time);
    src.stop(time + dur);
  }
}

export const audio = new AudioEngine();
