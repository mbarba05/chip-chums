/**
 * Building blocks for made-up sounds, shared by the ambience layers and the
 * one-off effects: a syllable of cartoon speech, a filtered burst of noise, a
 * plain tone. Each schedules its nodes at time `t` and lets them stop
 * themselves.
 *
 * Speech is a buzzy oscillator through two band-pass "formant" filters set to
 * a vowel's resonances: with no words it sounds like talking heard through a
 * wall, which is exactly the casino crowd and a TV across the room.
 */

/** The first two formants (Hz) of a few vowels. */
export const VOWELS = {
  a: [800, 1200],
  e: [420, 2000],
  i: [300, 2300],
  o: [480, 820],
  u: [340, 900],
  uh: [600, 1400],
} as const;
export type Vowel = keyof typeof VOWELS;
const VOWEL_KEYS = Object.keys(VOWELS) as Vowel[];

export const pick = <T>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)]!;
export const between = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
export const randomVowel = () => pick(VOWEL_KEYS);

export interface SyllableOptions {
  /** Voice pitch at the start, and where it slides to (Hz). */
  f0: number;
  f0End?: number;
  vowel?: Vowel;
  dur: number;
  peak: number;
  /** Wobble the pitch (crying, singing). */
  vibrato?: number;
}

/** One syllable of wordless speech. */
export function syllable(ctx: AudioContext, out: AudioNode, t: number, o: SyllableOptions): void {
  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(o.f0, t);
  osc.frequency.linearRampToValueAtTime(o.f0End ?? o.f0 * 0.93, t + o.dur);
  const stopAt = t + o.dur + 0.08;
  if (o.vibrato) {
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 6;
    const depth = ctx.createGain();
    depth.gain.value = o.f0 * o.vibrato;
    lfo.connect(depth).connect(osc.frequency);
    lfo.start(t);
    lfo.stop(stopAt);
  }
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.peak, t + Math.min(0.03, o.dur / 3));
  g.gain.setValueAtTime(o.peak, t + o.dur * 0.6);
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur + 0.06);
  const [f1, f2] = VOWELS[o.vowel ?? randomVowel()];
  for (const [f, level] of [
    [f1, 1],
    [f2, 0.45],
  ] as const) {
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = f;
    band.Q.value = 6;
    const lvl = ctx.createGain();
    lvl.gain.value = level * 3;
    osc.connect(band).connect(lvl).connect(g);
  }
  g.connect(out);
  osc.start(t);
  osc.stop(stopAt);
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
  for (let i = 0; i < syllables; i++) {
    const dur = between(0.09, 0.2) / pace;
    // Up a little mid-phrase, down at the end, like a sentence.
    const contour =
      1 + 0.12 * Math.sin((i / syllables) * Math.PI) - (i === syllables - 1 ? 0.1 : 0);
    const f0 = voice.pitch * contour * between(0.94, 1.06);
    syllable(ctx, out, t, { f0, dur, peak: voice.peak });
    t += dur + between(0.015, 0.05) / pace;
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
