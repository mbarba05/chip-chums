/**
 * Everything about cars on this side: the fleet you see, getting in and out,
 * driving (predicted here with the shared stepCar, checked by the server),
 * breaking into parked cars (the two mini-games), and the dealership.
 *
 * Driving: W/S gas and brake (reverse when stopped), A/D steer, Shift for a
 * boost, H to honk, E to get out. The camera swings round behind the car.
 *
 * Stealing: pick the lock from outside, then you're in the driver's seat
 * (the camera too) to hot-wire it. Crash into a lamp post or a car and
 * everyone hears the bang and sees the smoke.
 */
import {
  ALARM_COOLDOWN_MS,
  CAR_MODELS,
  CAR_REACH,
  MOD_SHOP_REACH,
  MOD_SHOP_SPOT,
  emptyGarage,
  platesPrice,
  SPIN_SECONDS,
  bumpCars,
  hitsObstacle,
  onRoad,
  spinAngle,
  keepToBridge,
  type MovingCar,
  type ServerMessage,
  type TrackId,
  stepCar,
  tunedModel,
  type CarPose,
  type CarSnapshot,
  type Circle,
  type ClientMessage,
  type CarModelId,
  type Garage,
} from '@chip-chums/shared';
import type * as THREE from 'three';
import { sound } from '../audio/sound';
import type { Input } from '../engine/input';
import type { OrbitCamera } from '../engine/orbitCamera';
import type { Connection } from '../net/connection';
import type { RemotePlayers } from '../net/remotePlayers';
import type { PlayerController } from '../player/playerController';
import { Officers } from './officers';
import { WantedPanel } from './wantedPanel';
import { DealershipPanel } from '../ui/dealershipPanel';
import { HeistPanel } from '../ui/heist';
import { ModShopPanel } from '../ui/modShopPanel';
import { CarFleet, OTHER_ROAD } from '../world/carFleet';
import { Smoke } from '../world/smoke';
import { Sparks } from '../world/sparks';
import { ValetGuests } from '../jobs/valetGuests';
import type { InteractionPoint } from '../world/interactions';

/** What's going on in the street. */
export type Commotion = 'crash' | 'alarm' | 'horn';

/** The town's drivers, held up, or hit. */
const HELD_UP = [
  'Come on!',
  'Move it!',
  'Some of us have places to be!',
  'Hello?!',
  'Today, please!',
];
const HIT = ['My car!', 'Where’d you learn to drive?!', 'That’s coming out of your paws!', 'Hey!!'];
/** Slower than this and you could get the door open (m/s; the server allows a little more). */
const JACK_SPEED = 3.4;
const any = (lines: string[]) => lines[Math.floor(Math.random() * lines.length)]!;

export interface CarHost {
  readonly me: string | null;
  readonly cash: number;
  readonly player: PlayerController;
  readonly input: Input;
  readonly orbit: OrbitCamera;
  readonly remotes: RemotePlayers;
  send(message: ClientMessage): void;
  toast(text: string): void;
  /** The game clock, in seconds. */
  time(): number;
  /** Working a valet shift? */
  valet(): boolean;
  /** Something the townsfolk would notice. */
  commotion(what: Commotion, at: { x: number; z: number }): void;
  /** One of the townsfolk's been thrown out of their car. */
  thrownOut(carId: string, at: { x: number; z: number }): void;
}

/** How often we send our car's pose (a second), like walking. */
const SEND_RATE = 15;
/** How far the camera sits behind the car. */
const DRIVE_DISTANCE = 12;
/** Stay this far from a car's body when walking. */
const PERSONAL_SPACE = 0.35;

/** Running into the back of a car at this (m/s) or more is a proper crash. */
const HARD_BUMP = 7;
/** How far round the back swings on the handbrake (radians), and how fast you've to be going. */
const DRIFT = 0.6;
const DRIFT_SPEED = 6;

export const DRIVE_HELP =
  'W/S drive · A/D steer · Space handbrake · Shift boost · H honk · E get out';

/** Seconds after letting go of a look before the camera heads back behind the car. */
const RECENTRE_DELAY = 1;

