/**
 * The background layers, each scheduled a little ahead of time by the sound
 * engine's ticker (`schedule(until)` fills in everything up to `until`):
 *
 * - LoungeMusic: soft lounge jazz (electric piano, walking bass, brushes and a
 *   vibraphone noodling over the top), endlessly through a ii–V–I turnaround.
 * - Crowd: a room of critters talking at once, the odd laugh, and chips
 *   clattering somewhere.
 * - Street: cars driving past (and the odd horn), people walking by, crickets
 *   and a breeze.
 * - TvSpeaker: the nearest TV, sounding like whatever it's showing.
 */
import { midiHz, musicBar, type TvAudio } from './soundLogic';
import { between, glide, noiseBurst, phrase, pick, syllable } from './voices';

interface Layer {
  schedule(until: number): void;
}

// ------------------------------------------------------------------ music

const BPM = 88;
const BEAT = 60 / BPM;
/** Swung eighths: the "and" lands two thirds of the way through the beat. */
const SWING = BEAT * (2 / 3);

export class LoungeMusic implements Layer {
  private next = 0;
  private beat = 0;

  constructor(
    private readonly ctx: AudioContext,
    private readonly noise: AudioBuffer,
    private readonly out: AudioNode,
  ) {}

  schedule(until: number): void {
    this.next = Math.max(this.next, this.ctx.currentTime + 0.05);
    while (this.next < until) {
      this.playBeat(this.next, this.beat);
      this.next += BEAT;
      this.beat++;
    }
  }

  private playBeat(t: number, n: number): void {
    const bar = Math.floor(n / 4);
    const beat = n % 4;
    const { chord, bass } = musicBar(bar);
    // Walking bass, a quarter note a beat
    this.bass(t, midiHz(bass[beat]!));
    // Keys: the chord on beat 1, and pushed on the "and" of 2
    if (beat === 0) this.keys(t, chord.slice(1), 0.05);
    if (beat === 1 && Math.random() < 0.7) this.keys(t + SWING, chord.slice(1), 0.035);
    // Brushes on 2 and 4, a ride cymbal pattern over the top
    if (beat % 2 === 1)
      noiseBurst(this.ctx, this.noise, this.out, t, {
        dur: 0.16,
        type: 'bandpass',
        freq: 4500,
        q: 0.6,
        peak: 0.045,
        attack: 0.02,
      });
    this.ride(t, 0.022);
    if (beat % 2 === 0) this.ride(t + SWING, 0.014);
    // A vibraphone wandering over the chord, sometimes resting
    if (Math.random() < 0.55) this.vibes(t, midiHz(pick(chord.slice(1)) + 12));
    if (Math.random() < 0.35) this.vibes(t + SWING, midiHz(pick(chord.slice(1)) + 12));
  }

  private bass(t: number, f: number): void {
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = f;
    const low = this.ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 500;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.32, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + BEAT * 0.95);
    osc.connect(low).connect(g).connect(this.out);
    osc.start(t);
    osc.stop(t + BEAT);
  }

  /** Electric piano: a sine with a soft bell partial, slowly fading. */
  private keys(t: number, notes: readonly number[], peak: number): void {
    for (const note of notes) {
      const f = midiHz(note);
      glide(this.ctx, this.out, t, { type: 'sine', from: f, to: f, dur: 1.6, peak, attack: 0.01 });
      glide(this.ctx, this.out, t, {
        type: 'sine',
        from: f * 2,
        to: f * 2,
        dur: 0.4,
        peak: peak * 0.25,
      });
    }
  }

  private ride(t: number, peak: number): void {
    noiseBurst(this.ctx, this.noise, this.out, t, {
      dur: 0.09,
      type: 'highpass',
      freq: 7500,
      peak,
    });
  }

  private vibes(t: number, f: number): void {
    glide(this.ctx, this.out, t, { type: 'sine', from: f, to: f, dur: 0.9, peak: 0.04 });
    glide(this.ctx, this.out, t, { type: 'sine', from: f * 4, to: f * 4, dur: 0.12, peak: 0.008 });
  }
}

// ------------------------------------------------------------------ the crowd

interface Talker {
  pitch: number;
  next: number;
  /** Where they are in the room: off to one side and a little muffled by distance. */
  out: AudioNode;
}

export class Crowd implements Layer {
  private readonly talkers: Talker[];
  private nextExtra = 0;

  constructor(
    private readonly ctx: AudioContext,
    private readonly noise: AudioBuffer,
    private readonly out: AudioNode,
    voices = 7,
  ) {
    // Low and high voices around the room, everyone starting at a different moment.
    this.talkers = Array.from({ length: voices }, (_, i) => {
      const pan = ctx.createStereoPanner();
      pan.pan.value = between(-0.8, 0.8);
      const far = ctx.createBiquadFilter();
      far.type = 'lowpass';
      far.frequency.value = between(1600, 3200);
      far.connect(pan).connect(out);
      return {
        pitch: i % 2 ? between(180, 240) : between(100, 140),
        next: ctx.currentTime + between(0, 2),
        out: far,
      };
    });
    this.murmur();
  }

