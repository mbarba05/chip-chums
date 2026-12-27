/**
 * The ring toss on the pier (see the shared pier.ts): aim with the mouse (or A and D), hold to
 * wind up and let go to throw. The server says where each ring lands, and everyone near sees
 * it fly; this draws the rings, the gold bottle, the keeper, and your power meter.
 */
import {
  RINGS,
  RING_GAP_MS,
  RING_KEEPER,
  RING_ROWS,
  RING_STALL,
  meterAt,
  powerFor,
  ringBottles,
  ringLands,
  ringPoints,
  type ClientMessage,
  type RingRoundView,
  type ServerMessage,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { sound } from '../audio/sound';
import { showBubble } from '../characters/bubble';
import { buildCharacter } from '../characters/character';
import type { CameraShot } from '../engine/orbitCamera';
import type { Input } from '../engine/input';
import type { Connection } from '../net/connection';
import { noOutline, toon } from '../style/toon';
import { h } from '../ui/dom';
import { BOTTLE, bottlePlace, bottleShape } from './ringStall';

type Thrown = Extract<ServerMessage, { type: 'ringThrown' }>;
type Result = Extract<ServerMessage, { type: 'ringResult' }>;

const FLIGHT = 0.65;
const SEEN = 70;
const LINES = {
  gold: ['The gold one!! Take the bear.', 'Nobody ever gets that one!'],
  good: ['You’ve done this before.', 'Nice arm!'],
  bad: ['So close! Another go?', 'The bottles are totally fair.', 'It’s all in the wrist.'],
};
const pick = (lines: readonly string[]) => lines[Math.floor(Math.random() * lines.length)]!;

interface Ring {
  mesh: THREE.Mesh;
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  hit: boolean;
  landed: boolean;
}

export class RingToss {
  readonly group = new THREE.Group();
  private readonly gold: THREE.Mesh;
  private readonly keeper = buildCharacter({
    species: 'fox',
    fur: '#e8803a',
    outfit: '#e8414b',
    top: 'jacket',
    hat: 'cap',
    hatColor: '#4b8bff',
  });
  private readonly ringShape = new THREE.TorusGeometry(0.13, 0.022, 8, 24).rotateX(Math.PI / 2);
  private readonly paint = toon('#ff5fb0');
  /** The ring in your paw, and a faint line across to where it's going. */
  private readonly inHand = new THREE.Mesh(this.ringShape, this.paint);
  private readonly guide = new THREE.Mesh(
    new THREE.PlaneGeometry(0.035, 2.3).rotateX(-Math.PI / 2),
    noOutline(
      new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.4,
        depthTest: false,
      }),
    ),
  );
  private rings: Ring[] = [];
  private round: RingRoundView | null = null;
  private me: string | null = null;
  /** -1 to 1, where the mouse is; and with the hand's wobble. */
  private mouse = 0;
  private aim = 0;
  /** performance.now() when the throw was wound up from, if it is; and when the last one went. */
  private windAt: number | null = null;
  private thrownAt = 0;
  /** Out of rings, but the last one's still in the air: keep watching till then. */
  private watchUntil = 0;
  private held = false;
  private readonly fill = h('div', { className: 'ring-fill' });
  private readonly meter = h('div', { className: 'ring-meter', hidden: true });
  private readonly hud = h('div', { className: 'range-hud', hidden: true });
  private readonly card = h('div', { className: 'range-card', hidden: true });
  private cardUntil = 0;

  constructor(
    scene: THREE.Scene,
    canvas: HTMLElement,
    ui: HTMLElement,
    private readonly send: (message: ClientMessage) => void,
  ) {
    this.group.name = 'ring-toss';
    this.gold = new THREE.Mesh(
      bottleShape(),
      toon('#ffc83d', { emissive: '#7a4a00', emissiveIntensity: 0.4 }),
    );
    this.keeper.root.position.set(RING_KEEPER.x, 0, RING_KEEPER.z);
    this.keeper.root.rotation.y = Math.PI;
    this.group.add(this.gold, this.keeper.root, this.inHand, this.guide);
    this.inHand.visible = this.guide.visible = false;
    this.placeGold(0);
    scene.add(this.group);
    // Where on the meter each row is.
    const names = ['1', '2', '★'];
    this.meter.append(
      this.fill,
      ...RING_ROWS.map((r, i) => {
        const band = h('div', { className: 'ring-band' }, names[i]!);
        band.style.bottom = `${powerFor(r.d - r.near) * 100}%`;
        band.style.height = `${(powerFor(r.d + r.near) - powerFor(r.d - r.near)) * 100}%`;
        return band;
      }),
    );
    ui.append(this.meter, this.hud, this.card);
    canvas.addEventListener('mousemove', (e) => {
      if (this.playing) this.mouse = Math.max(-1, Math.min(1, (e.clientX / innerWidth - 0.5) * 3));
    });
    canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0 && this.playing) this.held = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.held = false;
    });
    window.addEventListener('blur', () => {
      this.held = false;
      this.windAt = null;
    });
  }

  listen(conn: Connection, me: () => string | null): void {
    conn.on('ringRound', (m) => {
      this.me = me();
      const was = this.round;
      this.round = m.round;
      if (m.round && (!was || was.playerId !== m.round.playerId || m.round.left > was.left)) {
        this.clearRings();
        this.placeGold(m.round.gold);
        if (this.playing) {
          this.card.hidden = true;
          this.held = false;
          this.windAt = null;
          this.mouse = 0;
          sound.play('yourTurn');
        }
      }
    });
    conn.on('ringThrown', (m) => this.fly(m));
    conn.on('ringResult', (m) => this.result(m));
  }

  reset(): void {
    this.round = null;
    this.watchUntil = 0;
    this.clearRings();
    this.card.hidden = true;
    this.hideHud();
  }

  /** It's you throwing. */
  get playing(): boolean {
    return !!this.round && this.round.playerId === this.me;
  }

  /** Throwing, or watching the last one land: the camera stays over the counter. */
  get busy(): boolean {
    return this.playing || performance.now() < this.watchUntil;
  }

  /** The gold bottle, and where it is this round. */
  private placeGold(u: number): void {
    const { x, y, z } = bottlePlace(ringBottles(u).at(-1)!);
    this.gold.position.set(x, y, z);
  }

  private clearRings(): void {
    for (const r of this.rings) this.group.remove(r.mesh);
    this.rings = [];
  }

  /** Over the counter, looking down on the bottles. */
  shot(): CameraShot {
    const { x, front } = RING_STALL;
    return {
      position: new THREE.Vector3(x, 2.45, front - 1.5),
      lookAt: new THREE.Vector3(x, 1.15, front + 1.4),
    };
  }

  // ---------------------------------------------------------------- throwing

  /** While it's your round: aim, wind up, throw. */
  controls(input: Input, dt: number, time: number): void {
    const r = this.round;
    if (!r || !this.playing) return;
    const key = (...codes: string[]) => (codes.some((c) => input.isDown(c)) ? 1 : 0);
    const turn = key('KeyD', 'ArrowRight') - key('KeyA', 'ArrowLeft');
    this.mouse = Math.max(-1, Math.min(1, this.mouse + turn * dt * 0.8));
    // Nobody's paw is perfectly still.
    this.aim = Math.max(-1, Math.min(1, this.mouse + Math.sin(time * 1.9) * 0.045));
    const now = performance.now();
    const holding = this.held || input.isDown('Space');
    // (A moment to pick up the next ring.)
    const ready = r.left > 0 && now - this.thrownAt > RING_GAP_MS + 150;
    if (holding && this.windAt === null && ready) this.windAt = now;
    else if (!holding && this.windAt !== null) {
      const power = meterAt(now - this.windAt);
      this.windAt = null;
      // (Just a tap: not a throw.)
      if (power > 0.04) {
        this.thrownAt = now;
        this.send({ type: 'ringThrow', aim: this.aim, power });
      }
    }
    const power = this.windAt === null ? 0 : meterAt(now - this.windAt);
    this.meter.hidden = this.hud.hidden = false;
    this.fill.style.height = `${power * 100}%`;
    this.hud.textContent = `${'⭕'.repeat(r.left)}${'·'.repeat(RINGS - r.left)}   ·   ⭐ ${r.score}\nAim, hold to wind up, let go to throw · Esc to stop`;
    const { x, front } = RING_STALL;
    this.inHand.visible = ready;
    this.inHand.position.set(x - this.aim * 0.62, 1.62 - power * 0.08, front - 0.45 - power * 0.12);
    this.guide.visible = ready;
    this.guide.position.set(x - this.aim * 1.7, 1.5, front + 1.45);
  }

  private hideHud(): void {
    this.meter.hidden = this.hud.hidden = true;
    this.inHand.visible = this.guide.visible = false;
    this.windAt = null;
  }

  private fly(m: Thrown): void {
    const at = ringLands(m.aim, m.power);
    const bottle = m.hit === null ? null : ringBottles(this.round?.gold ?? 0)[m.hit]!;
    const to = new THREE.Vector3();
    if (bottle) {
      const p = bottlePlace(bottle);
      to.set(p.x, p.y + BOTTLE.neck, p.z);
    } else {
      // On whichever shelf is under it, or the counter in front.
      const shelf = RING_ROWS.filter((r) => at.d > r.d - 0.34).at(-1);
      to.set(RING_STALL.x - at.u, (shelf?.y ?? 0.92) + 0.03, RING_STALL.front + at.d);
    }
    const mesh = new THREE.Mesh(this.ringShape, this.paint);
    mesh.castShadow = true;
    const from = new THREE.Vector3(RING_STALL.x - m.aim * 0.62, 1.62, RING_STALL.front - 0.45);
    this.group.add(mesh);
    this.rings.push({ mesh, from, to, t: 0, hit: m.hit !== null, landed: false });
    if (m.hit !== null && m.playerId === this.me) {
      const points = ringPoints(m.hit, this.round?.gold ?? 0);
      window.setTimeout(() => this.popup(points), FLIGHT * 1000);
    }
  }

  private popup(points: number): void {
    const el = h('div', { className: 'range-points' }, points >= 5 ? '🧸 GOLD!' : `+${points}`);
    el.style.left = '50%';
    el.style.top = '45%';
    this.hud.parentElement?.append(el);
    window.setTimeout(() => el.remove(), 900);
  }

  private result(m: Result): void {
    this.hideHud();
    const flying = this.rings.some((r) => !r.landed);
    const wait = flying ? FLIGHT * 1000 + 700 : 0;
    this.watchUntil = performance.now() + wait;
    // Once the last ring's come down.
    window.setTimeout(() => {
      if (this.playing) return;
      showBubble(this.keeper.root, {
        text: pick(m.plush ? LINES.gold : m.score >= 5 ? LINES.good : LINES.bad),
      });
      this.card.replaceChildren(
        h('strong', {}, m.plush ? '🧸 You won a giant plush!' : '⭕ That’s your round!'),
        h('div', { className: 'range-score' }, `${m.score}`),
        h('div', {}, `${m.hits} bottle${m.hits === 1 ? '' : 's'} ringed`),
        h(
          'div',
          { className: 'range-prize' },
          m.prize > 0 ? `+${m.prize} cash` : 'No prize this time',
        ),
        m.plush
          ? h(
              'div',
              { className: 'range-best' },
              'It’s free to pick up when you decorate your home',
            )
          : h('div', { className: 'range-best' }, `Best today: ${m.best}`),
        h('div', { className: 'range-again' }, 'E: another go · walk away to leave'),
      );
      this.card.hidden = false;
      this.cardUntil = performance.now() + 6000;
      sound.play(m.plush ? 'bigWin' : m.prize > 0 ? 'chips' : 'click');
    }, wait);
  }

  // ---------------------------------------------------------------- every frame

  update(time: number, dt: number, you: { x: number; z: number }): void {
    const { x, front } = RING_STALL;
    this.group.visible = Math.hypot(you.x - x, you.z - front) < SEEN;
    if (!this.card.hidden && performance.now() > this.cardUntil) this.card.hidden = true;
    if (!this.playing && !this.hud.hidden) this.hideHud();
    if (this.group.visible) this.keeper.animate(time, 0);
    for (const r of this.rings) {
      if (r.landed) continue;
      r.t = Math.min(1, r.t + dt / FLIGHT);
      const { position } = r.mesh;
      position.lerpVectors(r.from, r.to, r.t);
      position.y += Math.sin(r.t * Math.PI) * 0.75;
      r.mesh.rotation.y += dt * 9;
      // A miss comes down on its edge, and wobbles flat.
      r.mesh.rotation.z = r.hit ? 0 : Math.sin(r.t * 14) * 0.35 * (1 - r.t);
      if (r.t < 1) continue;
      r.landed = true;
      sound.play(r.hit ? 'go' : 'click', { at: { x, z: front, level: 0 } });
    }
  }
}