export class CarController {
  /** Horns blaring now, by car: each one's stop. */
  private readonly horns = new Map<string, () => void>();
  /** Whether I'm leaning on my own horn. */
  private honking = false;
  readonly fleet: CarFleet;
  /** Drivers sitting in view in an open car (see seatDrivers). */
  private inSeat = new Set<string>();
  readonly heist: HeistPanel;
  readonly dealer: DealershipPanel;
  readonly customs: ModShopPanel;
  private readonly wanted: WantedPanel;
  /** Police officers on foot. */
  readonly officers: Officers;
  garage: Garage = emptyGarage();
  /** `wiring`: in the driver's seat, hot-wiring it (it won't go yet). */
  private driving: { carId: string; pose: CarPose; wiring: boolean } | null = null;
  /** The speedway's rivals, to run into. */
  racers: () => Array<MovingCar & { target: { track: TrackId; index: number } }> = () => [];
  /** Aircraft on the ground, to keep out of. */
  aircraft: () => Circle[][] = () => [];
  private lastBump = 0;
  /** Spun out: how long ago (s), which way round, and when the tires last smoked. */
  private spinning: { seconds: number; turn: 1 | -1; puff: number } | null = null;
  private readonly smoke: Smoke;
  private readonly sparks: Sparks;
  /** How far the back's swung round, on the handbrake (radians). */
  private drift = 0;
  private scrapedAt = 0;
  private skidAt = 0;
  /** Valet guests: at the wheel, beside their cars, waiting at the stand, or strolling inside. */
  readonly guests: ValetGuests;
  private seq = 0;
  private sendTimer = 0;
  private lastSent = { x: NaN, z: NaN, rotY: NaN };
  private walkDistance = 9;

  constructor(
    scene: THREE.Scene,
    ui: HTMLElement,
    private readonly host: CarHost,
  ) {
    this.fleet = new CarFleet(scene);
    this.smoke = new Smoke(scene);
    this.sparks = new Sparks(scene);
    this.fleet.onWisp = (at, dark) => this.smoke.wisp(at, dark);
    this.fleet.onSkid = ({ x, z }) => {
      const now = performance.now();
      if (now - this.skidAt < 500) return;
      this.skidAt = now;
      sound.play('skid', { at: { x, z, level: 0 } });
    };
    this.officers = new Officers(scene);
    this.guests = new ValetGuests(scene);
    this.heist = new HeistPanel(ui, (carId, ok) => host.send({ type: 'theftResult', carId, ok }));
    this.wanted = new WantedPanel(ui, (text) => host.toast(text));
    this.dealer = new DealershipPanel(
      ui,
      (model, color) => host.send({ type: 'buyCar', model, color }),
      (carId) => host.send({ type: 'useCar', carId }),
      (carId) => {
        host.send({ type: 'sellCar', carId });
        sound.play('register');
      },
      () => host.orbit.setShot(null),
    );
    this.customs = new ModShopPanel(
      ui,
      (look) => this.driving && this.fleet.tryOn(this.driving.carId, look),
      (work) => host.send({ type: 'carWork', ...work }),
      () => {
        if (this.viewBefore) Object.assign(host.orbit.state, this.viewBefore);
        this.viewBefore = null;
        this.fleet.untagged = null;
      },
    );
  }

  /** How the camera was before we went round the car to look at it in the mod shop. */
  private viewBefore: { yaw: number; pitch: number; distance: number } | null = null;

  /** Have a look at what the mod shop could do to your car. */
  private openCustoms(): void {
    const d = this.driving;
    const car = d && this.garage.cars.find((c) => d.carId === `own-${c.id}`);
    if (!d || !car) return;
    const { state } = this.host.orbit;
    this.viewBefore = { ...state };
    d.pose = { ...d.pose, speed: 0 };
    Object.assign(state, { yaw: d.pose.rotY + 0.75, pitch: 0.42, distance: 7 });
    this.fleet.untagged = d.carId;
    this.customs.show(car, this.host.cash, !!this.fleet.get(d.carId)?.dents);
  }

  /** F in the mod shop: new plates for a car you stole, or the works for one of your own. */
  useShop(): void {
    if (this.myCarPose?.stolen) this.getPlates();
    else this.openCustoms();
  }

