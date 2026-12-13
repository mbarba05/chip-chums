/** The sound settings and the rules for how loud a sound is: pure, so they're testable. */

export interface SoundSettings {
  /** Everything, 0–1. */
  master: number;
  /** Game sounds (chips, cards, dice, wins...), 0–1. */
  effects: number;
  /** The casino's background murmur, 0–1. */
  ambience: number;
  muted: boolean;
}

export const DEFAULT_SOUND: SoundSettings = {
  master: 0.8,
  effects: 1,
  ambience: 0.5,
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
