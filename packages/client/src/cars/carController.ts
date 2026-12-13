/**
 * Everything about cars on this side: the fleet you see, getting in and out,
 * driving (predicted here with the shared stepCar, checked by the server),
 * breaking into parked cars (the two mini-games), and the dealership.
 *
 * Driving: W/S gas and brake (reverse when stopped), A/D steer, Shift for a
 * boost, H to honk, E to get out. The camera swings round behind the car.
 */
import {
  CAR_MODELS,
  CAR_REACH,
  emptyGarage,
  stepCar,
  type CarPose,
  type CarSnapshot,
  type ClientMessage,
  type Garage,
} from '@chip-chums/shared';
import type * as THREE from 'three';
import { sound } from '../audio/sound';
import type { Input } from '../engine/input';
import type { OrbitCamera } from '../engine/orbitCamera';
import type { Connection } from '../net/connection';
import type { RemotePlayers } from '../net/remotePlayers';
import type { PlayerController } from '../player/playerController';
import { DealershipPanel } from '../ui/dealershipPanel';
import { HeistPanel } from '../ui/heist';
import { CarFleet } from '../world/carFleet';
import type { InteractionPoint } from '../world/interactions';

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
}

/** How often we send our car's pose (a second), like walking. */
const SEND_RATE = 15;
/** How far the camera sits behind the car. */
const DRIVE_DISTANCE = 12;
/** Stay this far from a car's body when walking. */
const PERSONAL_SPACE = 0.35;

export const DRIVE_HELP = 'W/S drive · A/D steer · Shift boost · H honk · E get out';

export class CarController {
  readonly fleet: CarFleet;
  readonly heist: HeistPanel;
  readonly dealer: DealershipPanel;
  garage: Garage = emptyGarage();
  private driving: { carId: string; pose: CarPose } | null = null;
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
    this.heist = new HeistPanel(ui, (carId, ok) => host.send({ type: 'theftResult', carId, ok }));
    this.dealer = new DealershipPanel(
      ui,
      (model, color) => host.send({ type: 'buyCar', model, color }),
      (carId) => host.send({ type: 'useCar', carId }),
      () => {},
    );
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
    conn.on('theftStage', (m) => this.heist.start(m.carId, m.stage));
    conn.on('carAlarm', (m) => {
      this.fleet.alarm(m.carId, this.host.time());
      const at = this.fleet.poseOf(m.carId);
      sound.play('alarm', { at: at && { x: at.x, z: at.z, level: 0 } });
      if (this.heist.car === m.carId) {
        this.heist.close();
        this.host.toast('🚨 The alarm went off! Better walk away…');
      }
    });
    conn.on('honk', (m) => {
      const at = this.fleet.poseOf(m.carId);
      sound.play('honk', { at: at && { x: at.x, z: at.z, level: 0 } });
    });
    conn.on('garage', (m) => {
      this.garage = m.garage;
      this.dealer.update(this.host.cash, m.garage);
    });
  }

  /** Hide other players while they're behind a wheel (their car stands in for them). */
  applyDrivers(): void {
    const drivers = new Set<string>();
    for (const id of this.fleet.ids()) {
      const driver = this.fleet.get(id)?.driver;
      if (driver && driver !== this.host.me) drivers.add(driver);
    }
    for (const id of this.host.remotes.ids()) this.host.remotes.setHidden(id, drivers.has(id));
  }

  /** Left the lobby: no cars, no driving. */
  reset(): void {
    this.stopDriving();
    this.fleet.clear();
    this.heist.close();
    this.dealer.close();
  }

  // ---------------------------------------------------------------- in and out

  private startDriving(car: CarSnapshot): void {
    this.driving = { carId: car.id, pose: { x: car.x, z: car.z, rotY: car.rotY, speed: 0 } };
    this.heist.close();
    this.dealer.close();
    const { player, orbit } = this.host;
    player.frozen = true;
    player.rig.root.visible = false;
    this.walkDistance = orbit.state.distance;
    orbit.state.distance = Math.max(orbit.state.distance, DRIVE_DISTANCE);
    this.fleet.drive(car.id, car);
    sound.play('door');
    this.host.toast(`🚗 ${DRIVE_HELP}`);
  }

  private stopDriving(): void {
    if (!this.driving) return;
    this.driving = null;
    this.fleet.drive(null);
    const { player, orbit } = this.host;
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
  driveFrame(dt: number, dragged: boolean): boolean {
    const d = this.driving;
    if (!d) return false;
    const car = this.fleet.get(d.carId);
    if (!car) return false;
    const { input, player, orbit } = this.host;
    const model = CAR_MODELS[car.model];
    const axes = input.moveAxes();
    d.pose = stepCar(
      d.pose,
      { throttle: axes.y, steer: -axes.x, boost: input.sprinting },
      model,
      dt,
      this.fleet.hulls(d.carId),
    );
    this.fleet.drive(d.carId, d.pose);
    player.teleport(d.pose.x, d.pose.z, d.pose.rotY, 0);
    sound.setEngine(d.pose.speed, model.maxSpeed);
    // The camera swings round behind the car as it moves (unless you're looking around).
    if (!dragged && Math.abs(d.pose.speed) > 1.5) {
      const behind = d.pose.rotY + Math.PI;
      const diff = Math.atan2(
        Math.sin(behind - orbit.state.yaw),
        Math.cos(behind - orbit.state.yaw),
      );
      orbit.state.yaw += diff * Math.min(1, dt * 2.2);
    }
    if (input.wasPressed('KeyH')) this.host.send({ type: 'honk' });
    if (input.wasPressed('KeyE')) this.host.send({ type: 'exitCar' });
    this.sendTimer += dt;
    if (this.sendTimer >= 1 / SEND_RATE) {
      this.sendTimer = 0;
      const { x, z, rotY, speed } = d.pose;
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
    for (const hull of this.fleet.hulls())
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
    if (!car || car.driver) return undefined;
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
    if (car.hotwiredBy === me)
      return { ...point, label: `get in the ${model}`, detail: 'Hot-wired 😎' };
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
    if (car.kind === 'owned' && car.ownerId !== me) return;
    if (car.kind === 'owned' || car.hotwiredBy === me)
      this.host.send({ type: 'enterCar', carId: car.id });
    else this.host.send({ type: 'stealCar', carId: car.id });
  }

  update(nowMs: number, time: number, dt: number): void {
    this.fleet.update(nowMs, time, dt);
  }
}
