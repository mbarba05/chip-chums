/**
 * What the light's like out of doors at any hour, in any weather: colors for the sky, the
 * haze and the lights (unit-tested). Only numbers: skyShow.ts and realLook.ts put them on.
 */
import { SUNRISE, SUNSET, sunAt, type Conditions } from '@chip-chums/shared';
import * as THREE from 'three';

export interface Daylight {
  /** The light that casts the shadows: the sun, or the moon at night. */
  sun: THREE.Color;
  sunPower: number;
  /** Points at whichever it is. */
  toward: THREE.Vector3;
  /** Light from the whole sky, and back up off the ground. */
  sky: THREE.Color;
  ground: THREE.Color;
  skyPower: number;
  /** The fog, and the bottom of the sky. */
  haze: THREE.Color;
  horizon: THREE.Color;
  zenith: THREE.Color;
  /** How near the fog comes: 1 on a clear day, less in the rain. */
  clear: number;
  /** 0, or up to 1 in real fog: how far it hides the sky and the city. */
  mist: number;
  /** 0 by day → 1 when the street lamps are on. */
  lamps: number;
  /** 0 by day → 1 at night, for the stars. */
  night: number;
  /** How much of the painted sunset shows. */
  sunset: number;
}

interface Key {
  hour: number;
  sun: string;
  sunPower: number;
  sky: string;
  ground: string;
  skyPower: number;
  haze: string;
  horizon: string;
  zenith: string;
}

const NIGHT: Omit<Key, 'hour'> = {
  sun: '#93aaf0',
  sunPower: 1.5,
  sky: '#5a6bb0',
  ground: '#2a2638',
  skyPower: 1,
  haze: '#1c2140',
  horizon: '#262c54',
  zenith: '#070a1e',
};
const NOON: Omit<Key, 'hour'> = {
  sun: '#fff2dc',
  sunPower: 3.5,
  sky: '#c6dcff',
  ground: '#8d8578',
  skyPower: 1.25,
  haze: '#a9c3d8',
  horizon: '#b7d7ec',
  zenith: '#3478c6',
};
/** The light through the day. (Around 18:15 is the sunset the town was first dressed for.) */
const KEYS: Key[] = [
  { hour: 0, ...NIGHT },
  { hour: 4.8, ...NIGHT },
  {
    hour: SUNRISE,
    sun: '#ff9d7a',
    sunPower: 0,
    sky: '#9a8cc0',
    ground: '#4a4050',
    skyPower: 0.85,
    haze: '#8a6f8c',
    horizon: '#e0987f',
    zenith: '#34407e',
  },
  {
    hour: 7.3,
    sun: '#ffc994',
    sunPower: 2.8,
    sky: '#cfc6e0',
    ground: '#70655f',
    skyPower: 1.05,
    haze: '#c0a9a6',
    horizon: '#f0c8a4',
    zenith: '#5588c4',
  },
  { hour: 9.5, ...NOON },
  { hour: 15.5, ...NOON },
  {
    hour: 17.7,
    sun: '#ffb072',
    sunPower: 4.2,
    sky: '#d9c4e0',
    ground: '#5c4a5a',
    skyPower: 0.95,
    haze: '#a08797',
    horizon: '#e8b08c',
    zenith: '#5f6ea8',
  },
  {
    hour: 18.9,
    sun: '#ff9a5e',
    sunPower: 3.4,
    sky: '#cdb0d8',
    ground: '#54404f',
    skyPower: 0.9,
    haze: '#95748a',
    horizon: '#e88f78',
    zenith: '#454a8c',
  },
  {
    hour: SUNSET,
    sun: '#ff7a5e',
    sunPower: 0,
    sky: '#8d78bc',
    ground: '#3c3148',
    skyPower: 0.85,
    haze: '#5a4468',
    horizon: '#b8567a',
    zenith: '#241f52',
  },
  { hour: 21.3, ...NIGHT },
  { hour: 24, ...NIGHT },
];

const smooth = (from: number, to: number, x: number) => THREE.MathUtils.smoothstep(x, from, to);
/** Any lower and the shadows would stretch away for ever. */
const LOWEST = 0.24;

export function daylight(hour: number, weather: Conditions): Daylight {
  const i = Math.max(
    1,
    KEYS.findIndex((k) => k.hour >= hour),
  );
  const [a, b] = [KEYS[i - 1]!, KEYS[i]!];
  const k = (hour - a.hour) / (b.hour - a.hour);
  const mix = (of: 'sunPower' | 'skyPower') => a[of] + (b[of] - a[of]) * k;
  const color = (of: 'sun' | 'sky' | 'ground' | 'haze' | 'horizon' | 'zenith') =>
    new THREE.Color(a[of]).lerp(new THREE.Color(b[of]), k);

  const { clouds, fog, rain } = weather;
  // (Rain is only a little misty.)
  const mist = smooth(0.4, 1, fog);
  const night = 1 - smooth(4.8, SUNRISE + 0.4, hour) + smooth(SUNSET - 0.4, 21.3, hour);
  // Clouds: less sun, and everything grayer.
  const gray = smooth(0.35, 1, clouds);
  const dull = (c: THREE.Color, much: number, dim: number) => {
    const { r, g, b } = c;
    const even = (r * 0.3 + g * 0.55 + b * 0.15) * dim;
    return c.lerp(new THREE.Color(even * 0.94, even * 0.98, even * 1.07), much);
  };
  const isDay = hour > SUNRISE && hour < SUNSET;
  const up = sunAt(hour, !isDay);
  const toward = new THREE.Vector3(up.x, Math.max(LOWEST, up.y), up.z).normalize();
  // The sun and the moon change places while neither gives any light.
  const risen = smooth(0, 0.14, up.y);
  const early = 1 - smooth(SUNRISE + 0.6, SUNRISE + 1.6, hour);
  const late = smooth(SUNSET - 2.6, SUNSET - 1.4, hour);
  const haze = dull(color('haze'), gray * 0.85, 0.8);
  // Fog at night is lit up by the town.
  haze.lerp(new THREE.Color('#5a607c'), mist * night * 0.7);
  return {
    sun: dull(color('sun'), gray * 0.7, 1),
    sunPower: mix('sunPower') * risen * (1 - 0.82 * gray),
    toward,
    sky: dull(color('sky'), gray * 0.8, 1),
    ground: dull(color('ground'), gray * 0.6, 0.9),
    skyPower: mix('skyPower') * (1 - 0.12 * gray * (1 - night) - 0.1 * rain),
    haze,
    horizon: dull(color('horizon'), gray * 0.9, 0.82).lerp(haze, fog * 0.85),
    zenith: dull(color('zenith'), gray * 0.85, 1.25).lerp(haze, fog * 0.7),
    clear: 1 - 0.45 * fog - 0.33 * mist,
    mist,
    lamps: Math.min(1, Math.max(early, late, 0.75 * smooth(0.8, 1, clouds))),
    night,
    sunset: smooth(16.8, 17.8, hour) * (1 - smooth(18.8, 19.7, hour)) * (1 - gray) * (1 - fog),
  };
}
