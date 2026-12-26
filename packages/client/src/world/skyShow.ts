/**
 * The day going by and the weather, put on the screen: works out what the shared clock says
 * (shared world/sky.ts), and has the sky, the rain, the thunder and the HUD's clock show it.
 * realLook.ts lights the town with `light`.
 */
import {
  HOMES_FROM,
  NATURAL_SKY,
  clockText,
  hourAt,
  lastFlash,
  sunAt,
  weatherAt,
  type Conditions,
  type SkySetting,
  type Weather,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { sound } from '../audio/sound';
import { wetness } from '../style/realMaterials';
import { h } from '../ui/dom';
import { daylight, type Daylight } from './daylight';
import type { Heavens } from './heavens';
import { Rain } from './rain';

const ICONS: Record<Weather, string> = {
  clear: '☀️',
  cloudy: '☁️',
  rain: '🌧️',
  storm: '⛈️',
  fog: '🌫️',
};
/** How fast thunder travels (m/s), so it comes after the flash. */
const SOUND_SPEED = 340;
/** A flash of lightning fades over about this long (ms). One soft flash: no strobing. */
const FLASH_FADES = 260;

export class SkyShow {
  setting: SkySetting = NATURAL_SKY;
  hour = 12;
  light: Daylight;
  /** The weather now, eased so that nothing jumps when it's changed. */
  readonly weather: Conditions = { clouds: 0, rain: 0, fog: 0, wet: 0 };
  /** 0 → 1 in a flash of lightning. */
  flash = 0;
  private settled = false;
  private readonly rain = new Rain();
  private readonly clock = h('div', { className: 'sky-clock', hidden: true });
  private heard = 0;
  private readonly thunder: Array<{ at: number; far: number }> = [];

  constructor(
    scene: THREE.Scene,
    ui: HTMLElement,
    readonly heavens: Heavens,
  ) {
    this.light = daylight(this.hour, this.weather);
    scene.add(this.rain.root);
    ui.append(this.clock);
  }

  /** `now` is the shared clock (ms). `out`: is the player out of doors? */
  update(
    now: number,
    dt: number,
    time: number,
    eye: THREE.Vector3,
    you: { out: boolean; aloft: boolean; inLobby: boolean; lowDetail: boolean },
  ): void {
    this.hour = hourAt(now, this.setting);
    const real = weatherAt(now, this.setting);
    const ease = this.settled ? 1 - Math.exp(-dt / 2) : 1;
    this.settled = true;
    for (const k of ['clouds', 'rain', 'fog', 'wet'] as const)
      this.weather[k] += (real[k] - this.weather[k]) * ease;
    this.light = daylight(this.hour, this.weather);
    wetness.value = this.weather.wet;

    const last = lastFlash(now, this.setting);
    this.flash = last ? Math.exp(-(now - last.at) / FLASH_FADES) : 0;
    const home = eye.x > HOMES_FROM;
    if (last && last.at > this.heard) {
      this.heard = last.at;
      if (now - last.at < 1000) this.thunder.push(last);
    }
    while (this.thunder[0] && now > this.thunder[0].at + (this.thunder[0].far / SOUND_SPEED) * 1000)
      if (you.inLobby) sound.thunder(this.thunder.shift()!.far, you.out);
      else this.thunder.shift();

    const color = this.light.haze.clone().lerp(new THREE.Color('#dfe8f5'), 0.5);
    color.multiplyScalar(1 - 0.45 * this.light.night);
    const much = home ? 0 : this.weather.rain;
    this.rain.update(much, eye, time, color, !you.aloft, you.lowDetail);
    sound.setRain(you.inLobby ? this.weather.rain : 0, you.out);

    this.clock.hidden = !you.inLobby;
    const icon = real.weather === 'clear' && this.light.night > 0.5 ? '🌙' : ICONS[real.weather];
    const text = `${icon} ${clockText(this.hour)}`;
    if (this.clock.textContent !== text) this.clock.textContent = text;
  }

  /** Put the sky on, its bottom edge in the fog's color. */
  draw(time: number, haze: THREE.Color): void {
    const { hour, weather, flash } = this;
    const sky = { sun: sunAt(hour), moon: sunAt(hour, true), clouds: weather.clouds, flash };
    this.heavens.show(this.light, sky, time, haze);
  }
}
