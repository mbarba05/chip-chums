/**
 * The casino's TVs. There are several channels (see tvShows.ts); each one runs
 * its shows in a loop, each show opening with a title card after a burst of
 * static. Each TV is tuned to its own channel, and you can flip the one you're
 * near (only on your screen).
 *
 * Every channel is drawn once on its own small canvas, about 12 times a
 * second, and shared by every TV showing it. Channels nobody is watching
 * aren't drawn.
 */
import type { TvLayout } from '@chip-chums/shared';
import * as THREE from 'three';
import { FONT, canvasTexture, noOutline } from '../style/toon';
import { CHANNELS } from './tvShows';

export const SHOW_SECONDS = 24;
const TITLE_SECONDS = 2.5;
const STATIC_SECONDS = 0.5;
const FPS = 12;
/** How long the "CH 2 · Chip News 24" banner stays up after a flip. */
const BANNER_SECONDS = 2.5;
/** How close you need to be to a TV to change its channel. */
export const REMOTE_RANGE = 10;

export interface Show {
  title: string;
  color: string;
  draw(c: CanvasRenderingContext2D, w: number, h: number, t: number): void;
}

export interface Channel {
  name: string;
  /** Short name in the corner of the screen. */
  logo: string;
  shows: Show[];
}

/** Which show is on at a time, and how far into it (seconds). */
export function scheduleAt(time: number, shows: number): { index: number; t: number } {
  const slot = Math.floor(time / SHOW_SECONDS);
  return { index: ((slot % shows) + shows) % shows, t: time - slot * SHOW_SECONDS };
}

/** The channel a TV starts on: TVs in a row start on different channels. */
export function startingChannel(index: number, channels = CHANNELS.length): number {
  return index % channels;
}

/**
 * The TV you'd flip from (x, z): the nearest one on your floor that you're in
 * front of, within REMOTE_RANGE. Null if there's none.
 */
export function tvInReach(
  tvs: readonly TvLayout[],
  x: number,
  z: number,
  level: number,
): TvLayout | null {
  let best: TvLayout | null = null;
  let bestD = REMOTE_RANGE;
  for (const tv of tvs) {
    if ((tv.level ?? 0) !== level) continue;
    const dx = x - tv.x;
    const dz = z - tv.z;
    // The screen faces +z in its own frame, turned by rotY.
    if (dx * Math.sin(tv.rotY) + dz * Math.cos(tv.rotY) <= 0) continue;
    const d = Math.hypot(dx, dz);
    if (d < bestD) [best, bestD] = [tv, d];
  }
  return best;
}

/** One channel's picture: a canvas redrawn as the shows play. */
class ChannelFeed {
  readonly texture: THREE.CanvasTexture;
  private readonly ctx: CanvasRenderingContext2D;
  private lastFrame = -1;

