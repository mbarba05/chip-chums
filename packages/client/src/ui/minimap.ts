/**
 * The town map: a round minimap in the corner that turns with the camera (the
 * way you're looking is always up), and a full map of the town, north up,
 * opened with M or by clicking the minimap.
 *
 * Both show the places worth knowing (the casino, Chip Downs, the speedway, the
 * shops) and the other players. A pin marks where you're headed: click the big
 * map to drop one (it clears when you get there), or a job can set one for you
 * (see setPin). Off the minimap's edge, the pin sits on the rim, pointing the way.
 */
import { h } from './dom';
import { drawTownPicture, streetLabels } from './mapArt';
import {
  BIG_ZOOM,
  LANDMARKS,
  MAP_BOUNDS,
  MAP_SCALE,
  PICTURE,
  distanceText,
  mapTurn,
  onMap,
  onMinimap,
  onRim,
  placeLabels,
  toPicture,
  zoomAbout,
  type Box,
  type Landmark,
  type Point,
} from './mapLogic';

/** The minimap's size on screen (CSS pixels), and how many of them to a meter. */
const MINI_SIZE = 190;
const MINI_ZOOM = 1.6;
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
const FONT = '"Arial Rounded MT Bold", "Nunito", "Segoe UI", sans-serif';
const EMOJI = '"Segoe UI Emoji", "Apple Color Emoji", sans-serif';

export interface MapPin extends Point {
  label: string;
  /** Who set it: you (cleared when you arrive) or a job (cleared by the job). */
  by: 'you' | 'job';
}

export class TownMap {
  private readonly mini = h('canvas', { className: 'minimap-canvas' });
  private readonly miniEl: HTMLElement;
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

  /** Mark where to go (a job's next stop), or clear it. */
  setPin(pin: MapPin | null): void {
    this.pin = pin;
    this.sinceDraw = REDRAW;
    if (this.bigOpen) this.drawBig();
  }

  get currentPin(): MapPin | null {
    return this.pin;
  }