  get isDriving(): boolean {
    return this.driving !== null;
  }

  // ---------------------------------------------------------------- messages

  listen(conn: Connection): void {
    conn.on('cars', (m) => {
      this.fleet.setAll(m.cars, performance.now());
      this.applyDrivers();
    });
    conn.on('carUpdate', (m) => {
      this.fleet.upsert(m.car, performance.now());
      const me = this.host.me;
      if (me && m.car.driver === me && this.driving?.carId !== m.car.id) this.startDriving(m.car);
      else if (this.driving?.carId === m.car.id && m.car.driver !== me) this.stopDriving();
      else if (this.driving?.carId === m.car.id && this.driving.wiring && !m.car.breakIn)
        this.wired();
      if (this.driving?.carId === m.car.id && !m.car.dents) this.customs.mended();
      this.applyDrivers();
    });
    conn.on('carGone', (m) => {
      if (this.driving?.carId === m.carId) this.stopDriving();
      this.fleet.remove(m.carId);
    });
    conn.on('carMoves', (m) => this.fleet.moved(m.cars, performance.now()));
    conn.on('carCorrection', (m) => {
      if (this.driving?.carId !== m.carId) return;
      this.driving.pose = { x: m.x, z: m.z, rotY: m.rotY, speed: 0 };
    });
    conn.on('spunOut', (m) => this.onSpunOut(m));
    conn.on('carjacked', (m) => {
      sound.play('door', { at: { x: m.x, z: m.z, level: 0 } });
      this.host.thrownOut(m.carId, m);
    });
    conn.on('theftStage', (m) => this.heist.start(m.carId, m.stage));
    conn.on('carAlarm', (m) => {
      // A botched break-in: the alarm blares (and the lights flash) a good long while.
      this.fleet.alarm(m.carId, this.host.time(), ALARM_COOLDOWN_MS / 1000);
      const at = this.fleet.poseOf(m.carId);
      sound.play('alarm', {
        at: at && { x: at.x, z: at.z, level: 0 },
        duration: ALARM_COOLDOWN_MS,
      });
      if (at) this.host.commotion('alarm', at);
      if (this.heist.car === m.carId) {
        this.heist.close();
        this.host.toast('🚨 The alarm went off! Better walk away…');
      }
    });
    conn.on('carCrashed', (m) => {
      if (this.driving?.carId !== m.carId) this.crashed(m.carId, 1);
    });
    conn.on('wanted', (m) => this.wanted.onWanted(m));
    conn.on('officers', (m) => {
      this.officers.set(m.officers, performance.now());
      this.fleet.setOfficersOut(new Set(m.officers.map((o) => o.id)));
    });
    conn.on('busted', (m) => this.wanted.onBusted(m));
    conn.on('honk', (m) => {
      this.horns.get(m.carId)?.();
      this.horns.delete(m.carId);
      if (!m.on) return;
      const at = this.fleet.poseOf(m.carId);
      if (this.townsDriver(m.carId)) this.fleet.say(m.carId, any(HELD_UP));
      else if (at) this.host.commotion('horn', at);
      this.horns.set(m.carId, sound.hornHeld({ at: at && { x: at.x, z: at.z, level: 0 } }));
    });
    conn.on('garage', (m) => {
      this.garage = m.garage;
      this.dealer.update(this.host.cash, m.garage);
      this.customs.update(this.host.cash, m.garage.cars);
    });
  }

  /**
   * Hide other players while they're behind a wheel (their car stands in for them),
   * unless it's an open car: then you see them sitting in it (seatDrivers).
   */
  applyDrivers(): void {
    const drivers = new Set<string>();
    for (const id of this.fleet.ids()) {
      const driver = this.fleet.get(id)?.driver;
      if (driver && driver !== this.host.me && !this.fleet.seatOf(id)) drivers.add(driver);
    }
    for (const id of this.host.remotes.ids()) this.host.remotes.setHidden(id, drivers.has(id));
  }

  /** Left the lobby: no cars, no driving. */
  reset(): void {
    this.stopDriving();
    this.wanted.reset();
    this.officers.clear();
    sound.setSiren([]);
    this.fleet.clear();
    this.heist.close();
    this.dealer.close();
  }

