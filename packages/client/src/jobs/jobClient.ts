/**
 * Your job, on this side: a card at the top of the screen with the valet
 * desk's list (every car that needs a valet, and who's on it), what to do
 * next, and how the tip's holding up; a bouncing arrow over the car (or the
 * guest) you need, and, once you're driving it, the spot to take it to lit
 * up on the ground. A mail carrier gets the round's addresses on the card, the
 * arrow over the nearest mailbox, and a pin on the map. A mover gets the family's
 * addresses, what's left to carry, and the arrow over the pile, the truck's back doors or the
 * new front door, whichever's next. The server hands out the work and pays for it; this
 * only shows it.
 */
import {
  CAR_MODELS,
  JOBS,
  MAILBOX_REACH,
  MAIL_TRUCK_REACH,
  MAIL_TRUCK_SPOT,
  canTossMail,
  MAIL_FEE,
  MOVE_ITEM_FEE,
  MOVE_ITEM_INFO,
  MOVE_REACH,
  MOVING_TRUCK_SPOT,
  HOUSES,
  moveBonus,
  moveSpot,
  truckDoors,
  mailBonus,
  mailboxFor,
  type Mailbox,
  VALET_BAYS,
  VALET_BAY_DEPTH,
  VALET_BAY_WIDTH,
  VALET_PICKUP,
  VALET_FEE,
  valetTip,
  type JobView,
  type ValetTask,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { sound } from '../audio/sound';
import { h } from '../ui/dom';
import { noOutline, toon } from '../style/toon';
import type { MapPin } from '../ui/minimap';
import type { InteractionPoint } from '../world/interactions';

export interface JobClientHost {
  me(): string | null;
  /** The car we're driving, if any. */
  drivingId(): string | null;
  /** Where a car is drawn now. */
  carAt(carId: string): { x: number; z: number; rotY: number } | undefined;
  toast(text: string): void;
  /** Where you are (for the nearest mailbox). */
  where(): { x: number; z: number };
}

/** A car's paint, as a word for the job card. */
function colorName(hex: string): string {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl, THREE.SRGBColorSpace);
  if (hsl.s < 0.2) return hsl.l > 0.6 ? 'silver' : hsl.l < 0.25 ? 'black' : 'gray';
  const hue = hsl.h * 360;
  if (hue < 15 || hue >= 330) return hsl.l > 0.7 ? 'pink' : 'red';
  if (hue < 40) return 'orange';
  if (hue < 65) return 'yellow';
  if (hue < 170) return 'green';
  if (hue < 250) return 'blue';
  return hsl.l > 0.7 ? 'pink' : 'purple';
}

/** The most rows the card lists. */
const ROWS = 4;

export class JobClient {
  private job: JobView | null = null;
  private tasks: ValetTask[] = [];
  /** performance.now() when each car's guest started waiting. */
  private readonly since = new Map<string, number>();
  private readonly card: HTMLElement;
  private readonly arrow: THREE.Group;
  private readonly spot: THREE.Mesh;
  private lastHtml = '';
  /** performance.now() when the mail round started. */
  private roundSince = 0;

