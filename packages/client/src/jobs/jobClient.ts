/**
 * Your job, on this side: a card at the top of the screen saying what to do
 * next (and how the tip's holding up), a bouncing arrow over the car you
 * need, and, once you're driving it, the spot to take it to lit up on the
 * ground. The server hands out the work and pays for it; this only shows it.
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
} from '@chip-chums/shared';
import * as THREE from 'three';
import { sound } from '../audio/sound';
import { h } from '../ui/dom';
import { noOutline, toon } from '../style/toon';

export interface JobClientHost {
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

export class JobClient {
  private job: JobView | null = null;
  /** performance.now() when the guest started waiting. */
  private waitingSince = 0;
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
    const before = this.job;
    this.job = job;
    if (job?.task) {
      // A new guest (or the same one, with news): keep the wait clock as the server has it.
      this.waitingSince = performance.now() - job.task.waitedMs;
      if (job.task.carId !== before?.task?.carId)
        this.host.toast(
          job.task.kind === 'park'
            ? '🚗 A guest just pulled up at the valet stand!'
            : '🙋 A guest wants their car back!',
        );
    }
    if (!job) {
      this.card.hidden = true;
      this.arrow.visible = this.spot.visible = false;
    }
  }

  onPaid(fee: number, tip: number): void {
    sound.play('register');
    this.host.toast(tip > 0 ? `💵 +${fee} cash, and a ${tip} tip!` : `💵 +${fee} cash (no tip…)`);
  }

  reset(): void {
    this.onJob(null);
  }

  /** Every frame: the card, the arrow and the spot. */
  frame(time: number): void {
    const job = this.job;
    if (!job) return;
    const task = job.task;
    const info = JOBS[job.job];
    const driving = task && this.host.drivingId() === task.carId;
    let line: string;
    let tipLine = '';
    if (!task) {
      line = 'Waiting for the next guest…';
    } else {
      const car = `${colorName(task.color)} ${CAR_MODELS[task.model].name}`;
      if (task.kind === 'park')
        line = driving
          ? `Park the ${car} in a bay in the valet lot (west, past the food court) · bay ${task.bay} is free`
          : `Get in the ${car} at the curb`;
      else
        line = driving
          ? `Bring the ${car} to the red curb by the valet stand`
          : `Fetch the ${car} from bay ${task.bay} in the valet lot`;
      const waited = performance.now() - this.waitingSince;
      const tip = valetTip(task.kind, waited, task.dents);
      tipLine = `Fee ${VALET_FEE[task.kind]} · tip ${tip}${task.dents ? ` · ${task.dents} dent${task.dents > 1 ? 's' : ''}!` : ''}`;
    }
    const html = `${info.emoji} ${info.name}|${line}|${tipLine}|${job.done}|${job.earned}`;
    if (html !== this.lastHtml) {
      this.lastHtml = html;
      this.card.replaceChildren(
        h('strong', {}, `${info.emoji} ${info.name}`),
        h('span', { className: 'job-line' }, line),
        h('span', { className: 'job-tip' }, tipLine),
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