  // ---------------------------------------------------------------- in and out

  private startDriving(car: CarSnapshot): void {
    const wiring = car.breakIn;
    this.driving = {
      carId: car.id,
      pose: { x: car.x, z: car.z, rotY: car.rotY, speed: 0 },
      wiring,
    };
    if (!wiring) this.heist.close();
    this.dealer.close();
    const { player, orbit } = this.host;
    player.frozen = true;
    player.rig.root.visible = false;
    this.walkDistance = orbit.state.distance;
    orbit.state.distance = Math.max(orbit.state.distance, DRIVE_DISTANCE);
    this.fleet.drive(car.id, car);
    sound.play('door');
    if (wiring) {
      // In the driver's seat, under the dash: the camera's in here with you.
      orbit.setShot(this.fleet.inside(car.id));
      this.host.toast('🔧 Hot-wire it! (E to give up and get out)');
    } else if (car.kind === 'owned' && performance.now() - this.askedForPlates < 3000) {
      // The same car, with its new plates on.
      sound.play('register');
      this.host.toast('🔧 New plates on: it’s yours!');
    } else this.host.toast(`🚗 ${DRIVE_HELP}`);
  }

  /** It's running: off we go. */
  private wired(): void {
    if (!this.driving) return;
    this.driving.wiring = false;
    this.fleet.inside(null);
    this.host.orbit.setShot(null);
    this.host.orbit.state.yaw = this.driving.pose.rotY + Math.PI;
    sound.play('engineStart');
    this.host.toast('🔧 It’s running! To keep it, get new plates at Chip Customs · E get out');
  }

  /** One of the townsfolk's at the wheel. */
  private townsDriver(carId: string): boolean {
    const car = this.fleet.get(carId);
    return car?.kind === 'traffic' && car.driver === carId;
  }

  /** How many stars you've got. */
  get stars(): number {
    return this.wanted.level;
  }

  /** A puff of smoke. */
  puff(x: number, y: number, z: number, strength: number): void {
    this.smoke.burst(x, y, z, strength);
  }

  /** A crash: a bang where it happened, and a puff of smoke off the front of the car. */
  private crashed(carId: string, strength: number): void {
    const pose = this.fleet.poseOf(carId);
    const car = this.fleet.get(carId);
    if (!pose || !car) return;
    const reach = CAR_MODELS[car.model].length / 2;
    const x = pose.x + Math.sin(pose.rotY) * reach;
    const z = pose.z + Math.cos(pose.rotY) * reach;
    const y = this.fleet.heightOf(carId);
    this.smoke.burst(x, y + 0.9, z, strength);
    this.sparks.burst({ x, y: y + 0.6, z }, 14 + Math.round(strength * 26));
    sound.play('crash', { at: { x, z, level: 0 } });
    this.host.commotion('crash', { x, z });
  }

  private stopDriving(): void {
    if (!this.driving) return;
    this.customs.close();
    if (this.driving.wiring) {
      this.heist.close();
      this.fleet.inside(null);
      this.host.orbit.setShot(null);
    }
    this.driving = null;
    this.spinning = null;
    this.drift = 0;
    this.fleet.drive(null);
    const { player, orbit } = this.host;
    player.riding = null;
    player.frozen = false;
    player.rig.root.visible = true;
    orbit.state.distance = this.walkDistance;
    sound.setEngine(null);
    sound.play('door');
  }

  // ---------------------------------------------------------------- every frame

  /**
   * Drive (if we're in a car): read the keys, move the car, keep the player
   * and camera with it, and send the pose. Returns true while driving.
   */
  /** The car we're driving and where it is, or null on foot. */
  /** Driving a car that came with your job (the mail truck). */
  get inWorkCar(): boolean {
    const d = this.driving;
    return !!d && this.fleet.get(d.carId)?.kind === 'work';
  }

