/**
 * The casino's TVs. There are several channels (see tvShows.ts); each one runs
 * its lineup of shows, a few minutes each with an ad break after each, and
 * every show opens with a title card after a burst of static. Shows follow the
 * real clock, so everyone sees the same broadcast, and each airing is a new
 * episode (a different newscast, game, playlist or set of jokes). Each TV
 * starts on its own channel; walk up to one and press E to change it (only on
 * your screen).
 *
 * Every channel is drawn once on its own small canvas, about 12 times a
 * second, and shared by every TV showing it. Channels nobody is watching
 * aren't drawn.
 */
import type { TvAudio } from '../audio/soundLogic';
import { TV_OFF, type TvLayout } from '@chip-chums/shared';
import * as THREE from 'three';
import { FONT, canvasTexture, noOutline } from '../style/toon';
import { CHANNELS } from './tvShows';

const TITLE_SECONDS = 2.5;
const STATIC_SECONDS = 0.5;
const FPS = 12;
/** How long the "CH 2 · Chip News 24" banner stays up after a flip. */
const BANNER_SECONDS = 2.5;

export interface Show {
  title: string;
  color: string;
  /** How long one airing runs. */
  seconds: number;
  /** Under the title on the title card, e.g. "Episode 12" or "LIVE". */
  subtitle?(episode: number): string;
  /** Ad breaks go straight to the picture: no static or title card. */
  ad?: boolean;
  /** What it sounds like from across the room. */
  audio?: TvAudio;
  /** Draw the picture `t` seconds into airing number `episode`. */
  draw(c: CanvasRenderingContext2D, w: number, h: number, t: number, episode: number): void;
}

export interface Channel {
  name: string;
  /** Short name in the corner of the screen. */
  logo: string;
  shows: Show[];
}

/**
 * Which show is on at a time (seconds on the clock), how far into it, and
 * which airing of the channel's lineup this is (each one a new episode).
 */
export function scheduleAt(
  time: number,
  shows: readonly { seconds: number }[],
): { index: number; t: number; episode: number } {
  const cycle = shows.reduce((s, x) => s + x.seconds, 0);
  const episode = Math.floor(time / cycle);
  let t = time - episode * cycle;
  for (let index = 0; index < shows.length; index++) {
    if (t < shows[index]!.seconds) return { index, t, episode };
    t -= shows[index]!.seconds;
  }
  return { index: shows.length - 1, t: 0, episode };
}

/** The channel a TV starts on: TVs in a row start on different channels. */
export function startingChannel(index: number, channels = CHANNELS.length): number {
  return index % channels;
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
    const { index, t, episode } = scheduleAt(time, this.channel.shows);
    const show = this.channel.shows[index]!;
    // Episodes differ per show and channel, so two channels never air the same one.
    const ep = episode * 7 + index;
    c.save();
    if (show.ad) {
      show.draw(c, w, h, t, ep);
    } else if (t < STATIC_SECONDS) {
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
      c.strokeText(show.title, 0, -6);
      c.fillStyle = '#ffffff';
      c.fillText(show.title, 0, -6);
      const sub = show.subtitle?.(ep);
      if (sub) {
        c.font = `900 20px ${FONT}`;
        c.lineWidth = 6;
        c.strokeText(sub, 0, 34);
        c.fillStyle = '#ffd84d';
        c.fillText(sub, 0, 34);
      }
    } else {
      show.draw(c, w, h, t, ep);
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

  /** What a TV sounds like right now (the show on its channel, on the real clock). */
  audioOf(tvId: string, now = Date.now() / 1000): TvAudio | null {
    const channel = this.channelOf(tvId);
    if (!channel) return null;
    const show = channel.shows[scheduleAt(now, channel.shows).index];
    return show?.audio ?? 'talk';
  }

  /** Every channel, and what's on it right now. */
  guide(now = Date.now() / 1000): Array<{ name: string; now: string }> {
    return this.channels.map((c) => {
      const show = c.shows[scheduleAt(now, c.shows).index]!;
      return { name: c.name, now: show.ad ? 'Ad break' : show.title };
    });
  }

  /** Put a TV on a channel, or turn it off (TV_OFF). */
  tune(tvId: string, channel: number): void {
    const tuned = this.tvs.get(tvId);
    if (!tuned) return;
    const to = this.channels[channel] ? channel : TV_OFF;
    if (tuned.channel === to) return;
    tuned.channel = to;
    tuned.screen.map = to === TV_OFF ? null : this.feed(to).texture;
    tuned.screen.color.set(to === TV_OFF ? '#08070c' : '#ffffff');
    tuned.screen.needsUpdate = true;
  }

  /** Change a TV to its next channel. Returns the new channel, or null if there's no such TV. */
  flip(tvId: string): Channel | null {
    const tuned = this.tvs.get(tvId);
    if (!tuned) return null;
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

  /**
   * `time` is the game's clock (for the channel banner); the shows themselves
   * follow the real clock, so every player's TVs show the same broadcast.
   */
  update(time: number, now = Date.now() / 1000): void {
    this.time = time;
    const watched = new Set<number>();
    for (const t of this.tvs.values()) {
      if (t.channel !== TV_OFF) watched.add(t.channel);
      if (t.banner.visible && time > t.bannerUntil) t.banner.visible = false;
    }
    for (const channel of watched) this.feed(channel).update(now);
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
