/**
 * The town map: a round minimap in the corner that turns with the camera (the
 * way you're looking is always up), and a full map of the town, north up,
 * opened with M or by clicking the minimap.
 *
 * Both show the places worth knowing (the casino, Chip Downs, the speedway, the
 * shops), your car, and the other players (in their cars, if they're driving one of their
 * own; nobody sees where yours is parked). A pin marks where you're headed: click the big
 * map to drop one (it clears when you get there), or a job can set one for you
 * (see setPin). The way there glows along the streets, and off the minimap's edge the waypoint
 * waits on the rim, on the side it's on.
 */
import { routeTo } from '@chip-chums/shared';
import { h } from './dom';
import { MAP_COLORS, drawTownPicture, streetLabels } from './mapArt';
import { badge, viewCone, waypointMark, wayLine, youMark } from './mapIcons';
import {
  BIG_ZOOM,
  LANDMARKS,
  MAP_BOUNDS,
  MAP_SCALE,
  OPEN_SEA,
  PICTURE,
  distanceText,
  mapTurn,
  miniZoom,
  onMap,
  onMinimap,
  onRim,
  placeLabels,
  placeName,
  toPicture,
  zoomAbout,
  type Box,
  type Landmark,
  type Point,
} from './mapLogic';

/** The minimap's size on screen (CSS pixels). */
const MINI_SIZE = 212;
/** How wide its rim is, inside that. */
const RIM = 7;
/** Small places show on the minimap only this close to you (meters), so it isn't crowded. */
const MINOR_NEAR = 45;
/** Zoomed in this far, the big map names the small places too. */
const NAME_MINOR_AT = 2.4;
/** Pointing within this many pixels of a place names it. */
const HOVER_PX = 14;
/** Redraw the minimap this often (seconds): plenty for something that small. */
const REDRAW = 1 / 30;
/** A pin you dropped yourself clears once you're this close to it (meters). */
const ARRIVED = 6;
/** Work out the way there again once you've gone this far (meters). */
const REROUTE = 3;
const FONT = '"Arial Rounded MT Bold", "Nunito", "Segoe UI", sans-serif';

export interface MapPin extends Point {
  label: string;
  /** Who set it: you (cleared when you arrive) or a job (cleared by the job). */
  by: 'you' | 'job';
}

/** Further than any map shows (picture pixels). */
const FAR = 4000;

export class TownMap {
  private readonly mini = h('canvas', { className: 'minimap-canvas' });
  private readonly miniEl: HTMLElement;
  /** Where you are, on a tag at the minimap's foot (or how far the pin is). */
  private readonly tag = h('div', { className: 'minimap-tag' });
  /** The minimap's zoom, eased toward what suits your speed, and where you last were. */
  private zoom = miniZoom(0);
  private speed = 0;
  private was: Point | null = null;
  private readonly big = h('canvas', { className: 'town-map-canvas' });
  private readonly bigEl: HTMLElement;
  private readonly bigNote = h('div', { className: 'town-map-note' });
  private picture: HTMLCanvasElement | null = null;
  private pin: MapPin | null = null;
  private sinceDraw = REDRAW;
  private last = { you: { x: 0, z: 0 }, yaw: 0, others: [] as Point[] };
  /** Where the big map's picture sits on its canvas: offset and scale (CSS px per picture px). */
  private bigFit = { x: 0, y: 0, k: 1 };
  /** The big map's view: the picture point at its middle, and how far it's zoomed in. */
  private view = { cx: PICTURE.w / 2, cy: PICTURE.h / 2, zoom: 1 };
  /** A drag on the big map: where it started, and whether it moved (then it isn't a click). */
  private drag: { x: number; y: number; cx: number; cy: number; moved: boolean } | null = null;
  /** The place the pointer's over on the big map. */
  private hover: Landmark | null = null;

  constructor(parent: HTMLElement) {
    this.miniEl = h(
      'div',
      {
        className: 'minimap',
        hidden: true,
        title: 'Map (M)',
        onclick: () => this.openBig(),
      },
      this.mini,
      this.tag,
    );
    this.bigEl = h(
      'div',
      { className: 'panel town-map', hidden: true },
      h(
        'div',
        { className: 'town-map-head' },
        h('h2', {}, '🗺️ Chip Town'),
        h('button', { className: 'btn small', onclick: () => this.closeBig() }, 'Close'),
      ),
      this.big,
      this.bigNote,
    );
    this.big.addEventListener('click', (e) => this.onBigClick(e));
    this.big.addEventListener('wheel', (e) => this.onBigWheel(e), { passive: false });
    this.big.addEventListener('pointerdown', (e) => {
      this.drag = { x: e.clientX, y: e.clientY, cx: this.view.cx, cy: this.view.cy, moved: false };
    });
    this.big.addEventListener('pointermove', (e) => this.onBigMove(e));
    const endDrag = () => {
      // Let the click that ends a drag see it was a drag, then forget it.
      setTimeout(() => (this.drag = null));
    };
    this.big.addEventListener('pointerup', endDrag);
    this.big.addEventListener('pointerleave', () => {
      this.drag = null;
      this.hover = null;
    });
    parent.append(this.miniEl, this.bigEl);
  }

