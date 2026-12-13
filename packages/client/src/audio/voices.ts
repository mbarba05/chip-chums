/**
 * Building blocks for made-up sounds, shared by the ambience layers and the
 * one-off effects: a syllable of cartoon speech, a filtered burst of noise, a
 * plain tone. Each schedules its nodes at time `t` and lets them stop
 * themselves.
 *
 * Speech is a softened buzz (a voice box) through three band-pass "formant"
 * filters that slide from one vowel to the next, with a breathy consonant at
 * the start of most syllables and a little natural wobble in the pitch. With
 * no real words it sounds like people chatting just out of earshot, which is
 * exactly the casino crowd and a TV across the room.
 */

/** The first three formants (Hz) of a few vowels, and how wide each is. */
export const VOWELS = {
  a: [750, 1150, 2500],
  e: [450, 1900, 2600],
  i: [300, 2200, 2950],
  o: [500, 850, 2450],
  u: [350, 950, 2350],
  uh: [600, 1250, 2500],
} as const;
export type Vowel = keyof typeof VOWELS;
const VOWEL_KEYS = Object.keys(VOWELS) as Vowel[];
/** Formant bandwidths (Hz) and levels: the higher ones are wider and quieter. */
const FORMANT_WIDTH = [90, 120, 180] as const;
const FORMANT_LEVEL = [1, 0.55, 0.22] as const;

/** Consonants as a burst of breath: where it's brightest, and how long. */
const CONSONANTS = [
  { freq: 5500, dur: 0.05, q: 1.2 }, // s
  { freq: 3200, dur: 0.035, q: 1 }, // sh / ch
  { freq: 1800, dur: 0.02, q: 0.8 }, // t / k
  { freq: 900, dur: 0.025, q: 0.7 }, // p / b / h
] as const;

export const pick = <T>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)]!;
export const between = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
export const randomVowel = () => pick(VOWEL_KEYS);

/** A second of white noise for consonants, made once per audio context. */
const breathBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();
function breath(ctx: AudioContext): AudioBuffer {
  let b = breathBuffers.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    breathBuffers.set(ctx, b);
  }
  return b;
}

export interface SyllableOptions {
  /** Voice pitch at the start, and where it slides to (Hz). */
  f0: number;
  f0End?: number;
  vowel?: Vowel;
  /** Slide into this vowel by the end (people's vowels are rarely still). */
  vowelEnd?: Vowel;
  dur: number;
  peak: number;
  /** Wobble the pitch (crying, singing). */
  vibrato?: number;
  /** Start with a breathy consonant (default: most of the time). */
  consonant?: boolean;
}

/** One syllable of wordless speech. */
export function syllable(ctx: AudioContext, out: AudioNode, t: number, o: SyllableOptions): void {
  const consonant = o.consonant ?? Math.random() < 0.7;
  const c = consonant ? pick(CONSONANTS) : null;
  // The vowel starts just after the consonant.
  const v0 = c ? t + c.dur * 0.6 : t;
  const stopAt = v0 + o.dur + 0.1;

  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(o.f0, v0);
  osc.frequency.linearRampToValueAtTime(o.f0End ?? o.f0 * 0.93, v0 + o.dur);
  // A real voice is never perfectly steady: a slow, slight wander (or vibrato).
  const lfo = ctx.createOscillator();
  lfo.frequency.value = o.vibrato ? 6 : between(4.5, 7.5);
  const depth = ctx.createGain();
  depth.gain.value = o.f0 * (o.vibrato ?? 0.012);
  lfo.connect(depth).connect(osc.frequency);
  lfo.start(v0);
  lfo.stop(stopAt);
  // The voice box is soft, not a buzzer: roll off the top.
  const tilt = ctx.createBiquadFilter();
  tilt.type = 'lowpass';
  tilt.frequency.value = 2400;
  tilt.Q.value = 0.5;
  osc.connect(tilt);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, v0);
  g.gain.exponentialRampToValueAtTime(o.peak, v0 + Math.min(0.04, o.dur / 3));
  g.gain.setValueAtTime(o.peak, v0 + o.dur * 0.55);
  g.gain.exponentialRampToValueAtTime(0.0001, v0 + o.dur + 0.07);

  const from = VOWELS[o.vowel ?? randomVowel()];
  const to = VOWELS[o.vowelEnd ?? o.vowel ?? randomVowel()];
  for (const k of [0, 1, 2] as const) {
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.setValueAtTime(from[k], v0);
    band.frequency.linearRampToValueAtTime(to[k], v0 + o.dur);
    band.Q.value = from[k] / FORMANT_WIDTH[k];
    const lvl = ctx.createGain();
    lvl.gain.value = FORMANT_LEVEL[k] * 2.2;
    tilt.connect(band).connect(lvl).connect(g);
  }
  g.connect(out);
  osc.start(v0);
  osc.stop(stopAt);

  if (c) {
    const src = ctx.createBufferSource();
    src.buffer = breath(ctx);
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = c.freq * between(0.85, 1.15);
    band.Q.value = c.q;
    const cg = ctx.createGain();
    const peak = o.peak * 0.35;
    cg.gain.setValueAtTime(0.0001, t);
    cg.gain.exponentialRampToValueAtTime(peak, t + 0.008);
    cg.gain.exponentialRampToValueAtTime(0.0001, t + c.dur);
    src.connect(band).connect(cg).connect(out);
    src.start(t, Math.random() * 0.8);
    src.stop(t + c.dur + 0.02);
  }
}