  /** Where the car you're driving is, if it's one of your own. */
  get myCarPose(): { x: number; z: number; stolen?: CarModelId } | null {
    const d = this.driving;
    const car = d && !d.wiring ? this.fleet.get(d.carId) : undefined;
    if (!d || !car) return null;
    if (car.kind === 'owned') return d.pose;
    // One you hot-wired: yours once it has new plates.
    return car.kind === 'street' || car.kind === 'traffic'
      ? { x: d.pose.x, z: d.pose.z, stolen: car.model }
      : null;
  }

  /** When you last asked the mod shop for new plates. */
  private askedForPlates = -Infinity;
  private getPlates(): void {
    this.askedForPlates = performance.now();
    this.host.send({ type: 'carPlates' });
  }

  /** In the mod shop in a car you stole: new plates for it. In your own: everything else. */
  shopPoint(): InteractionPoint | undefined {
    const car = this.myCarPose;
    if (!car || this.customs.open) return undefined;
    const { x, z } = MOD_SHOP_SPOT;
    if (Math.hypot(car.x - x, car.z - z) > MOD_SHOP_REACH) return undefined;
    if (!car.stolen)
      return {
        id: 'customs',
        x,
        z,
        radius: MOD_SHOP_REACH,
        label: 'customize your car',
        detail: 'Chip Customs · paint, rims, underglow, engine',
        kind: 'car',
        level: 0,
        key: 'F',
      };
    return {
      id: 'plates',
      x,
      z,
      radius: MOD_SHOP_REACH,
      label: `put new plates on this ${CAR_MODELS[car.stolen].name}: it’s yours to keep`,
      detail: `$${platesPrice(car.stolen).toLocaleString('en-US')}`,
      kind: 'car',
      level: 0,
      key: 'F',
    };
  }

  /**
   * The cars on the map: yours, wherever it's parked (not while you're in it), and other
   * players' own ones only while they're driving them.
   */
  onMap(): { mine: { x: number; z: number } | null; drivers: Array<{ x: number; z: number }> } {
    let mine: { x: number; z: number } | null = null;
    const drivers: Array<{ x: number; z: number }> = [];
    for (const id of this.fleet.ids()) {
      const car = this.fleet.get(id)!;
      const at = this.fleet.poseOf(id);
      if (car.kind !== 'owned' || !car.ownerId || !at) continue;
      if (car.ownerId !== this.host.me) {
        if (car.driver === car.ownerId) drivers.push(at);
      } else if (id !== this.driving?.carId) mine = at;
    }
    return { mine, drivers };
  }

  /** What we're driving. */
  get model(): CarModelId {
    return (this.driving && this.fleet.get(this.driving.carId)?.model) ?? 'sedan';
  }

  /** How high the car we're driving is. */
  private get height(): number {
    return this.driving ? this.fleet.heightOf(this.driving.carId) : 0;
  }

  private shownPose(pose: CarPose): CarPose {
    const spin = this.spinning;
    return { ...pose, rotY: pose.rotY + (spin ? spinAngle(spin.seconds, spin.turn) : this.drift) };
  }

  /** Another moment of a spin: scrubbing off speed, tires smoking. */
  private spinOn(spin: NonNullable<typeof this.spinning>, pose: CarPose, dt: number): void {
    spin.seconds += dt;
    pose.speed *= Math.exp(-0.8 * dt);
    spin.puff -= dt;
    if (spin.puff <= 0) {
      spin.puff = 0.2;
      this.puff(pose.x, 0.3 + this.height, pose.z, 0);
    }
    if (spin.seconds >= SPIN_SECONDS) this.spinning = null;
  }

  /** Somebody's been spun out: maybe us. */
  private onSpunOut(m: Extract<ServerMessage, { type: 'spunOut' }>): void {
    const at = this.fleet.poseOf(m.carId);
    if (at) sound.play('skid', { at: { x: at.x, z: at.z, level: 0 } });
    if (at) this.host.commotion('crash', at);
    if (at) this.sparks.burst({ ...at, y: this.fleet.heightOf(m.carId) + 0.6 }, 24);
    if (this.townsDriver(m.carId)) this.fleet.say(m.carId, any(HIT));
    if (this.driving?.carId !== m.carId) return;
    this.spinning = { seconds: 0, turn: m.turn, puff: 0 };
  }

  drivingPose(): { carId: string; x: number; z: number; rotY: number } | null {
    return this.driving ? { carId: this.driving.carId, ...this.driving.pose } : null;
  }