  /** Per frame: where you are, the camera's yaw, and the other players. */
  update(you: Point, yaw: number, others: Point[], dt: number): void {
    this.last = { you: { x: you.x, z: you.z }, yaw, others };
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
    const c = this.fit(this.mini, S, S);
    const { you, yaw, others } = this.last;
    c.clearRect(0, 0, S, S);
    c.save();
    c.beginPath();
    c.arc(R, R, R, 0, Math.PI * 2);
    c.clip();
    c.fillStyle = '#1a1026';
    c.fillRect(0, 0, S, S);
    // The town, turned so the camera's view is up, with you in the middle.
    const at = toPicture(you);
    c.translate(R, R);
    c.rotate(mapTurn(yaw));
    c.scale(MINI_ZOOM / MAP_SCALE, MINI_ZOOM / MAP_SCALE);
    c.translate(-at.px, -at.py);
    c.drawImage(this.townPicture(), 0, 0);
    c.restore();

    const spot = (p: Point) => {
      const s = onMinimap(p, you, yaw, MINI_ZOOM);
      return { x: R + s.sx, y: R + s.sy, d: Math.hypot(s.sx, s.sy) };
    };
    // Places, upright, if they're on the map.
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (const l of LANDMARKS) {
      if (l.minor && Math.hypot(l.x - you.x, l.z - you.z) > MINOR_NEAR) continue;
      const s = spot(l);
      if (s.d > R - 12) continue;
      // On a dark disc, so it reads over roofs and roads alike.
      const r = l.minor ? 8 : 10;
      dot(c, s.x, s.y, r, 'rgba(26, 16, 38, 0.7)');
      c.font = `${l.minor ? 10 : 13}px ${EMOJI}`;
      c.fillText(l.icon, s.x, s.y + 1);
    }
    // Other players: little white dots.
    for (const o of others) {
      const s = spot(o);
      if (s.d > R - 4) continue;
      dot(c, s.x, s.y, 3.5, '#ffffff');
    }
    // The pin, or an arrow on the rim pointing at it.
    if (this.pin) {
      const s = onMinimap(this.pin, you, yaw, MINI_ZOOM);
      const rim = onRim(s, R - 12);
      if (rim.clipped) arrow(c, R + rim.sx, R + rim.sy, Math.atan2(rim.sy, rim.sx), '#ffd84d');
      else pinMark(c, R + rim.sx, R + rim.sy);
    }
    // North, on the rim.
    const n = onRim(onMinimap({ x: you.x, z: you.z + 1e4 }, you, yaw, MINI_ZOOM), R - 11);
    c.font = `900 13px ${FONT}`;
    c.lineWidth = 3;
    c.strokeStyle = '#1a1026';
    c.strokeText('N', R + n.sx, R + n.sy);
    c.fillStyle = '#ffd84d';
    c.fillText('N', R + n.sx, R + n.sy);
    // You: always facing up the screen, the way the camera looks.
    arrow(c, R, R, -Math.PI / 2, '#ff4fa3');
    if (this.pin) {
      const far = Math.hypot(this.pin.x - you.x, this.pin.z - you.z);
      c.font = `800 12px ${FONT}`;
      c.lineWidth = 3;
      c.strokeText(distanceText(far), R, S - 16);
      c.fillStyle = '#ffffff';
      c.fillText(distanceText(far), R, S - 16);
    }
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
    c.fillStyle = '#1a1026';
    c.fillRect(0, 0, w, hgt);
    c.imageSmoothingEnabled = this.view.zoom < 2.5;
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
      c.fillStyle = 'rgba(255, 255, 255, 0.55)';
      c.fillText(s.name, 0, 0);
      c.restore();
    }
    // The places: big ones first. A small one whose icon would sit on a bigger one's waits
    // till you zoom in.
    const order = [...LANDMARKS].sort((a, b) => Number(!!a.minor) - Number(!!b.minor));
    const icons: Box[] = [];
    const shown: Array<{ l: Landmark; x: number; y: number }> = [];
    for (const l of order) {
      const p = spot(l);
      const size = l.minor ? 14 : 20;
      const box = { x: p.x - size / 2, y: p.y - size / 2, w: size, h: size };
      if (
        l.minor &&
        icons.some((b) => Math.abs(b.x - box.x) < size && Math.abs(b.y - box.y) < size)
      )
        continue;
      icons.push(box);
      shown.push({ l, ...p });
      dot(c, p.x, p.y, size / 2 + 3, 'rgba(26, 16, 38, 0.65)');
      c.font = `${size - 2}px ${EMOJI}`;
      c.fillText(l.icon, p.x, p.y + 1);
    }
    // Their names where there's room (none overlapping); small places' once zoomed in.
    c.font = `800 11px ${FONT}`;
    const named = shown.filter((s) => !s.l.minor || this.view.zoom >= NAME_MINOR_AT);
    const boxes = placeLabels(
      named.map((s) => ({ x: s.x, y: s.y, w: c.measureText(s.l.name).width + 8, h: 15 })),
      icons,
    );
    named.forEach((s, i) => {
      const b = boxes[i];
      if (b && s.l !== this.hover) label(c, s.l.name, b, false);
    });
    // The place you're pointing at, named whatever else is there.
    if (this.hover) {
      const p = spot(this.hover);
      const wd = c.measureText(this.hover.name).width + 10;
      label(c, this.hover.name, { x: p.x - wd / 2, y: p.y - 30, w: wd, h: 17 }, true);
    }
    const { you, yaw, others } = this.last;
    for (const o of others) {
      const p = spot(o);
      dot(c, p.x, p.y, 4, '#ffffff');
    }
    if (this.pin) {
      const p = spot(this.pin);
      pinMark(c, p.x, p.y);
    }
    // You, pointing the way the camera looks: (−sin yaw, −cos yaw) in the world, which is
    // (sin yaw, cos yaw) on screen (+x runs left, +z up).
    const me = spot(you);
    arrow(c, me.x, me.y, Math.atan2(Math.cos(yaw), Math.sin(yaw)), '#ff4fa3');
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
    for (const l of LANDMARKS) {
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
    const near = LANDMARKS.find((l) => Math.hypot(l.x - p.x, l.z - p.z) < 10);
    const at = near ?? p;
    this.setPin({ x: at.x, z: at.z, label: near?.name ?? 'Your pin', by: 'you' });
  }
}

/** A name in a dark rounded box (gold when it's the one you're pointing at). */
function label(c: CanvasRenderingContext2D, text: string, b: Box, hot: boolean): void {
  c.beginPath();
  c.roundRect(b.x, b.y, b.w, b.h, 6);
  c.fillStyle = hot ? 'rgba(255, 216, 77, 0.95)' : 'rgba(26, 16, 38, 0.78)';
  c.fill();
  c.fillStyle = hot ? '#1a1026' : '#fff3a8';
  c.fillText(text, b.x + b.w / 2, b.y + b.h / 2 + 1);
}

function dot(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = color;
  c.fill();
  c.lineWidth = 1.5;
  c.strokeStyle = '#1a1026';
  c.stroke();
}

/** An arrowhead at (x, y), pointing at `angle` (radians, screen space). */
function arrow(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  color: string,
): void {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.beginPath();
  c.moveTo(9, 0);
  c.lineTo(-7, -7);
  c.lineTo(-3, 0);
  c.lineTo(-7, 7);
  c.closePath();
  c.fillStyle = color;
  c.fill();
  c.lineWidth = 2;
  c.strokeStyle = '#1a1026';
  c.stroke();
  c.restore();
}

/** A map pin: a gold drop with its point at (x, y). */
function pinMark(c: CanvasRenderingContext2D, x: number, y: number): void {
  c.beginPath();
  c.arc(x, y - 13, 7, Math.PI, 0);
  c.lineTo(x, y);
  c.closePath();
  c.fillStyle = '#ffd84d';
  c.fill();
  c.lineWidth = 2;
  c.strokeStyle = '#1a1026';
  c.stroke();
  dot(c, x, y - 13, 2.5, '#1a1026');
}
