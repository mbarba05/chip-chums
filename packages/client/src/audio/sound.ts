/**
 * The game's sounds, made on the fly with the Web Audio API (no sound files):
 * chips, cards, the roulette ball, slot reels, dice, wins, the cashier's
 * register, drinks, TV clicks, button clicks and emotes; and the background:
 * lounge music, the crowd, the street outside and the nearest TV (see
 * ambience.ts).
 *
 * Sounds at a place (a table across the room) get quieter with distance from
 * the player. Browsers only allow audio after the player has clicked or typed,
 * so nothing plays until then. Volumes come from the settings panel and are
 * saved on this device.
 */
import { Crowd, LoungeMusic, Street, TvSpeaker } from './ambience';
import {
  distanceGain,
  loadSettings,
  saveSettings,
  type Place,
  type SoundSettings,
  type TvAudio,
  tvGain,
} from './soundLogic';
import { glide, noiseBurst, syllable } from './voices';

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
  | 'chomp'
  | 'crash'
  | 'skid'
  | 'tv'
  // Around a table
  | 'knock'
  | 'fold'
  | 'push'
  | 'shuffle'
  | 'bell'
  | 'countdown'
  | 'wheel'
  | 'plinko'
  | 'go'
  | 'hooves'
  | 'yourTurn'
  // Cars
  | 'honk'
  | 'alarm'
  | 'alert'
  | 'pinSet'
  | 'pinMiss'
  | 'spark'
  | 'carStart'
  | 'door'
  | 'engineStart'
  // Emotes
  | 'wave'
  | 'cheer'
  | 'laugh'
  | 'cry'
  | 'angry'
  | 'heart'
  | 'love'
  | 'slap'
  | 'thud'
  | 'splash'
  | 'stroke'
  | 'whoosh'
  | 'shot'
  | 'pop'
  | 'splat';

export interface PlayOptions {
  /** Where it happens (quieter with distance); omit for your own sounds. */
  at?: Place | undefined;
  /** For timed sounds: how long the spin or roll lasts, in ms. */
  duration?: number;
  /** For the prize wheel: when the pointer clicks over each peg, in ms. */
  ticks?: readonly number[];
  /** For reels: when each reel stops, in ms. */
  stops?: readonly number[];
  /** For voices (emotes): 1 is a middling voice; higher is squeakier. */
  pitch?: number;
}

/** A sound bus that can be muffled (heard through a wall) and turned down. */
interface Bus {
  filter: BiquadFilterNode;
  gain: GainNode;
}

/** The front doors, where the casino's sound spills out onto the street. */
const FRONT_DOORS = { x: 0, z: 15 };

class SoundEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private effects!: GainNode;
  private ambience!: GainNode;
  private noise!: AudioBuffer;
  private musicLevel!: GainNode;
  private music!: Bus;
  private crowd!: Bus;
  private street!: Bus;
  private tvBus!: Bus;
  private layers: Array<{ schedule(until: number): void }> = [];
  private tvSpeaker: TvSpeaker | null = null;
  private tv: { at: Place; kind: TvAudio; home?: boolean } | null = null;
  private settings: SoundSettings = loadSettings();
  private ear: Place = { x: 0, z: 0, level: 0 };
  private outdoors = false;
  /** Seated at a table: the room steps back so the game is easy to hear. */
  private seated = false;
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
    this.outdoors = outdoors;
    this.maybeJingle();
  }

  /** Sitting down at (or getting up from) a table. */
  setSeated(seated: boolean): void {
    if (seated === this.seated) return;
    this.seated = seated;
    if (this.ctx) this.mix(false);
  }

  /** The nearest TV in earshot and what it sounds like (null: none). `home`: it's in a house. */
  setTv(tv: { at: Place; kind: TvAudio; home?: boolean } | null): void {
    this.tv = tv;
    this.tvSpeaker?.setKind(tv?.kind ?? null);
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
        // A card sliding off the shoe, then landing on the felt.
        this.hiss(out, t, 0.09, 'bandpass', 2400 + Math.random() * 600, 0.7, 0.9);
        this.hiss(out, t + 0.08, 0.03, 'lowpass', 900, 0.6, 0.7);
        break;
      case 'knock': // Two knuckle raps on the felt
        for (const dt of [0, 0.11]) {
          this.tone(out, t + dt, 0.07, 'sine', 180, 90, 0.5);
          this.hiss(out, t + dt, 0.025, 'lowpass', 700, 0.5, 0.5);
        }
        break;
      case 'fold': // Cards tossed in, face down
        this.hiss(out, t, 0.14, 'bandpass', 1800, 0.6, 0.6);
        this.hiss(out, t + 0.12, 0.04, 'lowpass', 800, 0.6, 0.5);
        break;
      case 'push': // The dealer sweeps a pile of chips across the felt
        this.hiss(out, t, 0.45, 'bandpass', 1400, 0.5, 0.35);
        for (let i = 0; i < 10; i++)
          this.clink(out, t + 0.15 + i * 0.035 + Math.random() * 0.03, 0.6);
        break;
      case 'shuffle': // A riffle, then the bridge
        for (let i = 0; i < 16; i++)
          this.hiss(out, t + i * 0.028, 0.02, 'bandpass', 3000 + Math.random() * 800, 0.8, 0.5);
        this.hiss(out, t + 0.55, 0.22, 'bandpass', 2200, 0.7, 0.45);
        break;
      case 'bell': // The croupier's little brass bell: "place your bets"
        for (const dt of [0, 0.16]) {
          this.tone(out, t + dt, 0.6, 'sine', 2093, 2093, 0.12);
          this.tone(out, t + dt, 0.35, 'sine', 5230, 5230, 0.04);
        }
        break;
      case 'countdown': // A start light coming on: a short beep
        this.tone(out, t, 0.25, 'square', 660, 660, 0.08);
        break;
      case 'go': // Green light: a longer, higher beep
        this.tone(out, t, 0.7, 'square', 1320, 1320, 0.09);
        break;
      case 'hooves': // Three quick thuds of a stride, on dirt
        for (const [i, late] of [0, 0.055, 0.12].entries()) {
          const at = t + late + Math.random() * 0.015;
          this.tone(out, at, 0.07, 'sine', 120 - i * 8, 55, 0.3);
          this.hiss(out, at, 0.05, 'lowpass', 520, 0.7, 0.22);
        }
        break;
      case 'yourTurn': // A soft two-note chime
        this.chime(out, t, 880, 0.5);
        this.chime(out, t + 0.12, 1318, 0.5);
        break;
      case 'click':
        this.tone(out, t, 0.03, 'triangle', 1300, 1100, 0.08);
        break;
      case 'wheel': // The pointer's leather flap clicking over the pegs as the wheel slows
        for (const ms of options.ticks ?? []) this.clack(out, t + ms / 1000, 0.45, 1300);
        break;
      case 'plinko': // A chip tinking off each peg, higher and lighter than the wheel's flap
        (options.ticks ?? []).forEach((ms, i) =>
          this.clack(out, t + ms / 1000, 0.22, 2200 + (i % 3) * 260),
        );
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
      case 'love': // A little music box tune
        [784, 988, 1175, 1568, 1319, 1175, 988, 1175, 880, 1047, 1319, 1175, 988, 784].forEach(
          (f, i) => this.chime(out, t + 0.3 + i * 0.36, f, 0.3),
        );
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
      case 'chomp':
        // Three crunchy bites.
        for (let i = 0; i < 3; i++)
          this.hiss(out, t + i * 0.18, 0.07, 'bandpass', 1800 - i * 200, 1.5, 0.35);
        break;
      case 'sip':
        this.tone(out, t, 0.12, 'sine', 280, 420, 0.25);
        this.tone(out, t + 0.16, 0.1, 'sine', 300, 460, 0.2);
        break;
      case 'wave':
      case 'cheer':
      case 'laugh':
      case 'cry':
      case 'angry':
      case 'heart':
        this.emote(name, out, t, options.pitch ?? 1);
        break;
      case 'tv':
        this.tone(out, t, 0.02, 'square', 900, 900, 0.1);
        this.hiss(out, t + 0.02, 0.18, 'highpass', 1500, 0.5, 0.18);
        break;
      case 'crash': {
        // A cartoon crunch: a thump, a burst of noise, then tinkling bits.
        this.tone(out, t, 0.25, 'sine', 140, 45, 0.6);
        this.hiss(out, t, 0.35, 'lowpass', 1400, 0.8, 0.7);
        this.hiss(out, t + 0.02, 0.18, 'bandpass', 3200, 3, 0.35);
        for (let i = 0; i < 5; i++)
          this.tone(
            out,
            t + 0.12 + i * 0.06,
            0.08,
            'triangle',
            2400 + i * 330,
            2000 + i * 300,
            0.06,
          );
        break;
      }
      case 'skid': // tires letting go: a squeal that slides down
        this.hiss(out, t, 0.7, 'bandpass', 1900, 9, 0.5);
        this.tone(out, t, 0.6, 'sawtooth', 820, 560, 0.05);
        break;
      case 'honk':
        this.horn(out, t, 0.55);
        break;
      case 'slap': // a big wet crack, and a whoosh as they fly
        this.hiss(out, t, 0.05, 'highpass', 2500, 0.7, 0.9);
        this.hiss(out, t, 0.12, 'bandpass', 1200, 1.2, 0.6);
        this.tone(out, t, 0.08, 'triangle', 900, 300, 0.25);
        this.hiss(out, t + 0.08, 0.5, 'bandpass', 700, 2, 0.18);
        break;
      case 'shot': // a toy blaster: a sharp crack, a low thump and a little ricochet whine
        this.hiss(out, t, 0.06, 'highpass', 1800, 0.6, 0.8);
        this.tone(out, t, 0.12, 'square', 220, 60, 0.18);
        this.tone(out, t + 0.02, 0.18, 'sine', 1900, 900, 0.04);
        break;
      case 'pop': // a paintball marker: a puff of air and a soft thwip
        this.hiss(out, t, 0.07, 'bandpass', 2400, 1.2, 0.45);
        this.tone(out, t, 0.06, 'triangle', 520, 260, 0.14);
        break;
      case 'splat': // a paintball bursting: a wet slap
        this.hiss(out, t, 0.09, 'lowpass', 1400, 0.8, 0.55);
        this.tone(out, t, 0.07, 'sine', 300, 120, 0.2);
        break;
      case 'whoosh': // a swipe at thin air
        this.hiss(out, t, 0.25, 'bandpass', 900, 1.5, 0.3);
        break;
      case 'thud': // landing flat on your back
        this.tone(out, t, 0.25, 'sine', 120, 45, 0.6);
        this.hiss(out, t, 0.15, 'lowpass', 600, 0.7, 0.5);
        break;
      case 'splash': // into the sea: a slap, then the water coming down
        this.hiss(out, t, 0.12, 'lowpass', 1100, 0.7, 0.55);
        this.hiss(out, t + 0.06, 0.55, 'bandpass', 1900, 0.6, 0.35);
        this.tone(out, t, 0.18, 'sine', 190, 60, 0.3);
        break;
      case 'stroke': // an arm through the water
        this.hiss(out, t, 0.28, 'bandpass', 1000, 0.8, 0.1);
        break;
      case 'alarm':
        this.carAlarm(out, t, (options.duration ?? 12_000) / 1000);
        break;
      case 'alert': // another star: two stabs
        for (const dt of [0, 0.16]) this.tone(out, t + dt, 0.13, 'square', 520, 390, 0.07);
        break;
      case 'pinSet': // a pin clicks up into place
        this.clack(out, t, 1.4, 2600);
        this.tone(out, t + 0.03, 0.05, 'triangle', 1900, 2400, 0.06);
        break;
      case 'pinMiss': // the pick slips
        this.tone(out, t, 0.18, 'sawtooth', 300, 140, 0.07);
        break;
      case 'spark': // a zap from crossed wires
        this.hiss(out, t, 0.12, 'highpass', 3000, 0.7, 0.5);
        this.tone(out, t, 0.08, 'square', 2200, 600, 0.05);
        break;
      case 'carStart': // crank, crank... vroom!
        for (const dt of [0, 0.18]) this.tone(out, t + dt, 0.12, 'sawtooth', 90, 70, 0.12);
        this.tone(out, t + 0.4, 0.7, 'sawtooth', 60, 160, 0.14);
        this.hiss(out, t + 0.4, 0.6, 'lowpass', 500, 0.7, 0.4);
        break;
      case 'engineStart': // a cough, a sputter, then the engine catches: vroom
        this.tone(out, t, 0.12, 'sawtooth', 60, 50, 0.12);
        this.tone(out, t + 0.2, 0.12, 'sawtooth', 65, 55, 0.12);
        this.tone(out, t + 0.42, 0.7, 'sawtooth', 55, 140, 0.16);
        this.hiss(out, t + 0.42, 0.6, 'lowpass', 400, 0.7, 0.25);
        break;
      case 'door': // a car door shutting
        this.tone(out, t, 0.12, 'sine', 140, 60, 0.3);
        this.hiss(out, t, 0.06, 'lowpass', 900, 0.7, 0.35);
        break;
    }
  }

  private engine: { osc: OscillatorNode; sub: OscillatorNode; gain: GainNode } | null = null;

  /**
   * Your car's engine while you drive: a low buzz that rises with speed.
   * Null turns it off.
   */
  setEngine(speed: number | null, top = 18): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    if (speed === null || this.settings.muted) {
      if (this.engine) {
        const e = this.engine;
        e.gain.gain.setTargetAtTime(0, now, 0.15);
        setTimeout(() => {
          e.osc.stop();
          e.sub.stop();
        }, 800);
        this.engine = null;
      }
      return;
    }
    if (!this.engine) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      const sub = ctx.createOscillator();
      sub.type = 'square';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      osc.connect(filter);
      sub.connect(filter);
      filter.connect(gain).connect(this.effects);
      osc.start();
      sub.start();
      this.engine = { osc, sub, gain };
    }
    const rev = Math.min(1.2, Math.abs(speed) / top);
    const hz = 38 + rev * 70;
    this.engine.osc.frequency.setTargetAtTime(hz, now, 0.08);
    this.engine.sub.frequency.setTargetAtTime(hz / 2, now, 0.08);
    this.engine.gain.gain.setTargetAtTime(0.05 + rev * 0.05, now, 0.1);
  }

  private siren: { osc: OscillatorNode; sweep: OscillatorNode; gain: GainNode } | null = null;
  /** Police sirens, from wherever they are: one wail, as loud as the nearest. Empty: quiet. */
  setSiren(cars: ReadonlyArray<{ x: number; z: number }>): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const loud = this.settings.muted
      ? 0
      : Math.max(0, ...cars.map((c) => distanceGain({ ...c, level: 0 }, this.ear)));
    if (!this.siren) {
      if (!loud) return;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 950;
      // Up and down, over and over.
      const sweep = ctx.createOscillator();
      sweep.type = 'triangle';
      sweep.frequency.value = 0.42;
      const depth = ctx.createGain();
      depth.gain.value = 380;
      sweep.connect(depth).connect(osc.frequency);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1200;
      filter.Q.value = 0.8;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      osc.connect(filter).connect(gain).connect(this.effects);
      osc.start();
      sweep.start();
      this.siren = { osc, sweep, gain };
    }
    this.siren.gain.gain.setTargetAtTime(loud * 0.05, now, 0.15);
    if (cars.length) return;
    // Nobody's after anyone: done with it.
    const { osc, sweep } = this.siren;
    osc.stop(now + 1);
    sweep.stop(now + 1);
    this.siren = null;
  }

  private rainfall: { filter: BiquadFilterNode; gain: GainNode } | null = null;
  /** Rain, 0 (none) to 1: a hiss out in it, a dull patter on the roof indoors. */
  setRain(much: number, out: boolean): void {
    const ctx = this.ctx;
    if (!ctx || (!this.rainfall && much < 0.02)) return;
    if (!this.rainfall) {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(this.ambience);
      src.start();
      this.rainfall = { filter, gain };
    }
    const now = ctx.currentTime;
    this.rainfall.gain.gain.setTargetAtTime(much * (out ? 0.16 : 0.07), now, 0.4);
    this.rainfall.filter.frequency.setTargetAtTime(out ? 5200 : 500, now, 0.3);
  }

  /** Thunder from `far` meters off: a crack if it's near, a long low rumble if it isn't. */
  thunder(far: number, out: boolean): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const near = Math.max(0, 1 - far / 1500);
    const loud = (0.35 + 0.65 * near) * (out ? 1 : 0.45);
    const t = ctx.currentTime;
    if (near > 0.5 && out) this.hiss(this.ambience, t, 0.35, 'lowpass', 2400, 0.7, 0.5 * near);
    for (const [after, dur, peak] of [
      [0, 1.4, 0.9],
      [0.5, 1.8, 0.6],
      [1.3, 2, 0.35],
    ] as const)
      this.hiss(this.ambience, t + after, dur, 'lowpass', 90 + 160 * near, 0.6, peak * loud);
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
    this.musicLevel = ctx.createGain();
    this.musicLevel.connect(this.master);
    const bus = (into: AudioNode): Bus => {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 20000;
      const gain = ctx.createGain();
      filter.connect(gain).connect(into);
      return { filter, gain };
    };
    this.music = bus(this.musicLevel);
    this.crowd = bus(this.ambience);
    this.street = bus(this.ambience);
    this.tvBus = bus(this.ambience);
    // A TV's little speaker: no deep bass.
    const speaker = ctx.createBiquadFilter();
    speaker.type = 'highpass';
    speaker.frequency.value = 180;
    speaker.connect(this.tvBus.filter);
    this.tvBus.gain.gain.value = 0;
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.applyVolumes();
    this.startMurmur();
    this.tvSpeaker = new TvSpeaker(ctx, this.noise, speaker);
    this.tvSpeaker.setKind(this.tv?.kind ?? null);
    this.layers = [
      new LoungeMusic(ctx, this.noise, this.music.filter),
      new Crowd(ctx, this.noise, this.crowd.filter),
      new Street(ctx, this.noise, this.street.filter),
      this.tvSpeaker,
    ];
    this.mix(true);
    // Schedule the background a little ahead, several times a second.
    setInterval(() => {
      if (ctx.state !== 'running') return;
      this.mix(false);
      const until = ctx.currentTime + 0.6;
      for (const layer of this.layers) layer.schedule(until);
    }, 150);
  }

  /**
   * Balance the background for where you are. Inside: the music and crowd
   * full, the street faint through the walls. Outside: the street full, and
   * the casino muffled, fading as you walk away from the doors. The nearest
   * TV is as loud as it is close.
   */
  private mix(instant: boolean): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const ramp = instant ? 0.01 : 0.6;
    const set = (b: Bus, gain: number, cutoff: number) => {
      b.gain.gain.setTargetAtTime(gain, now, ramp);
      b.filter.frequency.setTargetAtTime(cutoff, now, ramp);
    };
    const fromDoors = Math.hypot(this.ear.x - FRONT_DOORS.x, this.ear.z - FRONT_DOORS.z);
    const spill = Math.max(0.05, 1 - fromDoors / 30) * 0.45;
    if (this.outdoors) {
      set(this.music, spill, 900);
      set(this.crowd, spill, 700);
      set(this.street, 1, 20000);
    }
    // TVs only carry a few steps (and never out through the walls; a house's is in there with you).
    const tv = this.tv && (this.tv.home || !this.outdoors) ? tvGain(this.tv.at, this.ear) : 0;
    if (!this.outdoors) {
      // Up close to a TV the room's music and chatter drop back, so you can follow the show.
      const room = (this.seated ? 0.45 : 1) * (1 - 0.5 * tv);
      set(this.music, room, 20000);
      set(this.crowd, room, 2200);
      set(this.street, 0.12, 600);
    }
    set(this.tvBus, tv * 2.2, 6000);
  }

  /** A short cartoon voice for each emote. */
  private emote(name: SoundName, out: AudioNode, t: number, pitch: number): void {
    const ctx = this.ctx!;
    const p = (hz: number) => hz * pitch;
    switch (name) {
      case 'wave': // "Hey-o!"
        syllable(ctx, out, t, { f0: p(260), f0End: p(340), vowel: 'e', dur: 0.14, peak: 0.25 });
        syllable(ctx, out, t + 0.17, {
          f0: p(330),
          f0End: p(300),
          vowel: 'o',
          dur: 0.2,
          peak: 0.22,
        });
        break;
      case 'cheer': // "Woo-hoo!" and a party popper
        syllable(ctx, out, t, { f0: p(300), f0End: p(420), vowel: 'u', dur: 0.2, peak: 0.25 });
        syllable(ctx, out, t + 0.24, {
          f0: p(380),
          f0End: p(560),
          vowel: 'u',
          dur: 0.32,
          peak: 0.25,
        });
        noiseBurst(ctx, this.noise, out, t + 0.05, {
          dur: 0.12,
          type: 'highpass',
          freq: 2500,
          peak: 0.25,
        });
        [0, 4, 7, 12].forEach((n, i) => {
          const f = 1046 * 2 ** (n / 12);
          glide(ctx, out, t + 0.2 + i * 0.07, {
            type: 'sine',
            from: f,
            to: f,
            dur: 0.25,
            peak: 0.06,
          });
        });
        break;
      case 'laugh': // "Ha-ha-ha-ha!"
        for (let i = 0; i < 5; i++)
          syllable(ctx, out, t + i * 0.13, {
            f0: p(300 - i * 18),
            vowel: 'a',
            dur: 0.08,
            peak: 0.25,
          });
        break;
      case 'cry': // "Waaah" with a wobble, then a sniff
        syllable(ctx, out, t, {
          f0: p(380),
          f0End: p(250),
          vowel: 'a',
          dur: 0.75,
          peak: 0.22,
          vibrato: 0.04,
        });
        noiseBurst(ctx, this.noise, out, t + 0.95, {
          dur: 0.12,
          type: 'bandpass',
          freq: 3000,
          peak: 0.12,
          attack: 0.04,
        });
        break;
      case 'angry': // A grumbly "Grrr... hmph!"
        syllable(ctx, out, t, {
          f0: p(95),
          f0End: p(85),
          vowel: 'uh',
          dur: 0.55,
          peak: 0.3,
          vibrato: 0.12,
        });
        syllable(ctx, out, t + 0.65, {
          f0: p(160),
          f0End: p(110),
          vowel: 'u',
          dur: 0.12,
          peak: 0.25,
        });
        break;
      case 'heart': // "Awww" and a twinkle
        syllable(ctx, out, t, {
          f0: p(330),
          f0End: p(240),
          vowel: 'a',
          dur: 0.6,
          peak: 0.2,
          vibrato: 0.015,
        });
        for (const [i, f] of [1568, 2093].entries())
          glide(ctx, out, t + 0.15 + i * 0.12, {
            type: 'sine',
            from: f,
            to: f,
            dur: 0.4,
            peak: 0.05,
          });
        break;
      default:
        break;
    }
  }

  private applyVolumes(): void {
    if (!this.ctx) return;
    const s = this.settings;
    const now = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(s.muted ? 0 : s.master, now, 0.05);
    this.effects.gain.setTargetAtTime(s.effects, now, 0.05);
    this.ambience.gain.setTargetAtTime(s.ambience * 0.5, now, 0.05);
    this.musicLevel.gain.setTargetAtTime(s.music * 0.6, now, 0.05);
  }

  /** A soft bed of room noise under the crowd's voices, swelling slowly. */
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
    swell.gain.value = 0.12;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.13;
    const depth = ctx.createGain();
    depth.gain.value = 0.12;
    lfo.connect(depth).connect(swell.gain);
    src.connect(band).connect(low).connect(swell).connect(this.crowd.filter);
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
    out.connect(this.crowd.filter);
    const base = [523, 587, 659, 784][Math.floor(Math.random() * 4)]!;
    [1, 1.25, 1.5, 2].forEach((m, i) => this.chime(out, ctx.currentTime + i * 0.08, base * m, 0.3));
  }

  // ------------------------------------------------------------ building blocks

  private env(g: GainNode, t: number, peak: number, attack: number, decay: number): void {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  /**
   * A tone held steady (no fade-out) and shaped by a band-pass filter, like a speaker
   * or a horn's trumpet: for sounds that blare rather than ring.
   */
  private held(
    out: AudioNode,
    t: number,
    dur: number,
    type: OscillatorType,
    from: number,
    to: number,
    peak: number,
    band = 1500,
  ): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.linearRampToValueAtTime(to, t + dur);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = band;
    filter.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.012);
    g.gain.setValueAtTime(peak, t + Math.max(0.012, dur - 0.03));
    g.gain.linearRampToValueAtTime(0, t + dur);
    osc.connect(filter).connect(g).connect(out);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  /**
   * A car horn: two brassy notes a third apart blaring together (the way real horns
   * pair a high and a low one), with a little sag in pitch as it catches.
   */
  /**
   * Lean on the horn: it blares until the returned function is called (a quick tap, a
   * quick toot). Stops by itself after `limit` seconds, in case the let-go never comes.
   */
  hornHeld(options: PlayOptions = {}, limit = 20): () => void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.settings.muted) return () => {};
    const loud = distanceGain(options.at, this.ear);
    if (loud < 0.02) return () => {};
    const out = ctx.createGain();
    out.gain.value = loud;
    out.connect(this.effects);
    const t = ctx.currentTime + 0.005;
    const oscs: OscillatorNode[] = [];
    const voice = (type: OscillatorType, f: number, peak: number, band: number, rise: number) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(f * rise, t);
      osc.frequency.linearRampToValueAtTime(f, t + 0.04);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = band;
      filter.Q.value = 0.7;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.012);
      osc.connect(filter).connect(g).connect(out);
      osc.start(t);
      oscs.push(osc);
    };
    for (const f of [392, 494]) {
      voice('sawtooth', f, 0.07, 1100, 0.94);
      // A buzzy edge, as the horn's diaphragm rattles.
      voice('square', f * 2, 0.012, 2400, 1);
    }
    let done = false;
    const stop = () => {
      if (done) return;
      done = true;
      // At least a short toot, then a quick fall away.
      const at = Math.max(ctx.currentTime, t + 0.08);
      out.gain.setValueAtTime(loud, at);
      out.gain.linearRampToValueAtTime(0, at + 0.04);
      for (const o of oscs) o.stop(at + 0.06);
      window.clearTimeout(timer);
    };
    const timer = window.setTimeout(stop, limit * 1000);
    return stop;
  }

  private horn(out: AudioNode, t: number, dur: number): void {
    for (const f of [392, 494]) {
      this.held(out, t, 0.04, 'sawtooth', f * 0.94, f, 0.07, 1100);
      this.held(out, t + 0.04, dur - 0.04, 'sawtooth', f, f * 0.995, 0.07, 1100);
      // A buzzy edge, as the horn's diaphragm rattles.
      this.held(out, t, dur, 'square', f * 2, f * 2, 0.012, 2400);
    }
  }

  /**
   * A car alarm, cycling through the sounds a real one does, loud and relentless:
   * rising whoops, a fast chirp with the horn blasting, a hi–lo warble, then a slow
   * siren, round and round for `seconds`.
   */
  private carAlarm(out: AudioNode, t: number, seconds: number): void {
    const end = t + seconds;
    let at = t;
    const peak = 0.06;
    while (at < end) {
      // Whoop, whoop, whoop, whoop.
      for (let i = 0; i < 4 && at < end; i++, at += 0.42)
        this.held(out, at, 0.38, 'sawtooth', 550, 1650, peak, 1400);
      // Chirps, with the horn on every other one.
      for (let i = 0; i < 8 && at < end; i++, at += 0.16) {
        this.held(out, at, 0.08, 'square', 2300, 2300, peak * 0.8, 2300);
        if (i % 2 === 0) this.horn(out, at, 0.12);
      }
      // Hi–lo warble.
      for (let i = 0; i < 14 && at < end; i++, at += 0.11)
        this.held(out, at, 0.1, 'square', i % 2 ? 1050 : 1600, i % 2 ? 1050 : 1600, peak, 1400);
      // A slow siren, up and down twice.
      for (let i = 0; i < 2 && at < end; i++, at += 1.1) {
        this.held(out, at, 0.55, 'sawtooth', 800, 1500, peak, 1300);
        this.held(out, at + 0.55, 0.55, 'sawtooth', 1500, 800, peak, 1300);
      }
    }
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

  /**
   * A slot machine: the lever's ka-chunk, the reels ticking over (thinning out as each one
   * lands), a little twinkle while they spin, and each stop a thunk with a bell, higher
   * reel by reel, so three stops climb like a tune.
   */
  private reels(out: AudioNode, t: number, stops: number[]): void {
    // The lever: down with a clunk, back with a softer one.
    this.tone(out, t, 0.12, 'triangle', 260, 90, 0.3);
    this.clack(out, t, 0.7, 420);
    this.clack(out, t + 0.16, 0.4, 650);
    const start = t + 0.2;
    const end = t + Math.max(...stops);
    // The reels ticking past, softer as fewer are still turning.
    for (let at = start; at < end; at += 0.055) {
      const spinning = stops.filter((s) => t + s > at).length;
      if (spinning > 0) this.clack(out, at, 0.12 + 0.08 * spinning, 2300 + Math.random() * 500);
    }
    // The twinkle: a soft arpeggio round the machine's lights.
    const notes = [1047, 1319, 1568, 2093, 1568, 1319];
    for (let at = start, i = 0; at < end - 0.05; at += 0.11, i++)
      this.tone(out, at, 0.1, 'sine', notes[i % notes.length]!, notes[i % notes.length]!, 0.045);
    // Each reel lands: a thunk and a bell (G, B, D up the scale).
    const bells = [784, 988, 1175];
    stops.forEach((s, i) => {
      this.tone(out, t + s, 0.12, 'sine', 190, 75, 0.4);
      this.clack(out, t + s, 0.5, 700);
      this.chime(out, t + s + 0.01, bells[i % bells.length]!, 0.5);
    });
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
