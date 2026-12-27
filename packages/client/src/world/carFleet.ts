/**
 * The cars in the lobby, drawn from the server's snapshots: parked along the
 * street, driven by other players (smoothed between updates like people
 * are), or driven by you (placed wherever your own driving puts it).
 *
 * Each model is a round cartoon car built from boxes and cylinders. A car
 * being broken into has its door swung open; one whose alarm is going off
 * flashes its lights.
 */
import {
  CAR_DESIGNS,
  CAR_MODELS,
  CAR_SCALE,
  GLOWS,
  RIMS,
  carHull,
  type CarLook,
  type CarMods,
  type GlowId,
  type CarModelId,
  type CarSnapshot,
  type Circle,
  type MovingCar,
  createRng,
  isSmoking,
  lookFor,
  type Avatar,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { setOnGround } from '../cars/onGround';
import { showBubble } from '../characters/bubble';
import { buildCharacter, type CharacterLook } from '../characters/character';
import { buildCargo, crateSpot } from './cheese';
import { DentWork } from './dentWork';
import { SkidMarks } from './skidMarks';
import { dressCar, type CarDress } from './realCars';
import { finish, type DisplayCar } from '../style/finish';
import { SnapshotBuffer } from '../net/interpolation';
import { FONT, PALETTE, addMesh, canvasTexture, noOutline, toon } from '../style/toon';

export interface CarParts {
  root: THREE.Group;
  door: THREE.Group;
  wheels: THREE.Object3D[];
  lights: THREE.MeshBasicMaterial[];
  tag: THREE.Sprite | null;
  /** The roof and windows: hidden while you sit inside, so you can see the dashboard. */
  cabin: THREE.Object3D[];
  /** The driver's eyes, and the steering wheel they look over, in the car's own space. */
  eye: THREE.Vector3;
  wheel: THREE.Vector3;
  /**
   * Where the driver sits, so they show: up behind the windshield in an open car (a roadster),
   * or low behind the windows under a roof.
   */
  seat: THREE.Vector3 | null;
  /** How big the driver is drawn in the seat (critters are tall: under a roof they're shrunk to fit). */
  seatScale: number;
  /** The neon underneath: tinted together (a rainbow one keeps changing). */
  glow: THREE.MeshBasicMaterial[];
}

/** Light spilling out from under a car, brightest along its edges. */
let spill: THREE.Texture | null = null;
const spillTexture = () =>
  (spill ??= canvasTexture(128, 256, (c, w, h) => {
    c.fillStyle = '#000000';
    c.fillRect(0, 0, w, h);
    c.filter = 'blur(13px)';
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.roundRect(w * 0.24, h * 0.17, w * 0.52, h * 0.66, 14);
    c.fill();
    c.filter = 'none';
  }));

/** What color a glow is right now. */
export const glowColor = (glow: GlowId, time: number, into = new THREE.Color()): THREE.Color =>
  glow === 'rainbow' ? into.setHSL((time * 0.18) % 1, 1, 0.6) : into.set(GLOWS[glow].color);

/** Neon tubes along the bottom of a car, and their light on the ground. (No real lamps.) */
function addGlow(root: THREE.Group, glow: GlowId, W: number, L: number) {
  const color = glowColor(glow, 0);
  const tube = noOutline(new THREE.MeshBasicMaterial({ color }));
  const light = noOutline(
    new THREE.MeshBasicMaterial({
      color,
      map: spillTexture(),
      // Not `transparent`, so it's drawn along with the solid things: after the road, before
      // the car (see overGlow), and so never over the wheels. It's see-through all the same.
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  // Drawn as if a little nearer than it is, or it sinks into the racetracks (they're laid a bit
  // above the ground, and Ridge Run's hills bulge up under the middle of a car).
  light.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      mvPosition.xyz *= 1.0 - 0.3 / max( 1.0, length( mvPosition.xyz ) );
      gl_Position = projectionMatrix * mvPosition;`,
    );
  };
  light.customProgramCacheKey = () => 'underglow';
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
    const mesh = addMesh(root, g, m, { x, y, z });
    mesh.castShadow = mesh.receiveShadow = false;
    mesh.userData.always = true; // in either look
    return mesh;
  };
  for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(0.05, 0.05, L * 0.4), tube, s * W * 0.485, 0.2, 0);
    add(new THREE.BoxGeometry(W * 0.7, 0.05, 0.05), tube, 0, 0.22, s * (L / 2 - 0.12));
  }
  add(new THREE.PlaneGeometry(W * 2.3, L * 1.65), light, 0, 0.12, 0).rotation.x = -Math.PI / 2;
  root.children.at(-1)!.renderOrder = 0.5;
  return [tube, light];
}

/** The markings and light bar of a police car. The bar's two halves are named, to flash. */
function addPolice(root: THREE.Group, W: number, L: number, height: number, top: number): void {
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
    const mesh = addMesh(root, g, m, { x, y, z });
    mesh.castShadow = false;
    mesh.userData.always = true; // in either look
    return mesh;
  };
  const side = noOutline(
    new THREE.MeshBasicMaterial({
      map: canvasTexture(512, 128, (c, w, h) => {
        c.fillStyle = '#1b2a5c';
        c.beginPath();
        c.roundRect(0, 14, w, h - 28, 18);
        c.fill();
        c.fillStyle = PALETTE.gold;
        c.fillRect(24, h - 34, w - 48, 6);
        c.fillStyle = '#ffffff';
        c.font = `900 66px ${FONT}`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText('🐾 POLICE', w / 2, h / 2);
      }),
      transparent: true,
    }),
  );
  for (const sx of [-1, 1])
    add(
      new THREE.PlaneGeometry(L * 0.46, 0.5),
      side,
      sx * (W / 2 + 0.06),
      top - 0.36,
      0,
    ).rotation.y = (sx * Math.PI) / 2;
  add(new THREE.BoxGeometry(1.3, 0.08, 0.34), toon('#1e1628'), 0, height + 0.05, -L * 0.04);
  for (const [name, sx, color] of [
    ['siren-red', 1, '#ff2a2a'],
    ['siren-blue', -1, '#2a5bff'],
  ] as const)
    add(
      new THREE.BoxGeometry(0.56, 0.18, 0.3),
      noOutline(new THREE.MeshBasicMaterial({ color })),
      sx * 0.32,
      height + 0.18,
      -L * 0.04,
    ).name = name;
}

/** The officer at the wheel: the same few faces, by the car. */
export function officerLook(id: string): CharacterLook {
  const { species, fur } = lookFor(createRng(id).next);
  return {
    species,
    fur,
    outfit: '#1b2a5c',
    top: 'polo',
    hat: 'cap',
    hatColor: '#1b2a5c',
    uniform: true,
  };
}

/** Whoever's out for a drive in one of the town's cars: the same on every screen. */
export const driverLook = (id: string): Avatar => lookFor(createRng(id).next);

/** Draw a car after its own underglow. */
export function overGlow(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (o instanceof THREE.Mesh && o.renderOrder === 0) o.renderOrder = 1;
  });
}

/** Everything about how a car's drawn, to tell when it needs building again. */
export const lookKey = (model: CarModelId, look: CarLook): string =>
  [model, look.color, look.rims, look.glow].join();

const SIREN = {
  'siren-red': [new THREE.Color('#ff2a2a'), new THREE.Color('#5a1010')],
  'siren-blue': [new THREE.Color('#3a7bff'), new THREE.Color('#101c5a')],
} as const;
/** Red and blue by turns, each a quick double blink. (Only bright paint: no real lamps.) */
function flashSiren(root: THREE.Object3D, time: number, on: boolean): void {
  const beat = (time * 2.4) % 1;
  for (const [name, half] of [
    ['siren-red', 0],
    ['siren-blue', 0.5],
  ] as const) {
    const lamp = root.getObjectByName(name) as THREE.Mesh | undefined;
    const t = (beat + half) % 1;
    const lit = on && t < 0.42 && (t < 0.16 || t > 0.24);
    (lamp?.material as THREE.MeshBasicMaterial | undefined)?.color.copy(SIREN[name][lit ? 0 : 1]);
  }
}

/** Where a car's steering wheel is to whoever's in its seat, in their own space. */
export function wheelFor(parts: CarParts): THREE.Vector3 | null {
  return parts.seat && parts.wheel.clone().sub(parts.seat).divideScalar(parts.seatScale);
}

/** Sit a critter at a car's wheel, for good. */
function driverAt(parts: CarParts, look: CharacterLook): void {
  const rig = buildCharacter(look);
  rig.root.name = 'at-the-wheel';
  rig.setSitting(true, 0);
  if (parts.seat) rig.root.position.copy(parts.seat);
  rig.drive(wheelFor(parts));
  rig.root.scale.setScalar(parts.seatScale);
  parts.root.add(rig.root);
}

/** This much higher or lower (m), a car's on another road: over the bridge, or under it. */
export const OTHER_ROAD = 2.5;

interface Entry {
  /** What it was built as (see lookKey). */
  key: string;
  look: CarLook;
  snap: CarSnapshot;
  parts: CarParts;
  /** Its realistic body, once that look has been on. */
  dress: CarDress | null;
  buffer: SnapshotBuffer;
  /** Seconds (game clock) the alarm flashes until. */
  alarmUntil: number;
  /** Distance rolled, for spinning the wheels. */
  rolled: number;
  last: { x: number; z: number };
  /** How fast it's going (m/s, forward), from how it's moved. */
  speed: number;
  /** Sideways (+ to its left), and how hard it's braking (m/s²). */
  slide: number;
  braking: number;
  /** When it next lets out some smoke. */
  puffAt: number;
  /** Its dents, once it's had any, and which it's showing. */
  dents: DentWork | null;
  dentKey: string;
  /** The crate on it (kept apart from the car, which gets dented and dressed up). */
  cargo: THREE.Group | null;
}

/** Build one car, pointing along +z (rotY 0), its wheels on the ground. */
export function buildCarMesh(modelId: CarModelId, color: string, mods: CarMods = {}): CarParts {
  const model = CAR_DESIGNS[modelId];
  const L = model.length;
  const W = 2;
  const root = new THREE.Group();
  root.name = `car-${modelId}`;
  root.scale.setScalar(CAR_SCALE);
  const paint = toon(color);
  const trim = toon('#2a1838');
  const glass = noOutline(toon('#9fe3ff'));
  const low = modelId === 'roadster';
  const bodyH = low ? 0.6 : 0.8;
  // The body, and the cabin on top (a pickup's cabin sits forward, leaving a bed).
  addMesh(root, new THREE.BoxGeometry(W, bodyH, L), paint, { y: 0.35 + bodyH / 2 });
  // A pickup's or a truck's cabin sits forward (a bed, the mail, or the moving box behind it).
  const truck = modelId === 'mailtruck' || modelId === 'movingtruck';
  const forward = modelId === 'pickup' || truck;
  const cabinL = forward
    ? L * (modelId === 'movingtruck' ? 0.28 : 0.36)
    : modelId === 'bubble'
      ? L * 0.62
      : L * 0.5;
  const cabinZ =
    modelId === 'movingtruck' ? L / 2 - cabinL / 2 - L * 0.03 : forward ? L * 0.15 : -L * 0.04;
  const cabinH = model.height - 0.35 - bodyH;
  const cabin: THREE.Object3D[] = [];
  const top = 0.35 + bodyH;
  // The dashboard and steering wheel, at the front of the cabin (seen from the driver's seat).
  const front = low ? L * 0.06 : cabinZ + cabinL / 2 - 0.12;
  const dash = toon('#3a2850');
  addMesh(root, new THREE.BoxGeometry(W * 0.86, 0.28, 0.4), dash, {
    y: top + 0.14,
    z: front - 0.2,
  });
  const driverX = W * 0.22;
  const wheelAt = new THREE.Vector3(driverX, top + 0.42, front - 0.55);
  const steering = addMesh(root, new THREE.TorusGeometry(0.24, 0.045, 8, 20), toon('#1e1628'), {
    x: wheelAt.x,
    y: wheelAt.y,
    z: wheelAt.z,
  });
  steering.rotation.x = -0.45;
  addMesh(root, new THREE.CylinderGeometry(0.04, 0.04, 0.4, 6), toon('#1e1628'), {
    x: driverX,
    y: top + 0.3,
    z: front - 0.38,
  }).rotation.x = Math.PI / 2 - 0.45;
  // Little dials on the dash.
  for (const dx of [-0.12, 0.12])
    addMesh(
      root,
      new THREE.CylinderGeometry(0.07, 0.07, 0.02, 12),
      noOutline(new THREE.MeshBasicMaterial({ color: '#fff3c2' })),
      {
        x: driverX + dx,
        y: top + 0.29,
        z: front - 0.3,
      },
    );
  const eye = new THREE.Vector3(driverX, top + 0.95, front - 1.45);
  if (low) {
    // A roadster has no roof: a windshield and two seats.
    addMesh(root, new THREE.BoxGeometry(W * 0.9, 0.45, 0.08), glass, {
      y: 0.35 + bodyH + 0.22,
      z: L * 0.08,
    }).rotation.x = -0.4;
    addMesh(root, new THREE.BoxGeometry(W * 0.8, 0.35, 0.9), trim, {
      y: 0.35 + bodyH + 0.1,
      z: -L * 0.12,
    });
  } else {
    // A roof on four pillars over see-through windows, so whoever's at the wheel shows.
    const roofT = 0.14;
    const sideH = cabinH - roofT;
    cabin.push(
      addMesh(root, new THREE.BoxGeometry(W * 0.92, roofT, cabinL), paint, {
        y: top + cabinH - roofT / 2,
        z: cabinZ,
      }),
    );
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        cabin.push(
          addMesh(root, new THREE.BoxGeometry(0.14, sideH, 0.16), paint, {
            x: sx * (W * 0.45 - 0.07),
            y: top + sideH / 2,
            z: cabinZ + sz * (cabinL / 2 - 0.08),
          }),
        );
    const pane = noOutline(
      toon('#bfeeff', { transparent: true, opacity: 0.32, depthWrite: false }),
    );
    const windows = addMesh(root, new THREE.BoxGeometry(W * 0.88, sideH, cabinL - 0.04), pane, {
      y: top + sideH / 2,
      z: cabinZ,
    });
    windows.castShadow = false;
    cabin.push(windows);
  }
  if (modelId === 'pickup') {
    // The open bed at the back.
    addMesh(root, new THREE.BoxGeometry(W * 0.84, 0.1, L * 0.4), trim, {
      y: 0.35 + bodyH + 0.01,
      z: -L * 0.27,
    });
  }
  if (truck) {
    // The cargo: a tall box behind the cab. The mail's is striped red and blue with a letter on
    // each side; the movers' is cream with an orange stripe and their name.
    const mail = modelId === 'mailtruck';
    const back = -L / 2 + 0.05;
    const front = cabinZ - cabinL / 2 - 0.05;
    const boxL = front - back;
    const boxH = model.height - top;
    const boxZ = (front + back) / 2;
    addMesh(root, new THREE.BoxGeometry(W * 0.98, boxH, boxL), mail ? paint : toon('#fff3d6'), {
      y: top + boxH / 2,
      z: boxZ,
    });
    for (const [color, y] of mail
      ? ([
          ['#3a5bd9', 0.55],
          ['#e8414b', 0.38],
        ] as const)
      : ([
          ['#ff9f3a', 0.2],
          ['#6b4a2f', 0.08],
        ] as const))
      addMesh(root, new THREE.BoxGeometry(W * 1.0, 0.12, boxL + 0.02), noOutline(toon(color)), {
        y: top + boxH * y,
        z: boxZ,
      });
    const logo = noOutline(
      new THREE.MeshBasicMaterial({
        map: mail
          ? canvasTexture(128, 128, (c) => {
              c.font = `96px ${FONT}`;
              c.textAlign = 'center';
              c.textBaseline = 'middle';
              c.fillText('📬', 64, 70);
            })
          : canvasTexture(512, 192, (c, w, h) => {
              c.textAlign = 'center';
              c.textBaseline = 'middle';
              c.fillStyle = '#6b4a2f';
              c.font = `900 92px ${FONT}`;
              c.fillText('📦 PAWS', w / 2, h * 0.34);
              c.fillStyle = '#ff7a1a';
              c.font = `900 78px ${FONT}`;
              c.fillText('MOVERS', w / 2, h * 0.76);
            }),
        transparent: true,
      }),
    );
    for (const sx of [-1, 1]) {
      const plate = addMesh(
        root,
        mail ? new THREE.PlaneGeometry(0.9, 0.9) : new THREE.PlaneGeometry(boxL * 0.8, boxL * 0.3),
        logo,
        {
          x: sx * (W * 0.49 + 0.02),
          y: top + boxH * (mail ? 0.78 : 0.58),
          z: boxZ,
        },
      );
      plate.rotation.y = (sx * Math.PI) / 2;
      plate.castShadow = false;
    }
  }
  // Bumpers.
  for (const s of [-1, 1])
    addMesh(root, new THREE.BoxGeometry(W * 1.02, 0.25, 0.2), trim, { y: 0.45, z: s * (L / 2) });

  // The driver's door (left side, +x when pointing +z), on a hinge at its front edge.
  const door = new THREE.Group();
  door.position.set(W / 2 + 0.01, 0.35, cabinZ + cabinL * 0.35);
  const panel = addMesh(door, new THREE.BoxGeometry(0.06, bodyH, cabinL * 0.6), paint, {
    y: bodyH / 2,
    z: -cabinL * 0.3,
  });
  panel.castShadow = false;
  addMesh(door, new THREE.BoxGeometry(0.08, 0.06, 0.25), trim, {
    x: 0.03,
    y: bodyH * 0.7,
    z: -cabinL * 0.5,
  });
  root.add(door);

  // Wheels.
  const wheels: THREE.Object3D[] = [];
  const tire = toon('#1e1628');
  const hub = toon(mods.rims ? RIMS[mods.rims].color : '#d8d4e6');
  for (const wz of [-L * 0.32, L * 0.32])
    for (const wx of [-1, 1]) {
      const wheel = new THREE.Group();
      wheel.position.set(wx * (W / 2 - 0.05), 0.42, wz);
      addMesh(wheel, new THREE.CylinderGeometry(0.42, 0.42, 0.3, 16), tire, {}).rotation.z =
        Math.PI / 2;
      addMesh(wheel, new THREE.BoxGeometry(0.32, 0.5, 0.12), hub, {});
      root.add(wheel);
      wheels.push(wheel);
    }

  // Head and tail lights (their materials flash with the alarm).
  const head = noOutline(new THREE.MeshBasicMaterial({ color: '#fff3c2' }));
  const tail = noOutline(new THREE.MeshBasicMaterial({ color: '#ff5050' }));
  for (const wx of [-0.65, 0.65]) {
    addMesh(root, new THREE.BoxGeometry(0.4, 0.22, 0.06), head, {
      x: wx,
      y: 0.35 + bodyH * 0.6,
      z: L / 2 + 0.01,
    }).castShadow = false;
    addMesh(root, new THREE.BoxGeometry(0.4, 0.22, 0.06), tail, {
      x: wx,
      y: 0.35 + bodyH * 0.6,
      z: -L / 2 - 0.01,
    }).castShadow = false;
  }
  // A roadster's driver sits up behind the wheel (their critter's feet in the footwell).
  // Under a roof they're shrunk to fit, their head in the middle of the windows.
  const sideH = cabinH - 0.14;
  const seatScale = low ? 1 : THREE.MathUtils.clamp(sideH * 0.62, 0.46, 0.6);
  const seat = low
    ? new THREE.Vector3(driverX, top - 0.55, front - 1.15)
    : new THREE.Vector3(driverX, top + sideH * 0.52 - 1.95 * seatScale, front - 0.9);
  if (modelId === 'policecar') addPolice(root, W, L, model.height, top);
  const glow = mods.glow ? addGlow(root, mods.glow, W, L) : [];
  if (mods.glow) overGlow(root);
  return {
    root,
    door,
    wheels,
    lights: [head, tail],
    tag: null,
    cabin,
    eye,
    wheel: wheelAt,
    seat,
    seatScale,
    glow,
  };
}

/** A car that only stands there (in a showroom or a garage): merged with what's around it. */
export function buildDisplayCar(model: CarModelId, color: string): THREE.Group {
  const { root } = buildCarMesh(model, color);
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) finish(o.material as THREE.Material, 'hidden');
  });
  root.userData.car = { model, color } satisfies DisplayCar;
  return root;
}

/** A floating "Ann's Roadster" label over someone's own car. */
function ownerTag(text: string): THREE.Sprite {
  const tex = canvasTexture(512, 96, (c, w, h) => {
    c.font = `900 44px ${FONT}`;
    const tw = Math.min(w - 16, c.measureText(text).width + 40);
    c.beginPath();
    c.roundRect((w - tw) / 2, 8, tw, h - 16, 30);
    c.fillStyle = 'rgba(42, 24, 56, 0.85)';
    c.fill();
    c.lineWidth = 5;
    c.strokeStyle = PALETTE.gold;
    c.stroke();
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = PALETTE.cream;
    c.fillText(text, w / 2, h / 2 + 2, w - 40);
  });
  const sprite = new THREE.Sprite(
    noOutline(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })),
  );
  sprite.scale.set(3.6, 0.68, 1);
  return sprite;
}

/** How far above an open car's seat its name hangs with somebody in it: over ears, hat and name. */
const HEADROOM = 3.9;
/** Cars further than this from the camera aren't drawn (the fog hides them anyway). */
const CAR_DRAWN_WITHIN = 130;

/** Going sideways this fast (m/s), or braking between these (m/s²; any more's a crash), tires let go. */
const SLIDING = 2.4;
const BRAKING = { from: 14, to: 45 };

export class CarFleet {
  private readonly cars = new Map<string, Entry>();
  private readonly group = new THREE.Group();
  private real = false;
  /** The car you're driving: drawn where your own driving puts it. */
  private mine: { id: string; x: number; z: number; rotY: number } | null = null;

  private readonly marks: SkidMarks;
  /** Where a car lets out a bit of smoke: off its tires, or (dark) from under its hood. */
  onWisp: (at: THREE.Vector3, dark: boolean) => void = () => {};
  /** A car's started to slide. */
  onSkid: (at: { x: number; z: number }) => void = () => {};

  constructor(scene: THREE.Scene) {
    this.group.name = 'cars';
    scene.add(this.group);
    this.marks = new SkidMarks(scene);
  }

  /** Replace every car (on joining a lobby). */
  setAll(cars: CarSnapshot[], now: number): void {
    this.clear();
    for (const c of cars) this.upsert(c, now);
  }

  clear(): void {
    for (const id of [...this.cars.keys()]) this.remove(id);
    this.mine = null;
  }

  upsert(snap: CarSnapshot, now: number): void {
    let e = this.cars.get(snap.id);
    const look = this.trying?.id === snap.id ? this.trying.look : snap;
    const key = lookKey(snap.model, look);
    if (!e || e.key !== key) {
      const { mine } = this;
      if (e) this.remove(snap.id);
      if (mine?.id === snap.id) this.mine = mine; // (still at the wheel)
      const parts = buildCarMesh(snap.model, look.color, look);
      const buffer = new SnapshotBuffer();
      buffer.reset({ t: now, x: snap.x, z: snap.z, rotY: snap.rotY });
      e = {
        key,
        look,
        snap,
        parts,
        dress: null,
        buffer,
        alarmUntil: 0,
        rolled: 0,
        last: { x: snap.x, z: snap.z },
        speed: 0,
        slide: 0,
        braking: 0,
        puffAt: 0,
        dents: null,
        dentKey: '',
        cargo: null,
      };
      this.cars.set(snap.id, e);
      this.group.add(parts.root);
      if (this.real) this.dress(e);
      if (snap.kind === 'police') driverAt(parts, officerLook(snap.id));
      if (snap.kind === 'traffic' && snap.driver === snap.id) driverAt(parts, driverLook(snap.id));
      parts.root.position.set(snap.x, 0, snap.z);
      parts.root.rotation.y = snap.rotY;
    } else if (snap.x !== e.snap.x || snap.z !== e.snap.z || snap.rotY !== e.snap.rotY) {
      // Moved without driving (sent home, or parked): jump there.
      if (!snap.driver) e.buffer.reset({ t: now, x: snap.x, z: snap.z, rotY: snap.rotY });
    }
    e.snap = snap;
    // (Thrown out of it?)
    if (snap.kind === 'traffic' && snap.driver !== snap.id)
      e.parts.root.getObjectByName('at-the-wheel')?.removeFromParent();
    this.bash(e);
    if (snap.cargo && !e.cargo) this.group.add((e.cargo = buildCargo(snap.model)));
    else if (!snap.cargo && e.cargo) {
      this.group.remove(e.cargo);
      e.cargo = null;
    }
    // Owned cars wear their owner's name.
    const label =
      (snap.kind === 'owned' || snap.kind === 'work') && snap.ownerName
        ? `${snap.kind === 'work' ? '📬 ' : ''}${snap.ownerName}’s ${CAR_MODELS[snap.model].name}`
        : null;
    if (label && !e.parts.tag) {
      e.parts.tag = ownerTag(label);
      e.parts.tag.position.y = CAR_DESIGNS[snap.model].height + 0.9;
      e.parts.root.add(e.parts.tag);
    }
  }

  /** Cars whose dents have changed: one's seen to each frame, as it's a lot of work. */
  private readonly toBash = new Set<Entry>();

  /** The car you're driving that's all ready to be dented, and in which look. */
  private ready = '';

  /** Get the car you're driving ready for a crash, a panel a frame, so there's no hitch at the bang. */
  private getReady(): void {
    const e = this.mine && this.cars.get(this.mine.id);
    if (!e || !this.mine) return;
    const key = `${this.mine.id} ${this.real} ${e.key}`;
    if (key !== this.ready && !this.dentWork(e).prepare()) this.ready = key;
  }

  /** Show a car's dents, if they've changed. */
  private bash(e: Entry, again = false): void {
    const key = e.snap.dents?.join() ?? '';
    if (key === e.dentKey && !again) return;
    e.dentKey = key;
    if (e.snap.dents || e.dents) this.toBash.add(e);
  }

  private bashOne(): void {
    const [e] = this.toBash;
    if (!e) return;
    this.toBash.delete(e);
    this.dentWork(e).show(e.snap.dents ?? null);
  }

  private dentWork(e: Entry): DentWork {
    const { parts } = e;
    return (e.dents ??= new DentWork(parts.root, CAR_DESIGNS[e.snap.model].length, () => {
      const leave = new Set<THREE.Object3D>(parts.wheels);
      const driver = parts.root.getObjectByName('at-the-wheel');
      if (driver) leave.add(driver);
      parts.root.traverse((o) => {
        if (o instanceof THREE.Mesh && parts.glow.includes(o.material as THREE.MeshBasicMaterial))
          leave.add(o);
      });
      return leave;
    }));
  }

  /** What you're trying on a car at the mod shop: drawn like that, on your screen only. */
  private trying: { id: string; look: CarLook } | null = null;

  /** The car whose name's out of the way, while you look it over. */
  untagged: string | null = null;

  tryOn(id: string, look: CarLook | null): void {
    this.trying = look && { id, look };
    const e = this.cars.get(id);
    if (e) this.upsert(e.snap, performance.now());
  }

  /** Switch every car (and any that arrive later) to the realistic look, or back. */
  setRealIfChanged(on: boolean): void {
    if (on === this.real) return;
    this.real = on;
    for (const e of this.cars.values()) if (on || e.dress) this.dress(e);
  }

  private dress(e: Entry): void {
    e.dress ??= dressCar(e.parts, e.snap.model, e.look.color, e.look.rims);
    e.dress.show(this.real);
    if (e.dentKey) this.bash(e, true);
  }

  remove(id: string): void {
    const e = this.cars.get(id);
    if (!e) return;
    this.toBash.delete(e);
    e.dents?.dispose();
    this.marks.stop(id);
    e.dress?.dispose();
    this.group.remove(e.parts.root);
    if (e.cargo) this.group.remove(e.cargo);
    this.cars.delete(id);
    if (this.mine?.id === id) this.mine = null;
  }

  /** Positions from a server tick (other people's driving). */
  moved(list: Array<{ id: string; x: number; z: number; rotY: number }>, now: number): void {
    for (const m of list) {
      const e = this.cars.get(m.id);
      if (!e || m.id === this.mine?.id) continue;
      e.buffer.push({ t: now, x: m.x, z: m.z, rotY: m.rotY });
      Object.assign(e.snap, { x: m.x, z: m.z, rotY: m.rotY });
    }
  }

  /** Draw a car at your own driving's pose (null: back to the server's). */
  drive(id: string | null, pose?: { x: number; z: number; rotY: number }): void {
    this.mine = id && pose ? { id, ...pose } : null;
  }

  /**
   * Sit inside a car (on your screen only): its roof comes off, and you get a
   * camera shot from the driver's seat over the steering wheel. Null: back out.
   */
  inside(id: string | null): { position: THREE.Vector3; lookAt: THREE.Vector3 } | null {
    for (const [carId, e] of this.cars) for (const c of e.parts.cabin) c.visible = carId !== id;
    const e = id ? this.cars.get(id) : undefined;
    if (!e) return null;
    e.parts.root.updateMatrixWorld(true);
    const m = e.parts.root.matrixWorld;
    return {
      position: e.parts.eye.clone().applyMatrix4(m),
      lookAt: e.parts.wheel
        .clone()
        .add(new THREE.Vector3(0, -0.1, 2.5))
        .applyMatrix4(m),
    };
  }

  alarm(id: string, time: number, seconds: number): void {
    const e = this.cars.get(id);
    if (e) e.alarmUntil = time + seconds;
  }

  ids(): string[] {
    return [...this.cars.keys()];
  }

  get(id: string): CarSnapshot | undefined {
    return this.cars.get(id)?.snap;
  }

  /** Where a car is drawn right now. */
  poseOf(id: string): { x: number; z: number; rotY: number } | undefined {
    const root = this.cars.get(id)?.parts.root;
    return root && { x: root.position.x, z: root.position.z, rotY: root.rotation.y };
  }

  /** Where a car's driver sits in the world, if they're in an open car (null under a roof). */
  seatOf(id: string): {
    x: number;
    y: number;
    z: number;
    rotY: number;
    scale: number;
    wheel: THREE.Vector3 | null;
  } | null {
    const parts = this.cars.get(id)?.parts;
    if (!parts?.seat) return null;
    const at = parts.root.localToWorld(parts.seat.clone());
    return {
      x: at.x,
      y: at.y,
      z: at.z,
      rotY: parts.root.rotation.y,
      scale: parts.seatScale * CAR_SCALE,
      wheel: wheelFor(parts),
    };
  }

  /** Other people's cars on the move, to run into (see bumpCars). */
  traffic(except: string): Array<MovingCar & { target: { carId: string } }> {
    const out = [];
    for (const [id, e] of this.cars) {
      if (id === except || !e.snap.driver) continue;
      const { position, rotation } = e.parts.root;
      out.push({
        target: { carId: id },
        x: position.x,
        z: position.z,
        rotY: rotation.y,
        speed: e.speed,
        length: CAR_MODELS[e.snap.model].length,
        y: position.y,
      });
    }
    return out;
  }

  /** How brightly everyone's lights shine: 1 by day, more after dark. */
  lampGlow = 1;

  /** Police cars whose officer's out on foot: nobody at the wheel. */
  setOfficersOut(ids: Set<string>): void {
    for (const [id, e] of this.cars) {
      if (e.snap.kind !== 'police') continue;
      const driver = e.parts.root.getObjectByName('at-the-wheel');
      if (driver) driver.visible = !ids.has(id);
    }
  }

  /** Police cars with their sirens on, for the sound of them and the map. */
  sirens(): Array<{ x: number; z: number }> {
    return [...this.cars.values()]
      .filter((e) => e.snap.siren)
      .map(({ parts }) => ({ x: parts.root.position.x, z: parts.root.position.z }));
  }

  /** How fast a car's going (m/s). */
  speedOf(id: string): number {
    return this.cars.get(id)?.speed ?? 0;
  }

  /** Something its driver has to say. */
  say(id: string, text: string): void {
    const e = this.cars.get(id);
    if (e?.parts.root.visible) showBubble(e.parts.root, { text });
  }

  /** How high a car is (up on a hill, or the Pretzel's bridge). */
  heightOf(id: string): number {
    return this.cars.get(id)?.parts.root.position.y ?? 0;
  }

  /**
   * The body outline of every car except one (or only the parked ones, for driving into),
   * about as high up as `y`: not the ones over or under a bridge from it.
   */
  hulls(y: number, except?: string, parked = false): Circle[][] {
    const out: Circle[][] = [];
    for (const [id, e] of this.cars) {
      if (id === except || (parked && e.snap.driver)) continue;
      const p = e.parts.root.position;
      if (Math.abs(p.y - y) > OTHER_ROAD) continue;
      out.push(
        carHull({ x: p.x, z: p.z, rotY: e.parts.root.rotation.y }, CAR_MODELS[e.snap.model].length),
      );
    }
    return out;
  }

  /** The car this one's up against, if any, with it at `pose`. */
  touching(id: string, pose: { x: number; z: number; rotY: number }): string | undefined {
    const me = this.cars.get(id);
    if (!me) return undefined;
    const mine = carHull(pose, CAR_MODELS[me.snap.model].length);
    let best: string | undefined;
    let gap = 0.5;
    for (const [other, e] of this.cars) {
      const { position: p, rotation } = e.parts.root;
      if (other === id || Math.abs(p.y - me.parts.root.position.y) > OTHER_ROAD) continue;
      const { length } = CAR_MODELS[e.snap.model];
      if (Math.hypot(p.x - pose.x, p.z - pose.z) > length + 5) continue;
      for (const b of carHull({ x: p.x, z: p.z, rotY: rotation.y }, length))
        for (const a of mine) {
          const apart = Math.hypot(a.x - b.x, a.z - b.z) - a.r - b.r;
          if (apart < gap) [best, gap] = [other, apart];
        }
    }
    return best;
  }

  /** The nearest car within reach of a point, and how far its body is. */
  nearest(x: number, z: number, reach: number): CarSnapshot | undefined {
    let best: CarSnapshot | undefined;
    let bestD = reach;
    for (const e of this.cars.values()) {
      const p = e.parts.root.position;
      for (const c of carHull(
        { x: p.x, z: p.z, rotY: e.parts.root.rotation.y },
        CAR_MODELS[e.snap.model].length,
      )) {
        const d = Math.hypot(x - c.x, z - c.z);
        if (d < bestD) [best, bestD] = [e.snap, d];
      }
    }
    return best;
  }

  /** Where the camera is: cars far past the fog aren't drawn. */
  viewer: { x: number; z: number } | null = null;
  /** Further than usual from up in an aircraft: this many times. */
  farther = 1;

  /** Sliding tires leave their mark, and smoke; so does an engine that's been stove in. */
  private tires(id: string, e: Entry, time: number): void {
    const { root } = e.parts;
    // (Townsfolk out for a drive don't burn rubber.)
    const calm = !!e.snap.driver?.startsWith('traffic-');
    const sliding =
      !calm &&
      (Math.abs(e.slide) > SLIDING ||
        (e.speed > 4 && e.braking > BRAKING.from && e.braking < BRAKING.to));
    if (sliding) {
      if (time > e.puffAt + 0.6) this.onSkid(root.position);
      const back = -CAR_DESIGNS[e.snap.model].length * 0.32;
      const wheels = [0.9, -0.9].map((x) => root.localToWorld(new THREE.Vector3(x, 0.02, back)));
      const across = new THREE.Vector3(Math.cos(root.rotation.y), 0, -Math.sin(root.rotation.y));
      this.marks.slide(id, wheels, across, time);
      if (time >= e.puffAt) {
        e.puffAt = time + 0.07;
        this.onWisp(wheels[Math.random() < 0.5 ? 0 : 1]!.setY(root.position.y + 0.25), false);
      }
    } else {
      this.marks.stop(id);
      if (isSmoking(e.snap.dents) && time >= e.puffAt) {
        e.puffAt = time + 0.3;
        const hood = CAR_DESIGNS[e.snap.model].length * 0.34;
        this.onWisp(root.localToWorld(new THREE.Vector3(0, 1.05, hood)), true);
      }
    }
  }

  update(nowMs: number, time: number, dt: number): void {
    this.marks.update(time);
    this.bashOne();
    this.getReady();
    for (const [id, e] of this.cars) {
      const root = e.parts.root;
      const v = this.viewer;
      root.visible =
        !v ||
        this.mine?.id === id ||
        Math.hypot(root.position.x - v.x, root.position.z - v.z) < CAR_DRAWN_WITHIN * this.farther;
      if (this.mine?.id === id) {
        setOnGround(root, this.mine.x, this.mine.z, this.mine.rotY, dt);
      } else {
        const s = e.buffer.sample(nowMs);
        if (s) {
          setOnGround(root, s.x, s.z, s.rotY, dt);
        }
      }
      if (e.cargo) {
        e.cargo.visible = root.visible;
        e.cargo.position.copy(root.position);
        e.cargo.quaternion.copy(root.quaternion);
        e.cargo.scale.copy(root.scale);
      }
      // Spin the wheels by how far it rolled (backwards in reverse).
      const p = root.position;
      const dx = p.x - e.last.x;
      const dz = p.z - e.last.z;
      const forward = dx * Math.sin(root.rotation.y) + dz * Math.cos(root.rotation.y);
      e.rolled += forward / (0.42 * CAR_SCALE);
      // (A jump, like being sent home, isn't speed.)
      if (dt > 0) {
        const ease = Math.min(1, dt * 10);
        const was = e.speed;
        e.speed += (Math.min(60, forward / dt) - e.speed) * ease;
        const left = dx * Math.cos(root.rotation.y) - dz * Math.sin(root.rotation.y);
        const jumped = Math.hypot(dx, dz) > 4;
        e.slide += ((jumped ? 0 : left / dt) - e.slide) * ease;
        e.braking = was > 1 ? (was - e.speed) / dt : 0;
        if (root.visible) this.tires(id, e, time);
      }
      e.last = { x: p.x, z: p.z };
      for (const w of e.parts.wheels) w.rotation.x = e.rolled;
      if (e.parts.tag) {
        e.parts.tag.visible = id !== this.untagged;
        // Up out of the way of a driver whose head sticks out of the top.
        const { seat } = e.parts;
        const roof = CAR_DESIGNS[e.snap.model].height + 0.9;
        const height = e.cargo ? Math.max(roof, crateSpot(e.snap.model).y + 2) : roof;
        const open = seat && e.parts.seatScale === 1 && e.snap.driver;
        e.parts.tag.position.y = open ? Math.max(height, seat.y + HEADROOM) : height;
      }
      if (e.look.glow === 'rainbow')
        for (const m of e.parts.glow) glowColor('rainbow', time, m.color);
      // The door swings open during a break-in.
      const want = e.snap.breakIn ? -1.1 : 0;
      e.parts.door.rotation.y += (want - e.parts.door.rotation.y) * Math.min(1, dt * 6);
      if (e.snap.kind === 'police') flashSiren(root, time, e.snap.siren === true);
      // Alarm: the lights flash.
      const flashing = time < e.alarmUntil && Math.floor(time * 6) % 2 === 0;
      e.parts.lights[0]!.color.set(
        flashing ? '#ffffff' : time < e.alarmUntil ? '#5a4a20' : '#fff3c2',
      );
      e.parts.lights[1]!.color.set(
        flashing ? '#ff2020' : time < e.alarmUntil ? '#401010' : '#ff5050',
      );
      // (Only cars with somebody in them have their lights on.)
      if (e.snap.driver) for (const l of e.parts.lights) l.color.multiplyScalar(this.lampGlow);
      // Brake lights.
      if (e.snap.driver && e.braking > 2.5) e.parts.lights[1]!.color.multiplyScalar(2.2);
    }
  }
}