  constructor(
    private readonly channel: Channel,
    private readonly width = 384,
    private readonly height = 216,
  ) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    this.ctx = canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
  }

  update(time: number): void {
    const frame = Math.floor(time * FPS);
    if (frame === this.lastFrame) return;
    this.lastFrame = frame;
    const { ctx: c, width: w, height: h } = this;
    const { index, t } = scheduleAt(time, this.channel.shows.length);
    const show = this.channel.shows[index]!;
    c.save();
    if (t < STATIC_SECONDS) {
      drawStatic(c, w, h);
    } else if (t < TITLE_SECONDS) {
      c.fillStyle = show.color;
      c.fillRect(0, 0, w, h);
      c.font = `900 40px ${FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineWidth = 10;
      c.strokeStyle = '#2a1838';
      const s = 1 + Math.sin(Math.min(1, (t - STATIC_SECONDS) * 2) * Math.PI) * 0.15;
      c.translate(w / 2, h / 2);
      c.scale(s, s);
      c.strokeText(show.title, 0, 0);
      c.fillStyle = '#ffffff';
      c.fillText(show.title, 0, 0);
    } else {
      show.draw(c, w, h, t);
    }
    c.restore();
    // Channel logo in the corner
    c.font = `900 16px ${FONT}`;
    c.textAlign = 'right';
    c.textBaseline = 'top';
    c.fillStyle = 'rgba(255,255,255,0.75)';
    c.fillText(this.channel.logo, w - 10, 8);
    this.texture.needsUpdate = true;
  }
}

/** A TV's screen and the banner that shows over it when you change channel. */
export interface TvScreen {
  screen: THREE.MeshBasicMaterial;
  banner: THREE.Mesh;
}

interface Tuned {
  tv: TvLayout;
  channel: number;
  screen: THREE.MeshBasicMaterial;
  banner: THREE.Mesh;
  bannerUntil: number;
}

/** Every TV in the casino, and what each is tuned to. */
export class TvNetwork {
  private readonly feeds = new Map<number, ChannelFeed>();
  private readonly tvs = new Map<string, Tuned>();
  private time = 0;

  constructor(private readonly channels: Channel[] = CHANNELS) {}

  /** The screen for a TV, tuned to its starting channel. */
  screenFor(tv: TvLayout, index: number): TvScreen {
    const channel = startingChannel(index, this.channels.length);
    const screen = noOutline(
      new THREE.MeshBasicMaterial({ map: this.feed(channel).texture, toneMapped: false }),
    );
    const banner = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 0.25),
      noOutline(new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false })),
    );
    banner.visible = false;
    banner.castShadow = false;
    this.tvs.set(tv.id, { tv, channel, screen, banner, bannerUntil: 0 });
    return { screen, banner };
  }

  /** What a TV is showing. */
  channelOf(tvId: string): Channel | undefined {
    const t = this.tvs.get(tvId);
    return t && this.channels[t.channel];
  }

  /** Change the TV at a spot (see tvInReach) to the next channel. Returns it, or null. */
  flipNear(x: number, z: number, level: number): Channel | null {
    const tv = tvInReach(
      [...this.tvs.values()].map((t) => t.tv),
      x,
      z,
      level,
    );
    if (!tv) return null;
    const tuned = this.tvs.get(tv.id)!;
    tuned.channel = (tuned.channel + 1) % this.channels.length;
    const channel = this.channels[tuned.channel]!;
    tuned.screen.map = this.feed(tuned.channel).texture;
    tuned.screen.needsUpdate = true;
    const material = tuned.banner.material as THREE.MeshBasicMaterial;
    material.map?.dispose();
    material.map = bannerTexture(tuned.channel + 1, channel.name);
    material.needsUpdate = true;
    tuned.banner.visible = true;
    tuned.bannerUntil = this.time + BANNER_SECONDS;
    return channel;
  }

  update(time: number): void {
    this.time = time;
    const watched = new Set<number>();
    for (const t of this.tvs.values()) {
      watched.add(t.channel);
      if (t.banner.visible && time > t.bannerUntil) t.banner.visible = false;
    }
    for (const channel of watched) this.feed(channel).update(time);
  }

  private feed(channel: number): ChannelFeed {
    let feed = this.feeds.get(channel);
    if (!feed) {
      feed = new ChannelFeed(this.channels[channel]!);
      this.feeds.set(channel, feed);
    }
    return feed;
  }
}

function bannerTexture(number: number, name: string): THREE.CanvasTexture {
  return canvasTexture(512, 128, (c, w, h) => {
    c.fillStyle = 'rgba(20, 10, 40, 0.82)';
    c.beginPath();
    c.roundRect(0, 0, w, h, 24);
    c.fill();
    c.font = `900 56px ${FONT}`;
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffd84d';
    c.fillText(`CH ${number}`, 28, h / 2);
    c.fillStyle = '#ffffff';
    c.font = `900 44px ${FONT}`;
    c.fillText(name, 200, h / 2);
  });
}

function drawStatic(c: CanvasRenderingContext2D, w: number, h: number): void {
  for (let y = 0; y < h; y += 6)
    for (let x = 0; x < w; x += 6) {
      const v = Math.floor(Math.random() * 255);
      c.fillStyle = `rgb(${v},${v},${v})`;
      c.fillRect(x, y, 6, 6);
    }
}
