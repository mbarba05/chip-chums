/**
 * The game's sounds, made on the fly with the Web Audio API (no sound files):
 * chips, cards, the roulette ball, slot reels, dice, wins, the cashier's
 * register, drinks, TV clicks, button clicks, and the casino's background
 * murmur.
 *
 * Sounds at a place (a table across the room) get quieter with distance from
 * the player. Browsers only allow audio after the player has clicked or typed,
 * so nothing plays until then. Volumes come from the settings panel and are
 * saved on this device.
 */
import {
  distanceGain,
  loadSettings,
  saveSettings,
  type Place,
  type SoundSettings,
} from './soundLogic';

export type SoundName =
  | 'chip'
  | 'chips'
  | 'card'
  | 'click'
  | 'rouletteSpin'
  | 'reels'
  | 'dice'
  | 'win'
  | 'bigWin'
  | 'register'
  | 'pour'
  | 'sip'
  | 'tv';

export interface PlayOptions {
  /** Where it happens (quieter with distance); omit for your own sounds. */
  at?: Place;
  /** For timed sounds: how long the spin or roll lasts, in ms. */
  duration?: number;
  /** For reels: when each reel stops, in ms. */
  stops?: readonly number[];
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private effects!: GainNode;
  private ambience!: GainNode;
  private noise!: AudioBuffer;
  private murmur: GainNode | null = null;
  private settings: SoundSettings = loadSettings();
  private ear: Place = { x: 0, z: 0, level: 0 };
  private outdoors = false;
  private nextJingle = 0;
  private readonly listeners = new Set<(s: SoundSettings) => void>();