  constructor(
    scene: THREE.Scene,
    parent: HTMLElement,
    private readonly host: JobClientHost,
  ) {
    this.card = h('div', { className: 'job-hud', hidden: true });
    parent.append(this.card);

    const gold = noOutline(toon('#ffd84d', { emissive: '#ffb000', emissiveIntensity: 0.5 }));
    this.arrow = new THREE.Group();
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.9, 4), gold);
    head.rotation.x = Math.PI; // pointing down
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.8, 0.3), gold);
    shaft.position.y = 0.8;
    this.arrow.add(head, shaft);
    this.arrow.visible = false;
    scene.add(this.arrow);

    this.spot = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        color: '#ffd84d',
        transparent: true,
        opacity: 0.4,
        depthWrite: false,
      }),
    );
    this.spot.rotation.x = -Math.PI / 2;
    this.spot.position.y = 0.03;
    this.spot.visible = false;
    scene.add(this.spot);
  }

  get current(): JobView | null {
    return this.job;
  }

  onJob(job: JobView | null): void {
    this.job = job;
    if (job?.mail) this.roundSince = performance.now() - job.mail.elapsedMs;
    if (job?.moving) this.roundSince = performance.now() - job.moving.elapsedMs;
    if (!job) {
      this.tasks = [];
      this.since.clear();
      this.card.hidden = true;
      this.arrow.visible = this.spot.visible = false;
    }
  }

  /** The valet desk's list changed. */
  onDesk(tasks: ValetTask[]): void {
    const now = performance.now();
    for (const t of tasks) {
      const key = `${t.kind}:${t.carId}`;
      if (!this.since.has(key) && t.valetId === null && this.job) {
        const car = `${colorName(t.color)} ${CAR_MODELS[t.model].name}`;
        this.host.toast(
          t.kind === 'park'
            ? `🚗 A guest just pulled up at the front doors in a ${car}!`
            : `🙋 A guest wants their ${car} back (bay ${t.bay})!`,
        );
      }
      this.since.set(key, now - t.waitedMs);
    }
    const live = new Set(tasks.map((t) => `${t.kind}:${t.carId}`));
    for (const key of [...this.since.keys()]) if (!live.has(key)) this.since.delete(key);
    this.tasks = tasks;
  }

  onPaid(fee: number, tip: number, roundDone = false, shiftDone = false): void {
    sound.play('register');
    if (this.job?.job === 'moving') {
      this.host.toast(
        shiftDone
          ? `🏁 All moved in! +${fee} cash${tip > 0 ? `, and a ${tip} bonus` : ''}. Drive the truck back to the post office to clock off.`
          : tip > 0
            ? `🏠 All moved in! +${fee} cash, and a ${tip} bonus. Here’s the next family…`
            : `🏠 All moved in: +${fee} cash (no bonus). Here’s the next family…`,
      );
      return;
    }
    if (this.job?.job === 'mail') {
      this.host.toast(
        shiftDone
          ? `📭 Bag’s empty! +${fee + tip} cash. Drive the truck back to the post office to clock off.`
          : roundDone
            ? tip > 0
              ? `🎉 Round done! +${fee} cash, and a ${tip} bonus. Here’s the next bag…`
              : `📬 Round done: +${fee} cash (too slow for a bonus). Here’s the next bag…`
            : `📬 Delivered! +${fee} cash`,
      );
      return;
    }
    this.host.toast(tip > 0 ? `💵 +${fee} cash, and a ${tip} tip!` : `💵 +${fee} cash (no tip…)`);
  }

  reset(): void {
    this.onJob(null);
  }

  private tip(t: ValetTask): number {
    const since = this.since.get(`${t.kind}:${t.carId}`) ?? performance.now();
    return valetTip(t.kind, performance.now() - since, t.dents);
  }

  /** The mailboxes still to post to, nearest first. */
  /** The card folded down to its title and what to do next (remembered between visits). */
  private collapsed = localStorage.getItem('chipChums.jobCard') === 'min';

  /** The card's title, with the button that folds it up (or opens it again). */
  private head(info: { emoji: string; name: string }): HTMLElement {
    return h(
      'div',
      { className: 'job-head' },
      h('strong', {}, `${info.emoji} ${info.name}`),
      h(
        'button',
        {
          className: 'job-min',
          title: this.collapsed ? 'Show more' : 'Minimize',
          onclick: () => {
            this.collapsed = !this.collapsed;
            try {
              localStorage.setItem('chipChums.jobCard', this.collapsed ? 'min' : 'full');
            } catch {
              // Private mode: it just won't be remembered.
            }
            this.lastHtml = '';
          },
        },
        this.collapsed ? '▾' : '▴',
      ),
    );
  }

  private mailStops(): Mailbox[] {
    const left = this.job?.mail?.left ?? [];
    const at = this.host.where();
    return left
      .map((id) => mailboxFor(id))
      .filter((m): m is Mailbox => !!m)
      .sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z));
  }

  /** "Press E" spots at the mailboxes on your round. */
  mailPoints(): InteractionPoint[] {
    return this.mailStops().map((m) => ({
      id: m.houseId,
      x: m.x,
      z: m.z,
      radius: MAILBOX_REACH,
      label: `post the letter for ${m.address}`,
      detail: `+${MAIL_FEE} cash`,
      kind: 'mail',
      level: 0,
    }));
  }

  /** From the mail truck's window: the mailbox on your round it's pulled up beside, if any. */
  truckPoint(x: number, z: number): InteractionPoint | undefined {
    const near = (s: { x: number; z: number }) => Math.hypot(s.x - x, s.z - z);
    const m = this.mailStops()
      .filter((s) => near(s) <= MAIL_TRUCK_REACH && canTossMail(s.houseId, { x, z }))
      .sort((a, b) => near(a) - near(b))[0];
    return m
      ? {
          id: m.houseId,
          x: m.x,
          z: m.z,
          radius: MAIL_TRUCK_REACH,
          label: `toss the letter to ${m.address}`,
          detail: `From the curb · +${MAIL_FEE} cash`,
          kind: 'mail',
          level: 0,
          key: 'F',
        }
      : undefined;
  }

  // ---------------------------------------------------------------- moving

  /** The mover's truck, where it is. */
  private truck(): { x: number; z: number; rotY: number } | undefined {
    const id = this.job?.truckId;
    return id ? this.host.carAt(id) : undefined;
  }

  /**
   * What to do next on a move, and where: pick up from the pile, load at the truck's back
   * doors, take from the truck, or carry in at the new front door.
   */
  private moveStep(): {
    kind: 'take' | 'put';
    at: { x: number; z: number };
    label: string;
    detail: string;
  } | null {
    const m = this.job?.moving;
    if (!m) return null;
    const from = HOUSES.find((h) => h.id === m.from);
    const to = HOUSES.find((h) => h.id === m.to);
    const truck = this.truck();
    if (!from || !to) return null;
    if (m.carrying) {
      const what = MOVE_ITEM_INFO[m.carrying].name;
      if (m.carriedFrom === 'pile')
        return truck
          ? {
              kind: 'put',
              at: truckDoors(truck),
              label: `load ${what} into the truck`,
              detail: `${m.pile.length} more to load`,
            }
          : null;
      return {
        kind: 'put',
        at: moveSpot(to),
        label: `carry ${what} inside`,
        detail: `+${MOVE_ITEM_FEE} cash`,
      };
    }
    if (m.pile.length)
      return {
        kind: 'take',
        at: moveSpot(from),
        label: `pick up ${MOVE_ITEM_INFO[m.pile[0]!].name}`,
        detail: `The ${m.family}s’ things · ${m.pile.length} left`,
      };
    if (m.truck.length && truck)
      return {
        kind: 'take',
        at: truckDoors(truck),
        label: `take ${MOVE_ITEM_INFO[m.truck[0]!].name} out of the truck`,
        detail: `${m.truck.length} left in the truck`,
      };
    return null;
  }

  /** "Press E" at the next step of a move. */
  movePoints(): InteractionPoint[] {
    const step = this.moveStep();
    if (!step) return [];
    return [
      {
        id: step.kind,
        x: step.at.x,
        z: step.at.z,
        radius: MOVE_REACH,
        label: step.label,
        detail: step.detail,
        kind: 'move',
        level: 0,
      },
    ];
  }

  private address(houseId: string): string {
    return mailboxFor(houseId)?.address ?? houseId;
  }

  /** Where the town map should pin: the nearest mailbox on your round. */
  mapPin(): MapPin | null {
    if (this.job?.returning) {
      const home = this.job.job === 'moving' ? MOVING_TRUCK_SPOT : MAIL_TRUCK_SPOT;
      return { x: home.x, z: home.z, label: '🏤 Post office', by: 'job' };
    }
    const m = this.job?.moving;
    if (m) {
      // Loading: the old house; unloading: the new one.
      const loading = m.pile.length > 0 || m.carriedFrom === 'pile';
      const id = loading ? m.from : m.to;
      const at = moveSpot(HOUSES.find((h) => h.id === id)!);
      return {
        x: at.x,
        z: at.z,
        label: `${loading ? '📦' : '🏠'} ${this.address(id)}`,
        by: 'job',
      };
    }
    const next = this.mailStops()[0];
    return next ? { x: next.x, z: next.z, label: `📬 ${next.address}`, by: 'job' } : null;
  }

  /** Every frame: the card, the arrow and the spot. */
  frame(time: number): void {
    const job = this.job;
    if (!job) return;
    if (job.mail) return this.frameMail(time, job);
    if (job.job === 'moving') return this.frameMove(time, job);
    const me = this.host.me();
    const info = JOBS[job.job];
    // Yours first, then whatever's up for grabs (oldest first).
    const task =
      this.tasks.find((t) => t.valetId === me) ?? this.tasks.find((t) => t.valetId === null);
    const driving = !!task && this.host.drivingId() === task.carId;
    let line: string;
    let tipLine = '';
    if (!task) {
      line = this.tasks.length
        ? 'The other valets have it in hand…'
        : 'Waiting for the next guest…';
    } else {
      const car = `${colorName(task.color)} ${CAR_MODELS[task.model].name}`;
      const yours = task.valetId === me;
      if (task.kind === 'park')
        line = driving
          ? `Park the ${car} in a bay in the valet lot (west, past the food court) · bay ${task.bay} is free`
          : yours
            ? `Get in the ${car} and park it`
            : `A guest’s waiting at the front doors: take the keys to their ${car}`;
      else
        line = driving
          ? `Bring the ${car} to the valet pick-up (across Main Street, west of the drive)`
          : `Fetch the ${car} from bay ${task.bay} in the valet lot`;
      tipLine = `Fee ${VALET_FEE[task.kind]} · tip ${this.tip(task)}${task.dents ? ` · ${task.dents} dent${task.dents > 1 ? 's' : ''}!` : ''}`;
    }
    const rows = this.tasks.slice(0, ROWS).map((t) => {
      const car = `${colorName(t.color)} ${CAR_MODELS[t.model].name}`;
      const what = t.kind === 'park' ? `🚗 Park the ${car}` : `🙋 Bring out the ${car}`;
      const who = t.valetId === me ? 'you' : t.valetName ? t.valetName : `tip ${this.tip(t)}`;
      return { text: `${what} · ${who}`, mine: t.valetId === me, taken: t.valetId !== null };
    });
    const more = this.tasks.length - rows.length;
    const html = `${this.collapsed}|${line}|${tipLine}|${job.done}|${job.earned}|${rows.map((r) => r.text).join(';')}|${more}`;
    if (html !== this.lastHtml) {
      this.lastHtml = html;
      if (this.collapsed)
        this.card.replaceChildren(this.head(info), h('span', { className: 'job-line' }, line));
      else
        this.card.replaceChildren(
          this.head(info),
          h('span', { className: 'job-line' }, line),
          h('span', { className: 'job-tip' }, tipLine),
          ...(rows.length
            ? [
                h(
                  'ul',
                  { className: 'job-desk' },
                  ...rows.map((r) =>
                    h('li', { className: r.mine ? 'mine' : r.taken ? 'taken' : '' }, r.text),
                  ),
                  ...(more > 0 ? [h('li', { className: 'taken' }, `+${more} more`)] : []),
                ),
              ]
            : []),
          h('small', {}, `${job.done} of ${job.goal} cars this shift · 💵 ${job.earned}`),
        );
    }
    this.card.hidden = false;

    // The arrow over the car to get in; the spot to take it to once you're driving.
    const bob = Math.sin(time * 4) * 0.25;
    this.arrow.visible = false;
    this.spot.visible = false;
    if (!task) return;
    if (!driving) {
      const at = this.host.carAt(task.carId);
      if (at) {
        this.arrow.visible = true;
        this.arrow.position.set(at.x, 3.4 + bob, at.z);
        this.arrow.rotation.y = time * 2;
      }
      return;
    }
    this.showSpot(time);
    if (task.kind === 'park') {
      const bay = VALET_BAYS.find((b) => b.number === task.bay) ?? VALET_BAYS[0]!;
      this.spot.position.set(bay.x, 0.03, bay.z);
      this.spot.scale.set(VALET_BAY_WIDTH - 0.3, VALET_BAY_DEPTH - 0.3, 1);
    } else {
      const z = VALET_PICKUP;
      this.spot.position.set((z.minX + z.maxX) / 2, 0.03, (z.minZ + z.maxZ) / 2);
      this.spot.scale.set(z.maxX - z.minX, z.maxZ - z.minZ, 1);
    }
  }

  private showSpot(time: number): void {
    this.spot.visible = true;
    (this.spot.material as THREE.MeshBasicMaterial).opacity = 0.3 + 0.15 * Math.sin(time * 5);
  }

  /** A mover's card, and the arrow over the next step. */
  private frameMove(time: number, job: JobView): void {
    const m = job.moving;
    const info = JOBS[job.job];
    const truckHome = job.job === 'moving' ? MOVING_TRUCK_SPOT : MAIL_TRUCK_SPOT;
    let line: string;
    let tipLine = '';
    let list: string[] = [];
    if (job.returning || !m) {
      line =
        '🏁 Shift’s done: drive the truck back to the post office to clock off (pinned on your map)';
    } else {
      const took = performance.now() - this.roundSince;
      const bonus = moveBonus(took, m.parMs, m.breaks);
      const leftS = Math.max(0, Math.ceil((m.parMs - took) / 1000));
      const clock = `${Math.floor(leftS / 60)}:${String(leftS % 60).padStart(2, '0')}`;
      const driving = !!this.host.drivingId();
      const loading = m.pile.length > 0 || m.carriedFrom === 'pile';
      const total = m.pile.length + m.truck.length + m.delivered.length + (m.carrying ? 1 : 0);
      line = loading
        ? `Load the ${m.family}s’ things at ${this.address(m.from)} (${m.truck.length} of ${total} in the truck)${driving ? '' : m.truck.length || m.carrying ? '' : ' · 🚚 drive the truck there first'}`
        : `Drive to ${this.address(m.to)} and carry it all in (${m.delivered.length} of ${total} inside)`;
      tipLine =
        (leftS > 0 ? `Move bonus ${bonus} · ${clock} left` : `Move bonus ${bonus} (over par)`) +
        (m.breaks ? ` · 💥 ${m.breaks} broken` : '');
      list = [
        m.carrying ? `🫴 Carrying ${MOVE_ITEM_INFO[m.carrying].emoji}` : '',
        m.pile.length
          ? `At the old house: ${m.pile.map((i) => MOVE_ITEM_INFO[i].emoji).join(' ')}`
          : '',
        m.truck.length
          ? `In the truck: ${m.truck.map((i) => MOVE_ITEM_INFO[i].emoji).join(' ')}`
          : '',
      ].filter(Boolean);
    }
    const html = `move|${this.collapsed}|${line}|${tipLine}|${list.join(';')}|${job.done}|${job.earned}`;
    if (html !== this.lastHtml) {
      this.lastHtml = html;
      if (this.collapsed)
        this.card.replaceChildren(this.head(info), h('span', { className: 'job-line' }, line));
      else
        this.card.replaceChildren(
          this.head(info),
          h('span', { className: 'job-line' }, line),
          ...(tipLine ? [h('span', { className: 'job-tip' }, tipLine)] : []),
          h('ul', { className: 'job-desk' }, ...list.map((l) => h('li', {}, l))),
          h('small', {}, `${job.done} of ${job.goal} moves this shift · 💵 ${job.earned}`),
        );
    }
    this.card.hidden = false;
    // The arrow: back to the depot, or over the next step (the house, before the truck's there).
    const at: { x: number; z: number } | null =
      job.returning || !m
        ? truckHome
        : this.host.drivingId()
          ? this.mapPin()
          : (this.moveStep()?.at ?? null);
    this.arrow.visible = !!at;
    this.spot.visible = !!at;
    if (!at) return;
    this.arrow.position.set(at.x, 3 + Math.sin(time * 4) * 0.25, at.z);
    this.arrow.rotation.y = time * 2;
    this.showSpot(time);
    this.spot.position.set(at.x, 0.03, at.z);
    this.spot.scale.set(2.2, 2.2, 1);
  }

  /** A mail carrier's card, and the arrow over the nearest mailbox on the round. */
  private frameMail(time: number, job: JobView): void {
    const round = job.mail!;
    const stops = this.mailStops();
    const next = stops[0];
    const took = performance.now() - this.roundSince;
    const bonus = mailBonus(took, round.parMs);
    const leftS = Math.max(0, Math.ceil((round.parMs - took) / 1000));
    const clock = `${Math.floor(leftS / 60)}:${String(leftS % 60).padStart(2, '0')}`;
    const line = job.returning
      ? '📭 Bag’s empty: drive the truck back to the post office to end your shift (pinned on your map)'
      : next
        ? `Post the letter for ${next.address} (${round.total - round.left.length + 1} of ${round.total}) · pinned on your map${this.host.drivingId() ? '' : ' · 🚚 hop in your mail truck'}`
        : 'Picking up the next bag…';
    const tipLine =
      leftS > 0
        ? `Round bonus ${bonus} · ${clock} left for all of it`
        : `Round bonus ${bonus} (over par)`;
    const info = JOBS[job.job];
    const html = `mail|${this.collapsed}|${line}|${tipLine}|${job.done}|${job.earned}|${stops.map((m) => m.address).join(';')}`;
    if (html !== this.lastHtml) {
      this.lastHtml = html;
      if (this.collapsed)
        this.card.replaceChildren(this.head(info), h('span', { className: 'job-line' }, line));
      else
        this.card.replaceChildren(
          this.head(info),
          h('span', { className: 'job-line' }, line),
          h('span', { className: 'job-tip' }, tipLine),
          h(
            'ul',
            { className: 'job-desk' },
            ...stops.map((m, i) =>
              h('li', { className: i === 0 ? 'mine' : '' }, `✉️ ${m.address}`),
            ),
          ),
          h('small', {}, `${job.done} of ${job.goal} letters this shift · 💵 ${job.earned}`),
        );
    }
    this.card.hidden = false;
    if (job.returning) {
      // Back to the post office: the arrow over the truck's spot.
      this.arrow.visible = true;
      this.arrow.position.set(MAIL_TRUCK_SPOT.x, 3 + Math.sin(time * 4) * 0.25, MAIL_TRUCK_SPOT.z);
      this.arrow.rotation.y = time * 2;
      this.showSpot(time);
      this.spot.position.set(MAIL_TRUCK_SPOT.x, 0.03, MAIL_TRUCK_SPOT.z);
      this.spot.scale.set(4, 7, 1);
      return;
    }
    this.arrow.visible = !!next;
    this.spot.visible = !!next;
    if (!next) return;
    this.arrow.position.set(next.x, 3 + Math.sin(time * 4) * 0.25, next.z);
    this.arrow.rotation.y = time * 2;
    this.showSpot(time);
    this.spot.position.set(next.x, 0.03, next.z);
    this.spot.scale.set(2.2, 2.2, 1);
  }
}