  get bigOpen(): boolean {
    return !this.bigEl.hidden;
  }

  /** Show or hide the minimap (in a lobby, and not sat at a table). */
  show(visible: boolean): void {
    this.miniEl.hidden = !visible;
    if (!visible) this.closeBig();
  }

  openBig(): void {
    this.bigEl.hidden = false;
    this.drawBig();
  }

  closeBig(): void {
    this.bigEl.hidden = true;
  }

  toggleBig(): void {
    if (this.bigOpen) this.closeBig();
    else this.openBig();
  }

  /** Your own house, if you have one. */
  home: Point | null = null;
  /** Your own car, if it's out in town and you're not in it. */
  car: Point | null = null;
  /** Other players driving their own cars. */
  drivers: Point[] = [];
  /** Police cars after somebody. */
  police: Point[] = [];
  /** Other players up in the air. */
  pilots: Point[] = [];
  /** Other players out in boats. */
  skippers: Point[] = [];
  private get riders(): Array<[icon: string, Point[]]> {
    return [
      ['🚘', this.drivers],
      ['✈️', this.pilots],
      ['🚤', this.skippers],
      [performance.now() % 700 < 350 ? '🚓' : '🚨', this.police],
    ];
  }
  private get places(): Landmark[] {
    return [
      ...LANDMARKS,
      ...(this.home ? [{ ...this.home, icon: '🏠', name: 'Home' }] : []),
      ...(this.car ? [{ ...this.car, icon: '🚙', name: 'Your car' }] : []),
    ];
  }

  /** Up in the air, or out at sea: the way there is straight. */
  flying = false;
  private way: { points: Point[]; from: Point; flying: boolean } | null = null;

  /** The way to the waypoint, from where you are. */
  private route(): Point[] {
    const { you } = this.last;
    if (!this.pin) return [];
    if (
      !this.way ||
      this.way.flying !== this.flying ||
      Math.hypot(this.way.from.x - you.x, this.way.from.z - you.z) > REROUTE
    ) {
      const points = this.flying ? [you, this.pin] : routeTo(you, this.pin);
      this.way = { points, from: you, flying: this.flying };
    }
    return [you, ...this.way.points.slice(1)];
  }

  /** Mark where to go (a job's next stop), or clear it. */
  setPin(pin: MapPin | null): void {
    this.pin = pin;
    this.way = null;
    this.sinceDraw = REDRAW;
    if (this.bigOpen) this.drawBig();
  }

  get currentPin(): MapPin | null {
    return this.pin;
  }

  /** Per frame: where you are, the camera's yaw, and the other players. */
  update(you: Point, yaw: number, others: Point[], dt: number): void {
    this.last = { you: { x: you.x, z: you.z }, yaw, others };
    if (this.was && dt > 0) {
      const v = Math.hypot(you.x - this.was.x, you.z - this.was.z) / dt;
      // (A jump from place to place isn't speed.)
      if (v < 80) this.speed += (v - this.speed) * Math.min(1, dt * 2);
    }
    this.was = { x: you.x, z: you.z };
    this.zoom += (miniZoom(this.speed) - this.zoom) * Math.min(1, dt * 1.5);
    if (this.pin?.by === 'you' && Math.hypot(this.pin.x - you.x, this.pin.z - you.z) < ARRIVED)
      this.setPin(null);
    if (this.miniEl.hidden) return;
    this.sinceDraw += dt;
    if (this.sinceDraw < REDRAW) return;
    this.sinceDraw = 0;
    this.drawMini();
    if (this.bigOpen) this.drawBig();
  }

  private townPicture(): HTMLCanvasElement {
    return (this.picture ??= drawTownPicture());
  }

