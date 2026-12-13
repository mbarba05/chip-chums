/** The sound settings and the rules for how loud a sound is: pure, so they're testable. */

export interface SoundSettings {
  /** Everything, 0–1. */
  master: number;
  /** Game sounds (chips, cards, dice, wins...), 0–1. */
  effects: number;
  /** The lounge music, 0–1. */
  music: number;
  /** The crowd, the street, the TVs, 0–1. */
  ambience: number;
  muted: boolean;
}

export const DEFAULT_SOUND: SoundSettings = {
  master: 0.8,
  effects: 1,
  music: 0.45,
  ambience: 0.6,
  muted: false,
};

const STORAGE_KEY = 'chipchums.sound';

const level = (v: unknown, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback;

/** Settings from whatever was saved (missing or broken values get the defaults). */
export function parseSettings(saved: string | null): SoundSettings {
  let raw: Partial<Record<keyof SoundSettings, unknown>> = {};
  try {
    const parsed: unknown = saved ? JSON.parse(saved) : {};
    if (parsed && typeof parsed === 'object') raw = parsed as typeof raw;
  } catch {
    // Keep the defaults.
  }
  return {
    master: level(raw.master, DEFAULT_SOUND.master),
    effects: level(raw.effects, DEFAULT_SOUND.effects),
    music: level(raw.music, DEFAULT_SOUND.music),
    ambience: level(raw.ambience, DEFAULT_SOUND.ambience),
    muted: typeof raw.muted === 'boolean' ? raw.muted : DEFAULT_SOUND.muted,
  };
}

export function loadSettings(
  storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage,
): SoundSettings {
  try {
    return parseSettings(storage?.getItem(STORAGE_KEY) ?? null);
  } catch {
    return { ...DEFAULT_SOUND };
  }
}

export function saveSettings(
  s: SoundSettings,
  storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage,
): void {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    // Private mode or full storage: settings just won't stick.
  }
}

export interface Place {
  x: number;
  z: number;
  level?: number;
}

/** Sounds fade out over this distance (about the width of the main floor). */
export const HEARING_RANGE = 22;

/**
 * How loud a sound at `at` is for a listener at `ear` (0–1). Close sounds are
 * full volume; a table across the room is faint; another floor is muffled.
 */
export function distanceGain(at: Place | undefined, ear: Place): number {
  if (!at) return 1;
  const d = Math.hypot(at.x - ear.x, at.z - ear.z);
  const fall = Math.max(0, 1 - Math.max(0, d - 3) / (HEARING_RANGE - 3)) ** 1.6;
  return (at.level ?? 0) === (ear.level ?? 0) ? fall : fall * 0.25;
}

// ------------------------------------------------------------------ music

/** A MIDI note number's frequency in Hz (69 is A 440). */
export const midiHz = (note: number) => 440 * 2 ** ((note - 69) / 12);

/**
 * The lounge tune's chords, one a bar: a ii–V–I–VI turnaround in C (Dm9,
 * G13, Cmaj9, A7♭9). The first note is the bass root; the rest are what the
 * keys play.
 */
export const PROGRESSION: ReadonlyArray<readonly number[]> = [
  [38, 53, 57, 60, 64],
  [43, 53, 57, 59, 64],
  [36, 52, 55, 59, 62],
  [45, 55, 58, 61, 64],
];

/** One bar of the tune: the chord, and a walking bass line (four quarter notes) to the next bar. */
export function musicBar(bar: number): { chord: readonly number[]; bass: number[] } {
  const chord = PROGRESSION[bar % PROGRESSION.length]!;
  const root = chord[0]!;
  const next = PROGRESSION[(bar + 1) % PROGRESSION.length]![0]!;
  // Root, the chord's third (minor on the ii chord), the fifth, then a half step into the next root.
  const third = bar % PROGRESSION.length === 0 ? 3 : 4;
  const approach = next > root ? next - 1 : next + 1;
  return { chord, bass: [root, root + third, root + 7, approach] };
}

// ------------------------------------------------------------------ TVs

/** What a show sounds like from across the room. */
export type TvAudio = 'talk' | 'sports' | 'music' | 'nature' | 'comedy' | 'cartoon' | 'ad';

/** TVs past this distance aren't heard over the room. */
export const TV_RANGE = 7;
/** Within this distance a TV is at full volume. */
export const TV_FULL = 2.5;

/**
 * How loud a TV is at your ear (0–1): full right in front of it, fading out
 * by a few steps away, and silent from another floor.
 */
export function tvGain(at: Place, ear: Place): number {
  if ((at.level ?? 0) !== (ear.level ?? 0)) return 0;
  const d = Math.hypot(at.x - ear.x, at.z - ear.z);
  return Math.max(0, Math.min(1, 1 - (d - TV_FULL) / (TV_RANGE - TV_FULL))) ** 1.5;
}

/** The closest TV on your floor within earshot (its index), or -1. */
export function nearestTv(tvs: readonly Place[], ear: Place, range = TV_RANGE): number {
  let best = -1;
  let bestD = range;
  tvs.forEach((tv, i) => {
    if ((tv.level ?? 0) !== (ear.level ?? 0)) return;
    const d = Math.hypot(tv.x - ear.x, tv.z - ear.z);
    if (d < bestD) [best, bestD] = [i, d];
  });
  return best;
}
