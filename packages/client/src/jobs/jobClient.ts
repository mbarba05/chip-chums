/**
 * Your job, on this side: a card at the top of the screen with the valet
 * desk's list (every car that needs a valet, and who's on it), what to do
 * next, and how the tip's holding up; a bouncing arrow over the car (or the
 * guest) you need, and, once you're driving it, the spot to take it to lit
 * up on the ground. The server hands out the work and pays for it; this only
 * shows it.
 */
import {
  CAR_MODELS,
  JOBS,
  VALET_BAYS,
  VALET_BAY_DEPTH,
  VALET_BAY_WIDTH,
  VALET_CURB_ZONE,
  VALET_FEE,
  valetTip,
  type JobView,
  type ValetTask,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { sound } from '../audio/sound';
import { h } from '../ui/dom';
import { noOutline, toon } from '../style/toon';

export interface JobClientHost {
  me(): string | null;
  /** The car we're driving, if any. */
  drivingId(): string | null;
  /** Where a car is drawn now. */
  carAt(carId: string): { x: number; z: number } | undefined;
  toast(text: string): void;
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

  onPaid(fee: number, tip: number): void {
    sound.play('register');
    this.host.toast(tip > 0 ? `💵 +${fee} cash, and a ${tip} tip!` : `💵 +${fee} cash (no tip…)`);
  }

  reset(): void {
    this.onJob(null);
  }

  private tip(t: ValetTask): number {
    const since = this.since.get(`${t.kind}:${t.carId}`) ?? performance.now();
    return valetTip(t.kind, performance.now() - since, t.dents);
  }

  /** Every frame: the card, the arrow and the spot. */
  frame(time: number): void {
    const job = this.job;
    if (!job) return;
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
          ? `Bring the ${car} round: the curb on Main Street (facing west) or the doors`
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
    const html = `${line}|${tipLine}|${job.done}|${job.earned}|${rows.map((r) => r.text).join(';')}|${more}`;
    if (html !== this.lastHtml) {
      this.lastHtml = html;
      this.card.replaceChildren(
        h('strong', {}, `${info.emoji} ${info.name}`),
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
        h('small', {}, `${job.done} done · 💵 ${job.earned} this shift · quit at the job board`),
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
    this.spot.visible = true;
    (this.spot.material as THREE.MeshBasicMaterial).opacity = 0.3 + 0.15 * Math.sin(time * 5);
    if (task.kind === 'park') {
      const bay = VALET_BAYS.find((b) => b.number === task.bay) ?? VALET_BAYS[0]!;
      this.spot.position.set(bay.x, 0.03, bay.z);
      this.spot.scale.set(VALET_BAY_WIDTH - 0.3, VALET_BAY_DEPTH - 0.3, 1);
    } else {
      const z = VALET_CURB_ZONE;
      this.spot.position.set((z.minX + z.maxX) / 2, 0.03, (z.minZ + z.maxZ) / 2);
      this.spot.scale.set(z.maxX - z.minX, z.maxZ - z.minZ, 1);
    }
  }
}