  /**
   * The blur of everyone else in the room talking: noise shaped like voices
   * (the band speech sits in), swelling and dipping at the pace of syllables.
   */
  private murmur(): void {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const level = ctx.createGain();
    level.gain.value = 0.012 * Math.min(1, this.talkers.length / 5);
    for (const [freq, q, rate] of [
      [450, 1.2, 3.1],
      [1100, 1.4, 4.3],
      [2300, 1.8, 3.7],
    ] as const) {
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = freq;
      band.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = 0.6;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = rate;
      const depth = ctx.createGain();
      depth.gain.value = 0.4;
      lfo.connect(depth).connect(g.gain);
      lfo.start();
      src.connect(band).connect(g).connect(level);
    }
    level.connect(this.out);
    src.start();
  }

  schedule(until: number): void {
    const now = this.ctx.currentTime;
    for (const v of this.talkers) {
      v.next = Math.max(v.next, now + 0.05);
      while (v.next < until) {
        // A sentence or two, then they listen for a while.
        const end = phrase(this.ctx, v.out, v.next, { pitch: v.pitch, peak: 0.06 });
        v.next = end + between(0.6, 3.5);
      }
    }
    // Every so often: someone laughs, or chips clatter onto a table.
    this.nextExtra = Math.max(this.nextExtra, now + 1);
    while (this.nextExtra < until) {
      if (Math.random() < 0.5) this.laugh(this.nextExtra);
      else this.chips(this.nextExtra);
      this.nextExtra += between(2.5, 6);
    }
  }

  private laugh(t: number): void {
    const pitch = between(180, 300);
    // "Ha-ha-ha-ha", breathy and falling.
    const n = Math.floor(between(3, 6));
    for (let i = 0; i < n; i++)
      syllable(this.ctx, this.out, t + i * between(0.14, 0.18), {
        f0: pitch * (1 - i * 0.05),
        vowel: 'a',
        vowelEnd: 'uh',
        dur: 0.08,
        peak: 0.04,
        consonant: true,
      });
  }

  private chips(t: number): void {
    for (let i = 0; i < 5; i++) {
      const f = between(2600, 3600);
      glide(this.ctx, this.out, t + i * between(0.03, 0.07), {
        type: 'triangle',
        from: f,
        to: f * 0.97,
        dur: 0.05,
        peak: 0.03,
      });
    }
    noiseBurst(this.ctx, this.noise, this.out, t, {
      dur: 0.1,
      type: 'highpass',
      freq: 5000,
      peak: 0.02,
    });
  }
}

// ------------------------------------------------------------------ the street

export class Street implements Layer {
  private nextCar = 0;
  private nextCricket = 0;
  private readonly people: Crowd;

  constructor(
    private readonly ctx: AudioContext,
    private readonly noise: AudioBuffer,
    private readonly out: AudioNode,
  ) {
    this.people = new Crowd(ctx, noise, out, 2);
    this.breeze();
  }

  schedule(until: number): void {
    const now = this.ctx.currentTime;
    this.nextCar = Math.max(this.nextCar, now + 0.5);
    while (this.nextCar < until) {
      this.carPassing(this.nextCar);
      this.nextCar += between(4, 11);
    }
    this.nextCricket = Math.max(this.nextCricket, now + 0.2);
    while (this.nextCricket < until) {
      this.cricket(this.nextCricket);
      this.nextCricket += between(0.5, 1.6);
    }
    this.people.schedule(until);
  }

  /** An engine and tyre noise that swells, pans across, drops in pitch as it passes, and fades. */
  private carPassing(t: number): void {
    const ctx = this.ctx;
    const dur = between(3, 4.5);
    const pan = ctx.createStereoPanner();
    const dir = Math.random() < 0.5 ? -1 : 1;
    pan.pan.setValueAtTime(-0.9 * dir, t);
    pan.pan.linearRampToValueAtTime(0.9 * dir, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + dur / 2);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(pan).connect(this.out);
    const engine = ctx.createOscillator();
    engine.type = 'sawtooth';
    const f = between(48, 75);
    engine.frequency.setValueAtTime(f * 1.06, t);
    engine.frequency.linearRampToValueAtTime(f * 1.06, t + dur * 0.45);
    engine.frequency.linearRampToValueAtTime(f * 0.92, t + dur * 0.6);
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 300;
    const engineLevel = ctx.createGain();
    engineLevel.gain.value = 0.5;
    engine.connect(low).connect(engineLevel).connect(g);
    engine.start(t);
    engine.stop(t + dur + 0.1);
    const tyres = ctx.createBufferSource();
    tyres.buffer = this.noise;
    tyres.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'lowpass';
    band.frequency.value = 900;
    tyres.connect(band).connect(g);
    tyres.start(t, Math.random());
    tyres.stop(t + dur + 0.1);
    // Now and then a friendly honk.
    if (Math.random() < 0.18)
      for (const hz of [392, 494])
        glide(ctx, g, t + dur / 2, { type: 'square', from: hz, to: hz, dur: 0.3, peak: 0.12 });
  }