  /** Seconds since the mouse was last held to look round from the driver's seat. */
  private lookIdle = 99;

  driveFrame(dt: number, looking: boolean): boolean {
    const d = this.driving;
    if (!d) return false;
    const car = this.fleet.get(d.carId);
    if (!car) return false;
    const { input, player, orbit } = this.host;
    const model = tunedModel(car);
    if (this.customs.open) {
      // Up on the blocks: no driving off, but drag to look round it.
      if (input.wasPressed('KeyE') || input.wasPressed('Escape')) this.customs.close();
      sound.setEngine(0, model.maxSpeed);
      return true;
    }
    if (d.wiring) {
      // Hands busy with wires: no driving yet, but you can give up and get out.
      if (input.wasPressed('KeyE') || input.wasPressed('Escape'))
        this.host.send({ type: 'exitCar' });
      return true;
    }
    // Spun out: the wheel and pedals do nothing till it's come round.
    const spin = this.spinning;
    const axes = spin ? { x: 0, y: 0 } : input.moveAxes();
    const handbrake = !spin && input.isDown('Space');
    // The back swings out the way you're turning, and comes back in when you let go.
    const swing = handbrake && d.pose.speed > DRIFT_SPEED ? -axes.x * DRIFT : 0;
    this.drift += (swing - this.drift) * Math.min(1, dt * (swing ? 5 : 3.5));
    if (Math.abs(this.drift) < 0.002) this.drift = 0;
    const y = this.height;
    const from = d.pose;
    const driven = stepCar(
      d.pose,
      { throttle: axes.y, steer: -axes.x, boost: input.sprinting, handbrake },
      model,
      dt,
      [...this.fleet.hulls(y, d.carId, true), ...this.aircraft()],
    );
    const step = keepToBridge(from, driven, y, model.length);
    d.pose = { x: step.x, z: step.z, rotY: step.rotY, speed: step.speed };
    if (spin) this.spinOn(spin, d.pose, dt);
    const others = [...this.racers(), ...this.fleet.traffic(d.carId)].filter(
      (o) => Math.abs((o.y ?? 0) - y) < OTHER_ROAD,
    );
    const bump = bumpCars(d.pose, model.length, others);
    if (bump) {
      const pushed = { ...d.pose, x: bump.x, z: bump.z, speed: bump.speed };
      d.pose = keepToBridge(d.pose, pushed, y, model.length);
      const now = performance.now();
      const touch = {
        x: bump.x + Math.sin(d.pose.rotY) * 1.6,
        y: y + 0.6,
        z: bump.z + Math.cos(d.pose.rotY) * 1.6,
      };
      // Rubbing along each other.
      if (Math.abs(d.pose.speed) > 5 && now - this.scrapedAt > 60) {
        this.scrapedAt = now;
        this.sparks.burst(touch, 3);
      }
      if (bump.force > 3 && now - this.lastBump > 600) {
        this.lastBump = now;
        sound.play('thud', { at: { x: bump.x, z: bump.z, level: 0 } });
        this.puff(
          bump.x + Math.sin(d.pose.rotY) * 2,
          y + 0.8,
          bump.z + Math.cos(d.pose.rotY) * 2,
          0,
        );
        // Caught one by the corner: the server says whether it spins.
        const [hit] = spin ? [] : bump.spun;
        if (hit)
          this.host.send({ type: 'carBump', target: others[hit.which]!.target, turn: hit.turn });
        else if (bump.force > HARD_BUMP) {
          // Straight into the back (or the front) of one.
          const into = this.fleet.touching(d.carId, d.pose);
          const hard = Math.min(1, bump.force / 20);
          this.sparks.burst(touch, 20);
          this.host.send({ type: 'carCrash', side: 'front', hard, ...(into && { into }) });
        }
      }
    }
    // Mid-spin it's drawn facing wherever it's got to, sliding on the way it was going.
    const shown = this.shownPose(d.pose);
    this.fleet.drive(d.carId, shown);
    if (step.crash) {
      this.fleet.update(performance.now(), this.host.time(), 0); // draw it where it stopped first
      this.crashed(d.carId, Math.min(1, step.crash / model.maxSpeed));
      const hard = Math.min(1, step.crash / model.maxSpeed);
      const into = this.fleet.touching(d.carId, d.pose);
      this.host.send({
        type: 'carCrash',
        side: from.speed < 0 ? 'back' : 'front',
        hard,
        ...(into && { into }),
      });
    }
    player.riding = y;
    player.teleport(shown.x, shown.z, shown.rotY, 0);
    sound.setEngine(d.pose.speed, model.maxSpeed);
    // GTA-style: look round freely while the mouse is held; about a second after letting go
    // the camera eases back behind the car (gently at first), then trails it through turns.
    this.lookIdle = looking ? 0 : this.lookIdle + dt;
    if (this.lookIdle > RECENTRE_DELAY && Math.abs(d.pose.speed) > 1.5) {
      const behind = d.pose.rotY + Math.PI;
      const diff = Math.atan2(
        Math.sin(behind - orbit.state.yaw),
        Math.cos(behind - orbit.state.yaw),
      );
      const ease = Math.min(1, (this.lookIdle - RECENTRE_DELAY) / 0.6);
      orbit.state.yaw += diff * Math.min(1, dt * 3 * ease);
    }
    // The horn blares for as long as H is held.
    const honking = input.isDown('KeyH');
    if (honking !== this.honking) {
      this.honking = honking;
      this.host.send({ type: 'honk', on: honking });
    }
    if (input.wasPressed('KeyE')) this.host.send({ type: 'exitCar' });
    this.sendTimer += dt;
    if (this.sendTimer >= 1 / SEND_RATE) {
      this.sendTimer = 0;
      // (Broadside against a wall the server wouldn't have it: tell it the way it's sliding.)
      const fits = onRoad(shown, model.length) && !hitsObstacle(shown, model.length);
      const { x, z, rotY, speed } = fits ? shown : d.pose;
      const last = this.lastSent;
      if (x !== last.x || z !== last.z || Math.abs(rotY - last.rotY) > 0.01) {
        this.host.send({ type: 'drive', seq: ++this.seq, x, z, rotY, speed });
        this.lastSent = { x, z, rotY };
      }
    }
    return true;
  }