  /** Start listening for the first click or key press, which lets audio start. */
  install(): void {
    if (typeof window === 'undefined') return;
    const unlock = () => {
      this.start();
      void this.ctx?.resume();
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    // A soft tick on every button press.
    document.addEventListener('click', (e) => {
      if ((e.target as HTMLElement | null)?.closest?.('button')) this.play('click');
    });
  }

  get current(): SoundSettings {
    return { ...this.settings };
  }

  set(changes: Partial<SoundSettings>): void {
    this.settings = { ...this.settings, ...changes };
    saveSettings(this.settings);
    this.applyVolumes();
    for (const l of this.listeners) l(this.current);
  }

  onChange(listener: (s: SoundSettings) => void): void {
    this.listeners.add(listener);
  }

  /** Where the player is (each frame), and whether they're out on the street. */
  setListener(ear: Place, outdoors: boolean): void {
    this.ear = ear;
    if (outdoors !== this.outdoors && this.murmur && this.ctx)
      this.murmur.gain.setTargetAtTime(outdoors ? 0.25 : 1, this.ctx.currentTime, 1.2);
    this.outdoors = outdoors;
    this.maybeJingle();
  }

  play(name: SoundName, options: PlayOptions = {}): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.settings.muted) return;
    const loud = distanceGain(options.at, this.ear);
    if (loud < 0.02) return;
    const out = ctx.createGain();
    out.gain.value = loud;
    out.connect(this.effects);
    const t = ctx.currentTime + 0.01;
    switch (name) {
      case 'chip':
        this.clink(out, t, 1);
        break;
      case 'chips':
        for (let i = 0; i < 7; i++) this.clink(out, t + i * 0.045 + Math.random() * 0.03, 0.7);
        break;
      case 'card':
        this.hiss(out, t, 0.07, 'bandpass', 2600 + Math.random() * 600, 0.9, 0.5);
        break;
      case 'click':
        this.tone(out, t, 0.03, 'triangle', 1300, 1100, 0.08);
        break;
      case 'rouletteSpin':
        this.roulette(out, t, (options.duration ?? 4500) / 1000);
        break;
      case 'reels':
        this.reels(
          out,
          t,
          (options.stops ?? [900, 1250, 1600]).map((ms) => ms / 1000),
        );
        break;
      case 'dice':
        this.dice(out, t, (options.duration ?? 1400) / 1000);
        break;
      case 'win':
        [523, 659, 784, 1047].forEach((f, i) => this.chime(out, t + i * 0.09, f, 0.35));
        break;
      case 'bigWin':
        [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) =>
          this.chime(out, t + i * 0.1, f, 0.4),
        );
        for (let i = 0; i < 14; i++) this.clink(out, t + 0.3 + i * 0.05, 0.6);
        break;
      case 'register':
        this.hiss(out, t, 0.05, 'highpass', 3000, 0.7, 0.4);
        this.chime(out, t + 0.05, 1568, 0.4);
        this.chime(out, t + 0.12, 2093, 0.45);
        break;
      case 'pour':
        this.hiss(out, t, 0.9, 'bandpass', 900, 2, 0.25);
        break;
      case 'sip':
        this.tone(out, t, 0.12, 'sine', 280, 420, 0.25);
        this.tone(out, t + 0.16, 0.1, 'sine', 300, 460, 0.2);
        break;
      case 'tv':
        this.tone(out, t, 0.02, 'square', 900, 900, 0.1);
        this.hiss(out, t + 0.02, 0.18, 'highpass', 1500, 0.5, 0.18);
        break;
    }
  }

  // ------------------------------------------------------------ setup

  private start(): void {
    if (this.ctx || typeof AudioContext === 'undefined') return;
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);
    this.effects = ctx.createGain();
    this.effects.connect(this.master);
    this.ambience = ctx.createGain();
    this.ambience.connect(this.master);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.applyVolumes();
    this.startMurmur();
  }

  private applyVolumes(): void {
    if (!this.ctx) return;
    const s = this.settings;
    const now = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(s.muted ? 0 : s.master, now, 0.05);
    this.effects.gain.setTargetAtTime(s.effects, now, 0.05);
    this.ambience.gain.setTargetAtTime(s.ambience * 0.5, now, 0.05);
  }

  /** A crowd-like murmur: looped noise through a voice-range filter, swelling slowly. */
  private startMurmur(): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 420;
    band.Q.value = 0.8;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 900;
    const swell = ctx.createGain();
    swell.gain.value = 0.35;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.13;
    const depth = ctx.createGain();
    depth.gain.value = 0.12;
    lfo.connect(depth).connect(swell.gain);
    this.murmur = ctx.createGain();
    src.connect(band).connect(low).connect(swell).connect(this.murmur).connect(this.ambience);
    src.start();
    lfo.start();
  }

  /** Now and then, a slot machine pays out somewhere across the room. */
  private maybeJingle(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.outdoors) return;
    const first = this.nextJingle === 0;
    if (ctx.currentTime < this.nextJingle) return;
    this.nextJingle = ctx.currentTime + 7 + Math.random() * 12;
    if (first) return; // not right as the game starts
    const out = ctx.createGain();
    out.gain.value = 0.18;
    out.connect(this.ambience);
    const base = [523, 587, 659, 784][Math.floor(Math.random() * 4)]!;
    [1, 1.25, 1.5, 2].forEach((m, i) => this.chime(out, ctx.currentTime + i * 0.08, base * m, 0.3));
  }

  // ------------------------------------------------------------ building blocks

  private env(g: GainNode, t: number, peak: number, attack: number, decay: number): void {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  private tone(
    out: AudioNode,
    t: number,
    dur: number,
    type: OscillatorType,
    from: number,
    to: number,
    peak: number,
  ): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    this.env(g, t, peak, 0.005, dur);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  private hiss(
    out: AudioNode,
    t: number,
    dur: number,
    type: BiquadFilterType,
    freq: number,
    q: number,
    peak: number,
  ): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const g = ctx.createGain();
    this.env(g, t, peak, 0.004, dur);
    src.connect(filter).connect(g).connect(out);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  /** Two clay chips touching. */
  private clink(out: AudioNode, t: number, peak: number): void {
    const f = 2900 + Math.random() * 900;
    this.tone(out, t, 0.06, 'triangle', f, f * 0.97, 0.18 * peak);
    this.tone(out, t + 0.004, 0.05, 'sine', f * 1.38, f * 1.36, 0.1 * peak);
    this.hiss(out, t, 0.02, 'highpass', 5000, 0.7, 0.15 * peak);
  }

  /** A bell-like note (wins, the register, distant jackpots). */
  private chime(out: AudioNode, t: number, f: number, peak: number): void {
    this.tone(out, t, 0.5, 'sine', f, f, 0.22 * peak);
    this.tone(out, t, 0.25, 'triangle', f * 2, f * 2, 0.08 * peak);
  }

  /** A hard little knock: dice, the roulette ball, reel stops. */
  private clack(out: AudioNode, t: number, peak: number, pitch = 1800): void {
    this.tone(out, t, 0.025, 'square', pitch, pitch * 0.8, 0.06 * peak);
    this.hiss(out, t, 0.03, 'bandpass', pitch * 1.6, 1.5, 0.35 * peak);
  }

  /** The ball runs around the wheel, slows, then rattles into a pocket. */
  private roulette(out: AudioNode, t: number, dur: number): void {
    // The rolling ball: a filtered rumble fading as it slows
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 3;
    filter.frequency.setValueAtTime(1400, t);
    filter.frequency.exponentialRampToValueAtTime(500, t + dur * 0.8);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22, t + 0.2);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.8);
    src.connect(filter).connect(g).connect(out);
    src.start(t);
    src.stop(t + dur);
    // Then the ball clatters over the frets and drops in
    let at = t + dur * 0.62;
    let gap = 0.05;
    while (at < t + dur) {
      this.clack(out, at, 0.5, 2200 + Math.random() * 600);
      at += gap;
      gap *= 1.35;
    }
  }

  /** The lever, the reels whirring, and a thunk as each one stops. */
  private reels(out: AudioNode, t: number, stops: number[]): void {
    const ctx = this.ctx!;
    this.clack(out, t, 0.8, 500);
    const end = t + Math.max(...stops);
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 70;
    const trem = ctx.createOscillator();
    trem.frequency.value = 22;
    const tremDepth = ctx.createGain();
    tremDepth.gain.value = 0.04;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 600;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.07, t + 0.1);
    g.gain.setValueAtTime(0.07, end - 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    trem.connect(tremDepth).connect(g.gain);
    osc.connect(filter).connect(g).connect(out);
    osc.start(t);
    trem.start(t);
    osc.stop(end + 0.05);
    trem.stop(end + 0.05);
    for (const s of stops) {
      this.tone(out, t + s, 0.09, 'sine', 160, 70, 0.35);
      this.clack(out, t + s, 0.6, 900);
    }
  }

  /** Shaken in the hand, then thrown: bounces getting closer together. */
  private dice(out: AudioNode, t: number, dur: number): void {
    for (let i = 0; i < 6; i++) this.clack(out, t + i * 0.05 + Math.random() * 0.02, 0.35, 1500);
    let at = t + 0.35;
    let gap = 0.22;
    while (at < t + dur) {
      // Two dice: two knocks a hair apart.
      this.clack(out, at, 0.8, 1700 + Math.random() * 300);
      this.clack(out, at + 0.02 + Math.random() * 0.03, 0.6, 1600 + Math.random() * 300);
      at += gap;
      gap *= 0.72;
      if (gap < 0.03) break;
    }
  }
}

/** The one sound engine for the game. */
export const sound = new SoundEngine();