/** A phrase of speech: a few syllables with a gentle rise and fall. Returns when it ends. */
export function phrase(
  ctx: AudioContext,
  out: AudioNode,
  t: number,
  voice: { pitch: number; peak: number; pace?: number },
  syllables = Math.floor(between(3, 9)),
): number {
  const pace = voice.pace ?? 1;
  // Questions go up at the end; statements settle down.
  const question = Math.random() < 0.25;
  let vowel = randomVowel();
  for (let i = 0; i < syllables; i++) {
    const last = i === syllables - 1;
    // Stressed syllables are longer and a touch louder and higher.
    const stressed = Math.random() < 0.3;
    const dur = (between(0.08, 0.17) * (stressed ? 1.4 : 1) * (last ? 1.5 : 1)) / pace;
    const contour =
      1 +
      0.1 * Math.sin((i / syllables) * Math.PI) +
      (last ? (question ? 0.18 : -0.12) : 0) +
      (stressed ? 0.06 : 0);
    const f0 = voice.pitch * contour * between(0.97, 1.03);
    const next = randomVowel();
    syllable(ctx, out, t, {
      f0,
      f0End: last ? f0 * (question ? 1.15 : 0.85) : f0 * between(0.94, 1.02),
      vowel,
      vowelEnd: next,
      dur,
      peak: voice.peak * (stressed ? 1.15 : 0.9),
    });
    vowel = next;
    // Words run together, with the odd short pause between them.
    t += dur + (Math.random() < 0.25 ? between(0.06, 0.14) : between(0.01, 0.03)) / pace;
  }
  return t;
}

/** Filtered noise with a quick attack and decay. */
export function noiseBurst(
  ctx: AudioContext,
  noise: AudioBuffer,
  out: AudioNode,
  t: number,
  o: {
    dur: number;
    type: BiquadFilterType;
    freq: number;
    q?: number;
    peak: number;
    attack?: number;
  },
): void {
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const filter = ctx.createBiquadFilter();
  filter.type = o.type;
  filter.frequency.value = o.freq;
  filter.Q.value = o.q ?? 0.8;
  const g = ctx.createGain();
  const attack = o.attack ?? 0.005;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + o.dur);
  src.connect(filter).connect(g).connect(out);
  src.start(t, Math.random() * Math.max(0, noise.duration - o.dur - 0.2));
  src.stop(t + attack + o.dur + 0.05);
}

/** A tone that slides from one pitch to another and fades out. */
export function glide(
  ctx: AudioContext,
  out: AudioNode,
  t: number,
  o: { type: OscillatorType; from: number; to: number; dur: number; peak: number; attack?: number },
): void {
  const osc = ctx.createOscillator();
  osc.type = o.type;
  osc.frequency.setValueAtTime(o.from, t);
  osc.frequency.exponentialRampToValueAtTime(o.to, t + o.dur);
  const g = ctx.createGain();
  const attack = o.attack ?? 0.008;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + o.dur);
  osc.connect(g).connect(out);
  osc.start(t);
  osc.stop(t + attack + o.dur + 0.05);
}
