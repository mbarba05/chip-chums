/** Pure rules for how drinking looks and feels on this screen (unit-tested). */
import { BAR, DRINKS, levelAt, walkSpeedFactor, type DrinkStatus } from '@chip-chums/shared';

/** How strong the drunk screen effects are. Players can tone them down. */
export type EffectSetting = 'full' | 'gentle' | 'off';
export const EFFECT_SETTINGS: EffectSetting[] = ['full', 'gentle', 'off'];
const SETTING_KEY = 'chipchums.drunkEffects';
const SCALE: Record<EffectSetting, number> = { full: 1, gentle: 0.35, off: 0 };

export function loadEffectSetting(storage: Pick<Storage, 'getItem'> = localStorage): EffectSetting {
  const v = storage.getItem(SETTING_KEY);
  return EFFECT_SETTINGS.includes(v as EffectSetting) ? (v as EffectSetting) : 'full';
}

export function saveEffectSetting(
  value: EffectSetting,
  storage: Pick<Storage, 'setItem'> = localStorage,
) {
  storage.setItem(SETTING_KEY, value);
}

export const SETTING_LABELS: Record<EffectSetting, string> = {
  full: 'Full',
  gentle: 'Gentle',
  off: 'Off',
};

/** What a status means at a moment in (server) time. */
export function drinkStateAt(status: DrinkStatus, now: number) {
  const level = levelAt(status.intoxication, now);
  const asleep = now < status.asleepUntil;
  return { level, asleep, speed: asleep ? 0 : walkSpeedFactor(level) };
}

/**
 * Screen effect strength (0–1). Effects start once you're tipsy and build
 * smoothly; the setting scales them (Off still lets the nap fade work, which
 * just darkens the screen).
 */
export function effectAmount(level: number, setting: EffectSetting): number {
  const t = Math.min(1, Math.max(0, (level - 10) / (BAR.passOutAt - 10)));
  return t * t * (3 - 2 * t) * SCALE[setting];
}

/**
 * The walk wanders while you're drunk: the direction you push gets bent a
 * little, and the bend drifts back and forth over time. Radians.
 */
export function wanderAngle(level: number, time: number, setting: EffectSetting): number {
  const k = Math.min(1, level / BAR.passOutAt) * (setting === 'off' ? 0.3 : 1);
  return (Math.sin(time * 0.9) * 0.6 + Math.sin(time * 2.3) * 0.25) * 0.55 * k;
}

/** True when fill went down: someone took a sip (play the animation). */
export function sipped(before: DrinkStatus | undefined, after: DrinkStatus): boolean {
  const was = before?.held;
  if (!was) return false;
  // Emptied: a sip only if one sip was left (otherwise it was put down, or dropped in a nap).
  if (!after.held) {
    const lastSip = was.fill <= 1 / DRINKS[was.drink].sips + 1e-6;
    return lastSip && after.asleepUntil === (before?.asleepUntil ?? 0);
  }
  return after.held.drink === was.drink && after.held.fill < was.fill;
}

/**
 * True when someone took a bite: there's less of their food. (The last bite comes as its own
 * 'finished' message, since an empty paw could just as well be food put down.)
 */
export function bitten(before: DrinkStatus | undefined, after: DrinkStatus): boolean {
  const was = before?.food;
  const now = after.food;
  if (!was || !now) return false;
  return now.stall === was.stall && now.item === was.item && now.fill < was.fill - 1e-6;
}