  /** Size a canvas for the screen's pixel ratio; returns its context, scaled to CSS pixels. */
  private fit(canvas: HTMLCanvasElement, w: number, hgt: number): CanvasRenderingContext2D {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(hgt * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(hgt * ratio);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${hgt}px`;
    }
    const c = canvas.getContext('2d')!;
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    return c;
  }

  private drawMini(): void {
    const S = MINI_SIZE;
    const R = S / 2;
    const edge = R - RIM;
    const c = this.fit(this.mini, S, S);
    const { you, yaw, others } = this.last;
    const zoom = this.zoom;
    c.clearRect(0, 0, S, S);
    c.save();
    c.beginPath();
    c.arc(R, R, edge, 0, Math.PI * 2);
    c.clip();
    c.fillStyle = MAP_COLORS.grass;
    c.fillRect(0, 0, S, S);
    // The town, turned so the camera's view is up, with you in the middle.
    const at = toPicture(you);
    c.translate(R, R);
    c.rotate(mapTurn(yaw));
    c.scale(zoom / MAP_SCALE, zoom / MAP_SCALE);
    c.translate(-at.px, -at.py);
    c.fillStyle = MAP_COLORS.water;
    c.fillRect(OPEN_SEA, -FAR, FAR, FAR * 3);
    c.imageSmoothingQuality = 'high';
    c.drawImage(this.townPicture(), 0, 0);
    // The way to the waypoint, along the streets.
    wayLine(c, this.route().map(toPicture), (5.5 * MAP_SCALE) / zoom);
    c.restore();
    viewCone(c, R, R, -Math.PI / 2, edge * 0.8);
    const spot = (p: Point) => {
      const s = onMinimap(p, you, yaw, zoom);
      return { x: R + s.sx, y: R + s.sy, d: Math.hypot(s.sx, s.sy) };
    };
    // Places, upright, if they're on the map; small ones first, so the big ones are on top.
    const order = [...this.places].sort((a, b) => Number(!!b.minor) - Number(!!a.minor));
    for (const l of order) {
      if (l.minor && Math.hypot(l.x - you.x, l.z - you.z) > MINOR_NEAR) continue;
      const s = spot(l);
      const r = l.minor ? 10 : 13;
      if (s.d < edge - r) badge(c, l.icon, s.x, s.y, r);
    }
    // Other players.
    for (const o of others) {
      const s = spot(o);
      if (s.d < edge - 5) dot(c, s.x, s.y, 4, '#4fd8ff');
    }
    for (const [icon, list] of this.riders)
      for (const o of list) {
        const s = spot(o);
        if (s.d < edge - 9) badge(c, icon, s.x, s.y, 9);
      }
    // Darker toward the rim, like looking down through glass.
    const shade = c.createRadialGradient(R, R, edge * 0.62, R, R, edge);
    shade.addColorStop(0, 'rgba(16, 10, 30, 0)');
    shade.addColorStop(1, 'rgba(16, 10, 30, 0.42)');
    c.beginPath();
    c.arc(R, R, edge, 0, Math.PI * 2);
    c.fillStyle = shade;
    c.fill();
    this.drawRim(c, R, edge);
    // Your car, if it's off the edge: on the rim, the way to go.
    if (this.car) {
      const rim = onRim(onMinimap(this.car, you, yaw, zoom), edge - 13);
      if (rim.clipped) badge(c, '🚙', R + rim.sx, R + rim.sy, 10);
    }
    // The waypoint: where it is, or on the rim, on the side it's on.
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    if (this.pin) {
      const s = onMinimap(this.pin, you, yaw, zoom);
      const rim = onRim(s, edge - 7);
      waypointMark(c, R + rim.sx, R + rim.sy, rim.clipped ? 11 : 10, performance.now() / 1000);
    }
    // North, on the rim.
    const n = onRim(onMinimap({ x: you.x, z: you.z + 1e4 }, you, yaw, zoom), edge - 1);
    c.beginPath();
    c.arc(R + n.sx, R + n.sy, 8.5, 0, Math.PI * 2);
    c.fillStyle = '#231536';
    c.fill();
    c.lineWidth = 1.5;
    c.strokeStyle = '#ffd02e';
    c.stroke();
    c.font = `900 11px ${FONT}`;
    c.fillStyle = '#ffffff';
    c.fillText('N', R + n.sx, R + n.sy + 0.5);
    // You: always facing up the screen, the way the camera looks.
    youMark(c, R, R, -Math.PI / 2);
    // The tag: how far the pin is, or where you are.
    const text = this.pin
      ? `📍 ${distanceText(Math.hypot(this.pin.x - you.x, this.pin.z - you.z))}`
      : (placeName(you) ?? 'Chip Town');
    if (this.tag.textContent !== text) this.tag.textContent = text;
  }

  /** The minimap's rim: a dark band with a gold ring inside it, lit from above. */
  private drawRim(c: CanvasRenderingContext2D, R: number, edge: number): void {
    const ring = (r: number, width: number, top: string, bottom: string) => {
      const g = c.createLinearGradient(0, R - r, 0, R + r);
      g.addColorStop(0, top);
      g.addColorStop(1, bottom);
      c.beginPath();
      c.arc(R, R, r, 0, Math.PI * 2);
      c.lineWidth = width;
      c.strokeStyle = g;
      c.stroke();
    };
    ring(edge + RIM / 2 - 0.5, RIM, '#4a3566', '#1c1030');
    ring(edge + 0.5, 2, '#ffe48a', '#c98a1a');
  }

  /** The big map's canvas size, and its picture scale at zoom 1. */
  private bigSize(): { w: number; hgt: number; base: number } {
    const w = Math.min(window.innerWidth - 80, 900);
    const hgt = Math.min(window.innerHeight - 170, (w * PICTURE.h) / PICTURE.w);
    return { w, hgt, base: Math.min(w / PICTURE.w, hgt / PICTURE.h) };
  }

  /** Keep the view on the picture: never panned off its edge. */
  private clampView(): void {
    const { w, hgt, base } = this.bigSize();
    const k = base * this.view.zoom;
    const keep = (c: number, size: number, span: number) =>
      span * k <= size ? span / 2 : Math.min(span - size / 2 / k, Math.max(size / 2 / k, c));
    this.view.cx = keep(this.view.cx, w, PICTURE.w);
    this.view.cy = keep(this.view.cy, hgt, PICTURE.h);
  }

  private drawBig(): void {
    const { w, hgt, base } = this.bigSize();
    this.clampView();
    const c = this.fit(this.big, w, hgt);
    const k = base * this.view.zoom;
    const ox = w / 2 - this.view.cx * k;
    const oy = hgt / 2 - this.view.cy * k;
    this.bigFit = { x: ox, y: oy, k };
    c.fillStyle = MAP_COLORS.grass;
    c.fillRect(0, 0, w, hgt);
    c.fillStyle = MAP_COLORS.water;
    c.fillRect(ox + OPEN_SEA * k, 0, w, hgt);
    c.imageSmoothingQuality = 'high';
    c.drawImage(this.townPicture(), ox, oy, PICTURE.w * k, PICTURE.h * k);
    const spot = (p: Point) => {
      const { px, py } = toPicture(p);
      return { x: ox + px * k, y: oy + py * k };
    };
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    // Street names, along their streets, faint.
    c.font = `800 ${Math.round(10 + this.view.zoom)}px ${FONT}`;
    for (const s of streetLabels()) {
      const p = spot(s);
      c.save();
      c.translate(p.x, p.y);
      if (s.along === 'z') c.rotate(-Math.PI / 2);
      // Cased in the road's own color, so the line down its middle doesn't run through them.
      c.lineWidth = 5;
      c.lineJoin = 'round';
      c.strokeStyle = MAP_COLORS.road;
      c.strokeText(s.name, 0, 0);
      c.fillStyle = 'rgba(255, 255, 255, 0.88)';
      c.fillText(s.name, 0, 0);
      c.restore();
    }
    // The places: big ones first. A small one whose icon would sit on a bigger one's waits
    // till you zoom in.
    const order = [...this.places].sort((a, b) => Number(!!a.minor) - Number(!!b.minor));
    const icons: Box[] = [];
    const shown: Array<{ l: Landmark; x: number; y: number }> = [];
    for (const l of order) {
      const p = spot(l);
      const size = l.minor ? 18 : 26;
      const box = { x: p.x - size / 2, y: p.y - size / 2, w: size, h: size };
      if (
        l.minor &&
        icons.some((b) => Math.abs(b.x - box.x) < size && Math.abs(b.y - box.y) < size)
      )
        continue;
      icons.push(box);
      shown.push({ l, ...p });
      badge(c, l.icon, p.x, p.y, size / 2, l === this.hover);
    }
    // Their names where there's room (none overlapping); small places' once zoomed in.
    c.font = `800 11px ${FONT}`;
    const named = shown.filter((s) => !s.l.minor || this.view.zoom >= NAME_MINOR_AT);
    const boxes = placeLabels(
      named.map((s) => ({ x: s.x, y: s.y, w: c.measureText(s.l.name).width + 12, h: 17 })),
      icons,
      16,
    );
    named.forEach((s, i) => {
      const b = boxes[i];
      if (b && s.l !== this.hover) label(c, s.l.name, b, false);
    });
    // The place you're pointing at, named whatever else is there.
    if (this.hover) {
      const p = spot(this.hover);
      const wd = c.measureText(this.hover.name).width + 10;
      label(c, this.hover.name, { x: p.x - wd / 2, y: p.y - 34, w: wd, h: 18 }, true);
    }
    const { you, yaw, others } = this.last;
    wayLine(
      c,
      this.route().map((p) => {
        const { x, y } = spot(p);
        return { px: x, py: y };
      }),
      5,
    );
    for (const o of others) {
      const p = spot(o);
      dot(c, p.x, p.y, 4.5, '#4fd8ff');
    }
    for (const [icon, list] of this.riders)
      for (const o of list) {
        const p = spot(o);
        badge(c, icon, p.x, p.y, 10);
      }
    if (this.pin) {
      const p = spot(this.pin);
      waypointMark(c, p.x, p.y, 12, performance.now() / 1000);
    }
    // You, pointing the way the camera looks: (−sin yaw, −cos yaw) in the world, which is
    // (sin yaw, cos yaw) on screen (+x runs left, +z up).
    const me = spot(you);
    const facing = Math.atan2(Math.cos(yaw), Math.sin(yaw));
    viewCone(c, me.x, me.y, facing, 46);
    youMark(c, me.x, me.y, facing);
    const help = 'scroll to zoom · drag to move';
    this.bigNote.textContent = this.pin
      ? `📍 ${this.pin.label}: ${distanceText(Math.hypot(this.pin.x - you.x, this.pin.z - you.z))} away · click it to clear · ${help} · M or Esc to close`
      : `Click to drop a pin · ${help} · M or Esc to close`;
  }

  /** Where a screen point on the big map is on the picture. */
  private pictureAt(e: MouseEvent): { px: number; py: number } {
    const box = this.big.getBoundingClientRect();
    const { x: ox, y: oy, k } = this.bigFit;
    return { px: (e.clientX - box.left - ox) / k, py: (e.clientY - box.top - oy) / k };
  }

  private onBigWheel(e: WheelEvent): void {
    e.preventDefault();
    const factor = e.deltaY < 0 ? BIG_ZOOM.step : 1 / BIG_ZOOM.step;
    this.view = zoomAbout(this.view, factor, this.pictureAt(e));
    this.drawBig();
  }

  private onBigMove(e: PointerEvent): void {
    const d = this.drag;
    if (d && e.buttons) {
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      if (Math.hypot(dx, dy) > 4) d.moved = true;
      if (d.moved) {
        this.view.cx = d.cx - dx / this.bigFit.k;
        this.view.cy = d.cy - dy / this.bigFit.k;
        this.big.style.cursor = 'grabbing';
        this.drawBig();
        return;
      }
    }
    this.big.style.cursor = '';
    // Name the place under the pointer.
    const { px, py } = this.pictureAt(e);
    const { k } = this.bigFit;
    let best: Landmark | null = null;
    let bestD = HOVER_PX;
    for (const l of this.places) {
      const p = toPicture(l);
      const dpx = Math.hypot(p.px - px, p.py - py) * k;
      if (dpx < bestD) {
        best = l;
        bestD = dpx;
      }
    }
    if (best !== this.hover) {
      this.hover = best;
      this.drawBig();
    }
  }

  private onBigClick(e: MouseEvent): void {
    if (this.drag?.moved) return; // the end of a drag, not a click
    const { k } = this.bigFit;
    const { px, py } = this.pictureAt(e);
    const p = { x: MAP_BOUNDS.maxX - px / MAP_SCALE, z: MAP_BOUNDS.maxZ - py / MAP_SCALE };
    if (!onMap(p)) return;
    // Clicking your pin again clears it.
    if (this.pin && Math.hypot(this.pin.x - p.x, this.pin.z - p.z) < 8 / (k * MAP_SCALE) + 3) {
      this.setPin(null);
      return;
    }
    const near = this.places.find((l) => Math.hypot(l.x - p.x, l.z - p.z) < 10);
    const at = near ?? p;
    this.setPin({ x: at.x, z: at.z, label: near?.name ?? 'Your pin', by: 'you' });
  }
}

/** A name in a dark rounded box (gold when it's the one you're pointing at). */
function label(c: CanvasRenderingContext2D, text: string, b: Box, hot: boolean): void {
  c.beginPath();
  c.roundRect(b.x, b.y, b.w, b.h, 6);
  c.fillStyle = hot ? 'rgba(255, 216, 77, 0.95)' : 'rgba(26, 16, 38, 0.86)';
  c.fill();
  c.fillStyle = hot ? '#1a1026' : '#ffffff';
  c.fillText(text, b.x + b.w / 2, b.y + b.h / 2 + 1);
}

function dot(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = color;
  c.fill();
  c.lineWidth = 1.8;
  c.strokeStyle = '#ffffff';
  c.stroke();
}