  /** On foot: don't walk through cars (the server doesn't mind; it just looks wrong). */
  keepOut(): void {
    const { player } = this.host;
    if (this.driving || player.level !== 0 || player.seated) return;
    for (const hull of [...this.fleet.hulls(player.focus.y), ...this.aircraft()])
      for (const c of hull) {
        const dx = player.x - c.x;
        const dz = player.z - c.z;
        const d = Math.hypot(dx, dz);
        const min = c.r + PERSONAL_SPACE;
        if (d < min && d > 1e-6)
          player.teleport(c.x + (dx / d) * min, c.z + (dz / d) * min, player.rotY, 0);
      }
  }

  /** What E would do at the nearest car, for the prompt (undefined: no car in reach). */
  nearbyCar(): InteractionPoint | undefined {
    const { player, me } = this.host;
    if (this.driving || player.level !== 0) return undefined;
    const car = this.fleet.nearest(player.x, player.z, CAR_REACH - 0.1);
    if (!car || (car.driver && !this.townsDriver(car.id))) return undefined;
    if (car.driver && Math.abs(this.fleet.speedOf(car.id)) > JACK_SPEED) return undefined;
    const model = CAR_MODELS[car.model].name;
    const point = {
      id: car.id,
      x: car.x,
      z: car.z,
      radius: CAR_REACH,
      kind: 'car' as const,
      level: 0,
    };
    if (car.kind === 'owned') {
      return car.ownerId === me
        ? { ...point, label: `get in your ${model}`, detail: 'Your car' }
        : {
            ...point,
            label: `admire ${car.ownerName ?? 'someone'}’s ${model}`,
            detail: 'Not yours',
          };
    }
    if (car.kind === 'work')
      return car.ownerId === me
        ? {
            ...point,
            label: `get in your ${model}`,
            detail: '📬 Pull up by each mailbox and post from the window',
          }
        : {
            ...point,
            label: `wave at ${car.ownerName ?? 'the'}’s ${model}`,
            detail: 'On its round',
          };
    if (car.kind === 'valet') {
      if (!this.host.valet())
        return { ...point, label: `admire a guest’s ${model}`, detail: 'The valet has the keys' };
      if (car.guest?.where === 'driving')
        return {
          ...point,
          label: `wave at a guest’s ${model}`,
          detail: 'Its guest is at the wheel',
        };
      if (car.guest?.where === 'car')
        return {
          ...point,
          label: `take the guest’s keys`,
          detail: `🅿️ Then park their ${model} in the valet lot`,
        };
      if (car.ownerId === me || car.ownerId === null)
        return {
          ...point,
          label: `get in the guest’s ${model}`,
          detail:
            car.guest?.where === 'stand'
              ? '🙋 Its guest is waiting: bring it to the valet pick-up on Main Street'
              : '🅿️ Drive carefully: dents cost tips',
        };
      return { ...point, label: `admire a guest’s ${model}`, detail: 'Another valet has the keys' };
    }
    if (car.driver)
      return {
        ...point,
        label: `take this ${model}`,
        detail: '🚨 Its driver will call the police',
      };
    if (car.hotwiredBy === me)
      return { ...point, label: `get in the ${model}`, detail: 'Hot-wired 😎' };
    if (car.kind === 'traffic')
      return { ...point, label: `get in the ${model}`, detail: 'Someone left it running' };
    if (car.breakIn) return undefined;
    return {
      ...point,
      label: `break into the ${model}`,
      detail: '🔒 Pick the lock, then hot-wire it',
    };
  }

