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
  LANDMARKS,
  MAP_BOUNDS,
  MAP_SCALE,
  PICTURE,
  distanceText,
  mapTurn,
  onMap,
  onMinimap,
  onRim,
  toPicture,
  type Point,
} from './mapLogic';

/** The minimap's size on screen (CSS pixels), and how many of them to a meter. */
const MINI_SIZE = 190;
const MINI_ZOOM = 1.6;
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
    c.font = `15px ${EMOJI}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (const l of LANDMARKS) {
      const s = spot(l);
      if (s.d < R - 10) c.fillText(l.icon, s.x, s.y);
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

  private drawBig(): void {
    const w = Math.min(window.innerWidth - 80, 900);
    const hgt = Math.min(window.innerHeight - 170, (w * PICTURE.h) / PICTURE.w);
    const c = this.fit(this.big, w, hgt);
    const k = Math.min(w / PICTURE.w, hgt / PICTURE.h);
    const ox = (w - PICTURE.w * k) / 2;
    const oy = (hgt - PICTURE.h * k) / 2;
    this.bigFit = { x: ox, y: oy, k };
    c.fillStyle = '#1a1026';
    c.fillRect(0, 0, w, hgt);
    c.drawImage(this.townPicture(), ox, oy, PICTURE.w * k, PICTURE.h * k);
    const spot = (p: Point) => {
      const { px, py } = toPicture(p);
      return { x: ox + px * k, y: oy + py * k };
    };
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    // Street names, along their streets.
    c.font = `800 11px ${FONT}`;
    for (const s of streetLabels()) {
      const p = spot(s);
      c.save();
      c.translate(p.x, p.y);
      if (s.along === 'z') c.rotate(-Math.PI / 2);
      c.fillStyle = 'rgba(255, 255, 255, 0.75)';
      c.fillText(s.name, 0, 0);
      c.restore();
    }
    // Places, with their names.
    for (const l of LANDMARKS) {
      const p = spot(l);
      c.font = `20px ${EMOJI}`;
      c.fillText(l.icon, p.x, p.y);
      c.font = `800 11px ${FONT}`;
      c.lineWidth = 3;
      c.strokeStyle = '#1a1026';
      c.strokeText(l.name, p.x, p.y + 16);
      c.fillStyle = '#fff3a8';
      c.fillText(l.name, p.x, p.y + 16);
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
    this.bigNote.textContent = this.pin
      ? `📍 ${this.pin.label}: ${distanceText(Math.hypot(this.pin.x - you.x, this.pin.z - you.z))} away · click it to clear · M or Esc to close`
      : 'Click anywhere to drop a pin · M or Esc to close';
  }

  private onBigClick(e: MouseEvent): void {
    const box = this.big.getBoundingClientRect();
    const { x: ox, y: oy, k } = this.bigFit;
    const px = (e.clientX - box.left - ox) / k;
    const py = (e.clientY - box.top - oy) / k;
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
