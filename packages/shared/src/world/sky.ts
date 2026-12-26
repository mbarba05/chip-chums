/**
 * The time of day and the weather in town. Both are worked out from the clock alone, so the
 * server never has to send them: everyone (whose clocks agree, see ServerClock) sees the same
 * sun, rain and lightning. A mod can wind the time on or pick the weather, for testing.
 */

/** A whole day and night takes this long (ms). */
export const DAY_MS = 24 * 60_000;
const HOUR_MS = DAY_MS / 24;
export const SUNRISE = 6;
export const SUNSET = 20;

export const WEATHERS = ['clear', 'cloudy', 'rain', 'storm', 'fog'] as const;
export type Weather = (typeof WEATHERS)[number];

/** What a mod has changed: the time wound on by this much (ms), and the weather picked. */
export interface SkySetting {
  shift: number;
  weather: Weather | null;
}
export const NATURAL_SKY: SkySetting = { shift: 0, weather: null };

/** The hour, 0 to 24. */
export function hourAt(ms: number, { shift }: SkySetting = NATURAL_SKY): number {
  const into = (((ms + shift) % DAY_MS) + DAY_MS) % DAY_MS;
  return into / HOUR_MS;
}

/** How far to wind the time on to make it this hour now. */
export function shiftTo(ms: number, hour: number): number {
  return (((hour - hourAt(ms)) * HOUR_MS) % DAY_MS) + (hour < hourAt(ms) ? DAY_MS : 0);
}

/** "7:05 PM" (in steps of five minutes: they only last a few seconds each). */
export function clockText(hour: number): string {
  const minutes = Math.floor((hour * 60) / 5) * 5;
  const h = Math.floor(minutes / 60) % 24;
  const m = String(minutes % 60).padStart(2, '0');
  return `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`;
}

/** Each spell of weather lasts this long, and takes this long to come on (ms). */
export const SPELL_MS = 4 * 60_000;
const TURN_MS = 40_000;
/** The ground takes this long to dry out (ms). */
const DRY_MS = 100_000;
/** Out of these, by luck: mostly fine. */
const LUCK: Weather[] = [
  'clear',
  'clear',
  'clear',
  'clear',
  'cloudy',
  'cloudy',
  'rain',
  'rain',
  'storm',
  'fog',
];

/** 0 to 1, always the same for the same number. */
function luck(n: number): number {
  let h = Math.imul(n ^ 0x5bd1e995, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}

const spellAt = (n: number): Weather => LUCK[Math.floor(luck(n) * LUCK.length)]!;

/** How much of each there is, 0 to 1. */
export interface Conditions {
  clouds: number;
  rain: number;
  fog: number;
  /** Wet streets: they stay wet a while after the rain. */
  wet: number;
}
const LIKE: Record<Weather, Conditions> = {
  clear: { clouds: 0.12, rain: 0, fog: 0, wet: 0 },
  cloudy: { clouds: 0.75, rain: 0, fog: 0.1, wet: 0 },
  rain: { clouds: 0.9, rain: 0.6, fog: 0.3, wet: 1 },
  storm: { clouds: 1, rain: 1, fog: 0.4, wet: 1 },
  fog: { clouds: 0.6, rain: 0, fog: 1, wet: 0.25 },
};

export function weatherAt(
  ms: number,
  setting: SkySetting = NATURAL_SKY,
): Conditions & { weather: Weather } {
  if (setting.weather) return { weather: setting.weather, ...LIKE[setting.weather] };
  const n = Math.floor(ms / SPELL_MS);
  const into = ms - n * SPELL_MS;
  const weather = spellAt(n);
  const now = LIKE[weather];
  const was = LIKE[spellAt(n - 1)];
  const k = Math.min(1, into / TURN_MS);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  return {
    weather,
    clouds: mix(was.clouds, now.clouds, k),
    rain: mix(was.rain, now.rain, k),
    fog: mix(was.fog, now.fog, k),
    wet: mix(was.wet, now.wet, now.wet > was.wet ? k : Math.min(1, into / DRY_MS)),
  };
}

/** In a storm, there might be a flash of lightning in each stretch this long (ms). */
const FLASH_EVERY = 8000;
/** The last flash of lightning before now, if there's been one lately: when, and how far off (m). */
export function lastFlash(
  ms: number,
  setting: SkySetting = NATURAL_SKY,
): { at: number; far: number } | null {
  const n = Math.floor(ms / FLASH_EVERY);
  for (const i of [n, n - 1]) {
    if (luck(i * 7 + 3) > 0.7) continue;
    const at = Math.round((i + luck(i * 7 + 5) * 0.9) * FLASH_EVERY);
    if (at > ms || weatherAt(at, setting).weather !== 'storm') continue;
    return { at, far: 250 + luck(i * 7 + 6) * 1200 };
  }
  return null;
}

/**
 * Which way the sun is (or, `moon`, the moon), as a vector of length 1: up in the east, over
 * the street side of the casino, and down in the west. Below the ground, `y` is under 0.
 */
export function sunAt(hour: number, moon = false): { x: number; y: number; z: number } {
  const day = SUNSET - SUNRISE;
  const rises = moon ? SUNSET : SUNRISE;
  const up = moon ? 24 - day : day;
  const since = (hour - rises + 24) % 24;
  // (The rest of the way round, underground, takes the rest of the 24 hours.)
  const angle = since <= up ? (since / up) * Math.PI : Math.PI * (1 + (since - up) / (24 - up));
  const [x, y, z] = [Math.cos(angle), Math.sin(angle), 0.45];
  const long = Math.hypot(x, y, z);
  return { x: x / long, y: y / long, z: z / long };
}