  /** Three quick chirps. */
  private cricket(t: number): void {
    const f = between(4100, 4600);
    for (let i = 0; i < 3; i++)
      glide(this.ctx, this.out, t + i * 0.06, {
        type: 'sine',
        from: f,
        to: f,
        dur: 0.025,
        peak: 0.012,
      });
  }

  /** A soft wind that rises and falls, running the whole time. */
  private breeze(): void {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 380;
    const g = ctx.createGain();
    g.gain.value = 0.05;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.08;
    const depth = ctx.createGain();
    depth.gain.value = 0.035;
    lfo.connect(depth).connect(g.gain);
    src.connect(low).connect(g).connect(this.out);
    src.start();
    lfo.start();
  }
}

// ------------------------------------------------------------------ the TV

const TV_VOICES: Partial<Record<TvAudio, { pitch: number; pace: number }>> = {
  talk: { pitch: 125, pace: 1 },
  ad: { pitch: 210, pace: 1.35 },
  sports: { pitch: 160, pace: 1.4 },
  comedy: { pitch: 115, pace: 1.1 },
  cartoon: { pitch: 270, pace: 1.2 },
};

/** The nearest TV: a voice, a crowd, a tune or the outdoors, to match the show. */
export class TvSpeaker implements Layer {
  private kind: TvAudio | null = null;
  private nextVoice = 0;
  private nextExtra = 0;

  constructor(
    private readonly ctx: AudioContext,
    private readonly noise: AudioBuffer,
    private readonly out: AudioNode,
  ) {}

  setKind(kind: TvAudio | null): void {
    if (kind === this.kind) return;
    this.kind = kind;
    this.nextVoice = this.nextExtra = this.ctx.currentTime + 0.1;
  }

  schedule(until: number): void {
    const kind = this.kind;
    if (!kind) return;
    const voice = TV_VOICES[kind];
    if (voice) {
      while (this.nextVoice < until) {
        const end = phrase(this.ctx, this.out, this.nextVoice, { ...voice, peak: 0.07 });
        this.nextVoice = end + between(0.15, kind === 'comedy' ? 1.4 : 0.6);
      }
    }
    while (this.nextExtra < until) this.nextExtra = this.extra(kind, this.nextExtra);
  }

  /** The show's other sounds; returns when the next one is due. */
  private extra(kind: TvAudio, t: number): number {
    const { ctx, noise, out } = this;
    switch (kind) {
      case 'sports':
        // The crowd surges, and now and then a whistle.
        noiseBurst(ctx, noise, out, t, {
          dur: between(0.8, 1.8),
          type: 'bandpass',
          freq: 900,
          q: 0.5,
          peak: between(0.03, 0.09),
          attack: 0.3,
        });
        if (Math.random() < 0.12)
          glide(ctx, out, t + 0.4, { type: 'sine', from: 2900, to: 2700, dur: 0.35, peak: 0.05 });
        return t + between(0.6, 1.5);
      case 'music': {
        // A bouncy arpeggio over a thumping kick, a bar at a time.
        const step = 60 / 120 / 2;
        const root = pick([60, 62, 65, 67]);
        for (let i = 0; i < 8; i++) {
          const f = midiHz(root + [0, 4, 7, 12, 7, 4, 7, 12][i]!);
          glide(ctx, out, t + i * step, { type: 'square', from: f, to: f, dur: 0.14, peak: 0.025 });
          if (i % 2 === 0)
            glide(ctx, out, t + i * step, {
              type: 'sine',
              from: 130,
              to: 45,
              dur: 0.16,
              peak: 0.12,
            });
        }
        return t + 8 * step;
      }
      case 'nature':
        if (Math.random() < 0.5) {
          // A bird
          const f = between(2300, 3300);
          for (let i = 0; i < 3; i++)
            glide(ctx, out, t + i * 0.12, {
              type: 'sine',
              from: f,
              to: f * 1.3,
              dur: 0.08,
              peak: 0.06,
            });
        } else {
          // Bubbles
          for (let i = 0; i < 4; i++)
            glide(ctx, out, t + i * between(0.05, 0.15), {
              type: 'sine',
              from: between(250, 400),
              to: between(700, 1100),
              dur: 0.06,
              peak: 0.06,
            });
        }
        return t + between(0.7, 2);
      case 'comedy':
        // The laugh track after a punchline.
        for (let i = 0; i < 14; i++)
          syllable(ctx, out, t + between(0, 1.4), {
            f0: between(150, 320),
            vowel: 'a',
            dur: 0.07,
            peak: 0.03,
          });
        return t + between(6, 11);
      case 'cartoon':
        // Boing!
        glide(ctx, out, t, { type: 'sine', from: 180, to: 620, dur: 0.25, peak: 0.06 });
        glide(ctx, out, t + 0.25, { type: 'sine', from: 620, to: 260, dur: 0.3, peak: 0.04 });
        return t + between(4, 9);
      case 'ad':
        // A jingle
        [0, 4, 7, 12].forEach((n, i) => {
          const f = midiHz(72 + n);
          glide(ctx, out, t + i * 0.12, { type: 'triangle', from: f, to: f, dur: 0.3, peak: 0.05 });
        });
        return t + between(5, 8);
      case 'talk':
        return t + 60;
    }
  }
}