  /** E at a car. */
  interact(point: InteractionPoint): void {
    const car = this.fleet.get(point.id);
    if (!car) return;
    const me = this.host.me;
    if (car.kind === 'valet') {
      if (!this.host.valet()) return;
      if (car.guest?.where === 'car') this.host.send({ type: 'takeKeys', carId: car.id });
      else if (car.ownerId === me || car.ownerId === null)
        this.host.send({ type: 'enterCar', carId: car.id });
      return;
    }
    const theirs = car.kind === 'street' || car.kind === 'traffic';
    if (!theirs && car.ownerId !== me) return;
    if (!theirs || car.hotwiredBy === me) this.host.send({ type: 'enterCar', carId: car.id });
    else this.host.send({ type: 'stealCar', carId: car.id });
  }

  update(nowMs: number, time: number, dt: number): void {
    this.fleet.update(nowMs, time, dt);
    this.smoke.update(dt);
    this.sparks.update(dt);
    this.officers.update(nowMs, time);
    this.guests.update(this.fleet, time);
    this.seatDrivers();
  }

  /**
   * Put everyone driving a car in its driver's seat, sitting (run after the players
   * and cars have moved this frame, so the seat wins). Those who got out stand back up.
   */
  private seatDrivers(): void {
    const { me, player, remotes } = this.host;
    const now = new Set<string>();
    for (const id of this.fleet.ids()) {
      const driver = this.fleet.get(id)?.driver;
      const seat = driver && this.fleet.seatOf(id);
      if (!driver || !seat) continue;
      const mine = driver === me;
      // Hot-wiring, the camera's in your seat: stay out of its way.
      if (mine && (!this.driving || this.driving.wiring)) continue;
      const rig = mine ? player.rig : remotes.rig(driver);
      if (!rig) continue;
      // Every frame: a fresh rig (a new look) sits down too; it's a no-op otherwise.
      rig.setSitting(true, 0);
      rig.drive(seat.wheel);
      now.add(driver);
      rig.root.visible = true;
      rig.root.position.set(seat.x, seat.y, seat.z);
      rig.root.rotation.y = seat.rotY;
      rig.root.scale.setScalar(seat.scale);
    }
    for (const id of this.inSeat) {
      if (now.has(id)) continue;
      // Out of the car: on your feet (a remote who left the lobby has no rig to fix).
      const rig = id === me ? player.rig : remotes.rig(id);
      rig?.root.scale.setScalar(1);
      if (rig && !(id === me && player.seated)) rig.setSitting(false);
    }
    this.inSeat = now;
  }
}
