/**
 * Chip Downs, the horse track out the casino's back door: the lot, the dirt oval and its
 * rails, the grandstand, the barn, the tote board, the starting gate, and the
 * horses themselves.
 *
 * The horses run the race book's races. Where each one is comes from the
 * shared clock (see downs.ts): the field from the race's number, how the race
 * goes from its seed once the gates open. The seed reaches us in the race
 * book's table view (raceFeed), the same one the TVs inside draw from, so the
 * track and the TVs always show the same race.
 */
import {
  BARN_JOIN,
  CHIP_DOWNS,
  DOWNS_BARN,
  DOWNS_BOARD,
  DOWNS_RAILS,
  CASINO_BACK,
  DOWNS_DOOR,
  WALL_GAP,
  DOWNS_LAP,
  DOWNS_STAND,
  DOWNS_TRACK,
  STAND_RISE,
  STAND_RUN,
  downsPoint,
  downsRacing,
  gateAway,
  horsePose,
  horses,
  laneOffset,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { sound } from '../audio/sound';
import { finish } from '../style/finish';
import { mergeStatic } from '../style/merge';
import { FONT, PALETTE, addMesh, canvasTexture, noOutline, toon } from '../style/toon';
import { drawRace, raceFeed } from '../ui/horsesLogic';

/** Past this far from the lot, the fog hides it: nothing to move or draw. */
const SEEN_FROM = 170;
/** How far the starting gate rolls into the infield for a race. */
const GATE_ROLL = 11;
const LOT_MIDDLE = {
  x: (CHIP_DOWNS.minX + CHIP_DOWNS.maxX) / 2,
  z: (CHIP_DOWNS.minZ + CHIP_DOWNS.maxZ) / 2,
};
const NORTH = DOWNS_TRACK.z + DOWNS_TRACK.radius;
const INNER = DOWNS_RAILS.inner;
const OUTER = DOWNS_RAILS.outer;
const GATE_GAP = DOWNS_RAILS.gateGap;

export interface ChipDownsScene {
  root: THREE.Group;
  /** The grandstand's roof and back wall: they fade while they're between the camera and you. */
  fadeables: THREE.Object3D[];
  /** Per frame: `now` on the server's clock; `viewer` is you, for the sounds and culling. */
  update(now: number, dt: number, viewer: { x: number; z: number }): void;
  /** Whether a race is being run here now (the crowd in the stand cheers it). */
  racing(now: number): boolean;
}

export function buildChipDowns(): ChipDownsScene {
  const root = new THREE.Group();
  root.name = 'chip-downs';
  const still = new THREE.Group();
  still.name = 'downs-ground';
  root.add(still);
  addGround(still);
  addTrack(still);
  addRails(still);
  addFences(still);
  addGateSign(still);
  const roof = addGrandstand(still);
  addBarn(still);
  addFinishPost(still);
  const board = addToteBoard(still);
  mergeStatic(still);

  const gate = buildStartingGate();
  root.add(gate);
  const field = new FieldOnTrack(root);

  let last = -1;
  let shown = 0;
  let started = -1;
  let finished = -1;
  return {
    root,
    fadeables: [roof],
    racing: (now) => downsRacing(horses.raceAt(now).race, now),
    update(now, dt, viewer) {
      const near = Math.hypot(viewer.x - LOT_MIDDLE.x, viewer.z - LOT_MIDDLE.z) < SEEN_FROM;
      // Drawn only from out back (the casino hides it from the front); heard from nearer.
      root.visible = near && viewer.z < CASINO_BACK + 4;
      if (!near) return;
      shown += dt;
      // The tote board: about ten pictures a second.
      if (shown - last >= 0.1) {
        last = shown;
        board.draw(raceFeed.view, now);
      }
      const { race } = horses.raceAt(now);
      gate.position.z = NORTH - gateAway(race, now) * GATE_ROLL;
      field.update(now, dt);
      // The off, and the winner home, for anyone close enough to hear.
      const at = { x: DOWNS_TRACK.finishX, z: NORTH };
      const run = field.runOf(race);
      const ms = now - horses.gatesOpenAt(race);
      if (ms >= 0 && ms < 2000 && started !== race && run) {
        started = race;
        sound.play('go', { at });
      }
      if (run && finished !== race && ms >= run.times[run.order[0]!]! && ms < horses.RACE_OVER_MS) {
        finished = race;
        sound.play('cheer', { at });
      }
    },
  };
}

// ------------------------------------------------------------------ the horses

type Run = horses.RaceRun & { seed: string };

/**
 * The fields on the track: this race's, and the last one's while it walks back to the
 * barn. Runs are remembered as they're revealed, so the last race's horses keep going
 * after the race book has moved on.
 */
class FieldOnTrack {
  private readonly runs = new Map<number, Run>();
  private readonly fields = new Map<number, HorseModel[]>();

  constructor(private readonly parent: THREE.Group) {}

  runOf(race: number): Run | null {
    return this.runs.get(race) ?? null;
  }

  update(now: number, dt: number): void {
    const view = raceFeed.view;
    if (view?.run) this.runs.set(view.race, view.run);
    const { race } = horses.raceAt(now);
    // Only once the race book has told us about this lobby's races.
    const live = view ? [race - 1, race] : [];
    for (const [r, models] of this.fields)
      if (!live.includes(r)) {
        for (const m of models) m.root.removeFromParent();
        this.fields.delete(r);
      }
    for (const [r] of this.runs) if (r < race - 2) this.runs.delete(r);
    for (const r of live) {
      // The last race's field only if we saw how it went (otherwise it's back in the barn).
      if (r < race && !this.runs.has(r)) continue;
      let models = this.fields.get(r);
      if (!models) {
        models = horses.fieldFor(r).map((runner, i) => new HorseModel(runner, i + 1));
        for (const m of models) this.parent.add(m.root);
        this.fields.set(r, models);
      }
      const run = this.runs.get(r) ?? null;
      models.forEach((m, i) => m.place(horsePose(r, i, run, now), dt));
    }
  }
}

const SKIN = '#f0c39a';

/** A cartoon racehorse and its jockey, facing +z: legs that walk and gallop, a bobbing ride. */
class HorseModel {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly legs: THREE.Group[] = [];
  private readonly jockey = new THREE.Group();
  private readonly tail: THREE.Mesh;
  private phase = Math.random() * Math.PI * 2;
  private heading: number | null = null;

  constructor(runner: horses.Runner, number: number) {
    const coat = toon(runner.coat);
    const dark = toon(new THREE.Color(runner.coat).multiplyScalar(0.45));
    const hoof = toon('#2a1c14');
    const silks = toon(runner.silks);
    this.root.add(this.body);
    // The barrel, neck and head.
    const barrel = addMesh(this.body, new THREE.CapsuleGeometry(0.36, 1.15, 6, 12), coat, {
      y: 1.35,
    });
    barrel.rotation.x = Math.PI / 2;
    const neck = addMesh(this.body, new THREE.BoxGeometry(0.32, 0.95, 0.42), coat, {
      y: 1.82,
      z: 0.86,
    });
    neck.rotation.x = 0.55;
    const head = addMesh(this.body, new THREE.BoxGeometry(0.3, 0.32, 0.78), coat, {
      y: 2.16,
      z: 1.32,
    });
    head.rotation.x = 0.75;
    for (const side of [-1, 1]) {
      addMesh(this.body, new THREE.ConeGeometry(0.06, 0.18, 5), coat, {
        x: side * 0.1,
        y: 2.45,
        z: 1.12,
      });
      addMesh(this.body, new THREE.SphereGeometry(0.045, 6, 4), toon(PALETTE.ink), {
        x: side * 0.16,
        y: 2.28,
        z: 1.28,
      });
    }
    const mane = addMesh(this.body, new THREE.BoxGeometry(0.1, 0.9, 0.14), dark, {
      y: 1.95,
      z: 0.72,
    });
    mane.rotation.x = 0.55;
    this.tail = addMesh(this.body, new THREE.CylinderGeometry(0.1, 0.04, 0.9, 6), dark, {
      y: 1.2,
      z: -1.05,
    });
    this.tail.rotation.x = -0.5;
    // The saddle cloth, numbered both sides.
    addMesh(this.body, new THREE.BoxGeometry(0.76, 0.34, 0.62), toon('#ffffff'), {
      y: 1.6,
      z: -0.05,
    });
    const tag = noOutline(
      new THREE.MeshBasicMaterial({
        map: canvasTexture(64, 64, (c, w, h) => {
          c.fillStyle = '#ffffff';
          c.fillRect(0, 0, w, h);
          c.fillStyle = PALETTE.ink;
          c.font = `900 50px ${FONT}`;
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillText(String(number), w / 2, h / 2 + 3);
        }),
      }),
    );
    for (const side of [-1, 1]) {
      const plate = addMesh(this.body, new THREE.PlaneGeometry(0.3, 0.3), tag, {
        x: side * 0.385,
        y: 1.6,
        z: -0.05,
      });
      plate.rotation.y = (side * Math.PI) / 2;
      plate.castShadow = false;
    }
    // Legs hang from the hips and shoulders, so they swing from the top.
    for (const [x, z] of [
      [-0.2, 0.62],
      [0.2, 0.62],
      [-0.2, -0.62],
      [0.2, -0.62],
    ] as const) {
      const leg = new THREE.Group();
      leg.position.set(x, 1.15, z);
      addMesh(leg, new THREE.CylinderGeometry(0.08, 0.06, 1.0, 6), coat, { y: -0.5 });
      addMesh(leg, new THREE.CylinderGeometry(0.075, 0.085, 0.14, 6), hoof, { y: -1.06 });
      this.body.add(leg);
      this.legs.push(leg);
    }
    // The jockey, crouched over the withers in the silks.
    this.jockey.position.set(0, 1.78, 0.15);
    this.body.add(this.jockey);
    const torso = addMesh(this.jockey, new THREE.BoxGeometry(0.34, 0.46, 0.28), silks, {
      y: 0.28,
    });
    torso.rotation.x = 0.35;
    addMesh(this.jockey, new THREE.SphereGeometry(0.15, 10, 8), toon(SKIN), { y: 0.62, z: 0.12 });
    const cap = addMesh(
      this.jockey,
      new THREE.SphereGeometry(0.16, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2),
      silks,
      { y: 0.66, z: 0.12 },
    );
    cap.rotation.x = -0.15;
    for (const side of [-1, 1]) {
      const thigh = addMesh(this.jockey, new THREE.BoxGeometry(0.12, 0.12, 0.38), toon('#ffffff'), {
        x: side * 0.25,
        y: 0.02,
        z: 0.06,
      });
      thigh.rotation.x = -0.3;
      const arm = addMesh(this.jockey, new THREE.BoxGeometry(0.09, 0.09, 0.42), silks, {
        x: side * 0.17,
        y: 0.36,
        z: 0.3,
      });
      arm.rotation.x = 0.5;
    }
    this.root.visible = false;
  }

  /** Put it where it is (null: in the barn), and move its legs for how fast it's going. */
  place(pose: ReturnType<typeof horsePose>, dt: number): void {
    this.root.visible = pose !== null;
    if (!pose) {
      this.heading = null;
      return;
    }
    this.root.position.set(pose.x, 0, pose.z);
    // Turn smoothly (a quick about-turn in the gate, not a snap).
    if (this.heading === null) this.heading = pose.rotY;
    const diff = Math.atan2(Math.sin(pose.rotY - this.heading), Math.cos(pose.rotY - this.heading));
    this.heading += diff * Math.min(1, dt * 5);
    this.root.rotation.y = this.heading;
    const galloping = pose.speed > 3;
    // Strides a second: a walk's slow four-beat, a gallop's quick one.
    this.phase += dt * (galloping ? 13 : pose.speed * 3.6);
    const swing = galloping ? 0.85 : pose.speed > 0 ? 0.35 : 0;
    const beats = galloping
      ? [0, 0.35, Math.PI, Math.PI + 0.35]
      : [0, Math.PI, Math.PI / 2, -Math.PI / 2];
    this.legs.forEach((leg, i) => {
      leg.rotation.x = Math.sin(this.phase + beats[i]!) * swing;
    });
    this.body.position.y = galloping ? Math.abs(Math.sin(this.phase)) * 0.12 : 0;
    this.body.rotation.x = galloping ? Math.sin(this.phase) * 0.05 : 0;
    this.jockey.rotation.x = galloping ? 0.35 : 0;
    this.jockey.position.y = 1.78 + (galloping ? Math.sin(this.phase * 2) * 0.04 : 0);
    this.tail.rotation.x = galloping ? -1.1 : -0.5 + Math.sin(this.phase * 0.5) * 0.08;
  }
}

/** Six stalls across the home straight, on the line; rolled into the infield for the race. */
function buildStartingGate(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'starting-gate';
  const frame = toon('#2fae64');
  const white = toon('#ffffff');
  const across = (i: number) => laneOffset(0) - 0.525 + i * 1.05;
  const x0 = DOWNS_TRACK.finishX;
  const len = 2.6;
  for (let i = 0; i <= horses.RUNNERS; i++) {
    addMesh(g, new THREE.BoxGeometry(len, 1.5, 0.08), i % 2 ? white : frame, {
      x: x0 - 0.2,
      y: 1.2,
      z: across(i),
    });
    // Legs with wheels, at each end of every partition.
    for (const dx of [-len / 2, len / 2])
      addMesh(g, new THREE.CylinderGeometry(0.06, 0.06, 0.5, 6), frame, {
        x: x0 - 0.2 + dx,
        y: 0.25,
        z: across(i),
      });
  }
  const span = across(horses.RUNNERS) - across(0);
  const mid = (across(0) + across(horses.RUNNERS)) / 2;
  for (const dx of [-len / 2, len / 2])
    addMesh(g, new THREE.BoxGeometry(0.2, 0.25, span + 0.3), frame, {
      x: x0 - 0.2 + dx,
      y: 2.4,
      z: mid,
    });
  // The numbers along the top, facing the stand.
  const numbers = canvasTexture(512, 64, (c, w, h) => {
    c.fillStyle = PALETTE.ink;
    c.fillRect(0, 0, w, h);
    c.font = `900 44px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (let i = 0; i < horses.RUNNERS; i++) {
      c.fillStyle = '#ffffff';
      c.fillText(String(horses.RUNNERS - i), ((i + 0.5) * w) / horses.RUNNERS, h / 2 + 2);
    }
  });
  const plate = addMesh(
    g,
    new THREE.PlaneGeometry(span, 0.4),
    noOutline(new THREE.MeshBasicMaterial({ map: numbers })),
    { x: x0 - 0.2, y: 2.75, z: mid },
  );
  plate.rotation.y = Math.PI / 2;
  plate.castShadow = false;
  // Laid out across the straight from its center line; moved as a whole.
  g.position.z = NORTH;
  return g;
}

// ------------------------------------------------------------------ the grounds

function flat(
  g: THREE.Group,
  w: number,
  d: number,
  material: THREE.Material,
  x: number,
  z: number,
  y: number,
): THREE.Mesh {
  const m = addMesh(g, new THREE.PlaneGeometry(w, d), material, { x, y, z });
  m.rotation.x = -Math.PI / 2;
  m.castShadow = false;
  return m;
}

function addGround(g: THREE.Group): void {
  const { minX, maxX, minZ, maxZ } = CHIP_DOWNS;
  const lawn = canvasTexture(
    64,
    64,
    (c, w, h) => {
      c.fillStyle = '#3a8a4e';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#409656';
      c.fillRect(0, 0, w, h / 2);
    },
    [1, (maxZ - minZ) / 4],
  );
  flat(
    g,
    maxX - minX,
    maxZ - minZ,
    noOutline(finish(toon('#ffffff', { map: lawn }), 'grass')),
    LOT_MIDDLE.x,
    LOT_MIDDLE.z,
    0.004,
  );
  // The path from the casino's back door down into the lot, and from the barn to the track.
  const path = noOutline(toon('#c9a26b'));
  const wall = CASINO_BACK - WALL_GAP - 0.25;
  flat(g, DOWNS_DOOR.width, wall - maxZ + 0.5, path, DOWNS_DOOR.x, (wall + maxZ - 0.5) / 2, 0.006);
  const join = downsPoint(BARN_JOIN, OUTER);
  flat(
    g,
    join.x - DOWNS_BARN.maxX + 0.5,
    4,
    path,
    (join.x + DOWNS_BARN.maxX) / 2,
    DOWNS_BARN.doorZ,
    0.006,
  );
}

/** The dirt: a ribbon round the center line, with the finish line painted across it. */
function addTrack(g: THREE.Group): void {
  const step = 1;
  const n = Math.ceil(DOWNS_LAP / step);
  const positions: number[] = [];
  const uvs: number[] = [];
  for (let i = 0; i <= n; i++) {
    const s = (i / n) * DOWNS_LAP;
    for (const [off, u] of [
      [-DOWNS_TRACK.width / 2, 0],
      [DOWNS_TRACK.width / 2, 1],
    ] as const) {
      const p = downsPoint(s, off);
      positions.push(p.x, 0, p.z);
      uvs.push(u, s / 4);
    }
  }
  const index: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = i * 2;
    index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  // Normals up, whichever way round the triangles wound.
  const normals = geometry.getAttribute('normal');
  for (let i = 0; i < normals.count; i++) normals.setXYZ(i, 0, 1, 0);
  const dirt = canvasTexture(
    64,
    64,
    (c, w, h) => {
      c.fillStyle = '#b07a4a';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#a06c40';
      for (let i = 0; i < 40; i++) c.fillRect((i * 37) % w, (i * 23) % h, 3, 2);
    },
    [2, 1],
  );
  const mesh = addMesh(
    g,
    geometry,
    noOutline(finish(toon('#ffffff', { map: dirt, side: THREE.DoubleSide }), 'dirt')),
    {
      y: 0.01,
    },
  );
  mesh.castShadow = false;
  // The finish line.
  flat(g, 0.35, DOWNS_TRACK.width, noOutline(toon('#ffffff')), DOWNS_TRACK.finishX, NORTH, 0.016);
}

/** White rails either side of the dirt: posts, and a rail along their tops. */
function addRails(g: THREE.Group): void {
  const white = toon('#ffffff');
  const post = new THREE.CylinderGeometry(0.06, 0.06, 1, 6);
  for (const [off, gap] of [
    [INNER, (s: number) => s < GATE_GAP || s > DOWNS_LAP - GATE_GAP],
    // The outside rail opens where the path to the barn leaves the track.
    [OUTER, (s: number) => Math.abs(s - BARN_JOIN) < DOWNS_RAILS.barnGap],
  ] as const) {
    const step = 1.5;
    for (let s = 0; s < DOWNS_LAP; s += step) {
      const next = Math.min(s + step, DOWNS_LAP);
      if (gap(s) || gap(next)) continue;
      const a = downsPoint(s, off);
      const b = downsPoint(next, off);
      if (Math.round(s / step) % 2 === 0) addMesh(g, post, white, { x: a.x, y: 0.5, z: a.z });
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      const rail = addMesh(g, new THREE.BoxGeometry(0.1, 0.1, length + 0.05), white, {
        x: (a.x + b.x) / 2,
        y: 1,
        z: (a.z + b.z) / 2,
      });
      rail.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
    }
  }
}

/** A white post-and-rail fence round the lot, open at the gate and the barn door. */
function addFences(g: THREE.Group): void {
  const wood = toon('#f3efe6');
  const { minX, maxX, minZ, maxZ } = CHIP_DOWNS;
  const e = 0.5;
  const run = (ax: number, az: number, bx: number, bz: number) => {
    const length = Math.hypot(bx - ax, bz - az);
    const posts = Math.max(1, Math.round(length / 2.5));
    for (let i = 0; i <= posts; i++)
      addMesh(g, new THREE.BoxGeometry(0.16, 1.2, 0.16), wood, {
        x: ax + ((bx - ax) * i) / posts,
        y: 0.6,
        z: az + ((bz - az) * i) / posts,
      });
    for (const y of [0.55, 1.0]) {
      const rail = addMesh(g, new THREE.BoxGeometry(0.08, 0.12, length), wood, {
        x: (ax + bx) / 2,
        y,
        z: (az + bz) / 2,
      });
      rail.rotation.y = Math.atan2(bx - ax, bz - az);
    }
  };
  const [gx0, gx1] = [DOWNS_DOOR.x - DOWNS_DOOR.width / 2, DOWNS_DOOR.x + DOWNS_DOOR.width / 2];
  const wall = CASINO_BACK - WALL_GAP - 0.3;
  // The far (south) side; the east; the north, open where the path from the back door comes
  // in, and along the path to the casino; the west, open at the barn.
  run(minX - e, minZ - e, maxX + e, minZ - e);
  run(maxX + e, minZ - e, maxX + e, maxZ + e);
  run(maxX + e, maxZ + e, gx1, maxZ + e);
  run(gx1, maxZ + e, gx1, wall);
  run(gx0, wall, gx0, maxZ + e);
  run(gx0, maxZ + e, minX - e, maxZ + e);
  run(minX - e, maxZ + e, minX - e, DOWNS_BARN.maxZ);
  run(minX - e, DOWNS_BARN.minZ, minX - e, minZ - e);
}

/** An arch over the path where it comes into the lot from the casino's back door. */
function addGateSign(g: THREE.Group): void {
  const sign = canvasTexture(512, 128, (c, w, h) => {
    c.beginPath();
    c.roundRect(6, 6, w - 12, h - 12, 30);
    c.fillStyle = '#2c6b40';
    c.fill();
    c.lineWidth = 8;
    c.strokeStyle = PALETTE.gold;
    c.stroke();
    c.font = `900 60px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = PALETTE.cream;
    c.fillText('🏇 CHIP DOWNS', w / 2, h / 2 + 3);
  });
  const wood = toon(PALETTE.woodDark);
  const z = CHIP_DOWNS.maxZ + 0.5;
  const x = DOWNS_DOOR.x;
  const width = DOWNS_DOOR.width + 0.6;
  // Two posts, a crossbeam on them, and the sign sitting on the beam, above it all.
  const top = 3.2;
  for (const side of [-1, 1])
    addMesh(g, new THREE.BoxGeometry(0.3, top, 0.3), wood, {
      x: x + (side * width) / 2,
      y: top / 2,
      z,
    });
  addMesh(g, new THREE.BoxGeometry(width + 0.5, 0.25, 0.35), wood, { x, y: top + 0.12, z });
  for (const turn of [Math.PI, 0]) {
    const plate = addMesh(
      g,
      new THREE.PlaneGeometry(width, width / 4),
      noOutline(new THREE.MeshBasicMaterial({ map: sign, transparent: true })),
      { x, y: top + 0.25 + width / 8, z: z + (turn ? -0.2 : 0.2) },
    );
    plate.rotation.y = turn;
    plate.castShadow = false;
  }
}

/** Bleachers along the home straight, stepping back north, under a striped roof. */
function addGrandstand(g: THREE.Group): THREE.Group {
  const s = DOWNS_STAND;
  const length = s.to - s.from;
  const x = (s.from + s.to) / 2;
  const step = toon('#d8d4e6');
  const seats = [toon('#2fae64'), toon('#25914f')];
  for (let row = 0; row < s.rows; row++) {
    const top = (row + 1) * STAND_RISE;
    addMesh(g, new THREE.BoxGeometry(length, top - 0.08, STAND_RUN), step, {
      x,
      y: (top - 0.08) / 2,
      z: s.front + (row + 0.5) * STAND_RUN,
    });
    addMesh(g, new THREE.BoxGeometry(length + 0.06, 0.12, STAND_RUN * 0.62), seats[row % 2]!, {
      x,
      y: top - 0.02,
      z: s.front + row * STAND_RUN + STAND_RUN * 0.31 - 0.02,
    });
  }
  const back = s.front + s.rows * STAND_RUN + 0.15;
  const wallH = s.rows * STAND_RISE + 0.9;
  // The back wall, the roof and its posts: one piece that fades out of the camera's way.
  const cover = new THREE.Group();
  g.add(cover);
  const ink = toon(PALETTE.ink);
  addMesh(cover, new THREE.BoxGeometry(length + 0.4, wallH, 0.3), ink, {
    x,
    y: wallH / 2,
    z: back,
  });
  // The roof, on posts along the back and at the ends, sloping down to the front.
  const roofY = wallH + 3;
  for (let px = s.from; px <= s.to + 0.01; px += length / 4)
    addMesh(cover, new THREE.CylinderGeometry(0.12, 0.12, roofY, 8), ink, {
      x: px,
      y: roofY / 2,
      z: back,
    });
  const depth = s.rows * STAND_RUN + 2.5;
  const stripes = canvasTexture(
    128,
    16,
    (c, w, h) => {
      for (let i = 0; i < 8; i++) {
        c.fillStyle = i % 2 ? '#ffffff' : PALETTE.red;
        c.fillRect((i * w) / 8, 0, w / 8, h);
      }
    },
    [length / 8, 1],
  );
  const roof = addMesh(
    cover,
    new THREE.BoxGeometry(length + 1, 0.2, depth),
    toon('#ffffff', { map: stripes }),
    { x, y: roofY - 0.6, z: back - depth / 2 + 0.3 },
  );
  roof.rotation.x = -0.18;
  // Flags along the roof's back edge.
  const flags = ['#e8414b', '#ffc83d', '#4b8bff', '#2fae64'];
  for (let fx = s.from + 2; fx <= s.to - 2; fx += 5) {
    addMesh(cover, new THREE.CylinderGeometry(0.05, 0.05, 1.8, 6), ink, {
      x: fx,
      y: roofY + 0.9,
      z: back,
    });
    addMesh(cover, new THREE.BoxGeometry(0.9, 0.55, 0.04), toon(flags[Math.round(fx) % 4]!), {
      x: fx + 0.45,
      y: roofY + 1.5,
      z: back,
    });
  }
  // Kept out of the merge, so it fades on its own.
  cover.traverse((o) => (o.userData.dynamic = true));
  return cover;
}

/** The barn the horses come out of: red, with a white-trimmed door facing the track. */
function addBarn(g: THREE.Group): void {
  const b = DOWNS_BARN;
  const w = b.maxX - b.minX;
  const d = b.maxZ - b.minZ;
  const x = (b.minX + b.maxX) / 2;
  const z = (b.minZ + b.maxZ) / 2;
  const red = toon('#b8323a');
  const white = toon('#f3efe6');
  const h = 4.2;
  addMesh(g, new THREE.BoxGeometry(w, h, d), red, { x, y: h / 2, z });
  // A gable roof along z: two slabs leaning together.
  for (const side of [-1, 1]) {
    const slab = addMesh(g, new THREE.BoxGeometry(w / 2 + 0.9, 0.25, d + 0.8), toon('#4a3a3a'), {
      x: x + (side * w) / 4,
      y: h + 1.05,
      z,
    });
    slab.rotation.z = -side * 0.5;
  }
  // The gable ends.
  const gable = new THREE.Shape([
    new THREE.Vector2(-w / 2, 0),
    new THREE.Vector2(w / 2, 0),
    new THREE.Vector2(0, 2.1),
  ]);
  for (const end of [b.minZ - 0.01, b.maxZ + 0.01])
    addMesh(g, new THREE.ShapeGeometry(gable), toon('#b8323a', { side: THREE.DoubleSide }), {
      x,
      y: h,
      z: end,
    });
  // The door: dark inside, white frame and cross braces.
  const door = flat(
    g,
    3.6,
    3.2,
    noOutline(new THREE.MeshBasicMaterial({ color: '#2a1610' })),
    b.maxX + 0.02,
    b.doorZ,
    1.6,
  );
  door.rotation.set(0, Math.PI / 2, 0);
  for (const dz of [-1.9, 1.9])
    addMesh(g, new THREE.BoxGeometry(0.2, 3.4, 0.2), white, {
      x: b.maxX + 0.05,
      y: 1.7,
      z: b.doorZ + dz,
    });
  addMesh(g, new THREE.BoxGeometry(0.2, 0.2, 4), white, { x: b.maxX + 0.05, y: 3.35, z: b.doorZ });
  // A hayloft window over the door.
  addMesh(g, new THREE.BoxGeometry(0.1, 0.9, 1.1), white, {
    x: b.maxX + 0.03,
    y: h + 0.6,
    z: b.doorZ,
  });
}

/** The finish post: on the outside rail, by the line, striped, with a disc on top. */
function addFinishPost(g: THREE.Group): void {
  const p = downsPoint(0, OUTER + 0.3);
  addMesh(g, new THREE.CylinderGeometry(0.07, 0.07, 3.2, 8), toon('#ffffff'), {
    x: p.x,
    y: 1.6,
    z: p.z,
  });
  const disc = addMesh(g, new THREE.CylinderGeometry(0.45, 0.45, 0.08, 16), toon(PALETTE.red), {
    x: p.x,
    y: 3.3,
    z: p.z,
  });
  disc.rotation.z = Math.PI / 2;
}

/** The tote board in the infield: the race book's screen, big, facing the stand. */
function addToteBoard(g: THREE.Group): {
  draw(view: typeof raceFeed.view, now: number): void;
} {
  const { x, z, width, height, lift, postBack } = DOWNS_BOARD;
  const ink = toon(PALETTE.ink);
  // The legs stand behind the board (its back is 0.2 behind z), up to just below its top.
  for (const side of [-1, 1])
    addMesh(g, new THREE.BoxGeometry(0.5, lift + height - 0.4, 0.5), ink, {
      x: x + side * (width / 2 - 1),
      y: (lift + height - 0.4) / 2,
      z: z - postBack,
    });
  addMesh(g, new THREE.BoxGeometry(width + 0.4, height + 0.4, 0.3), ink, {
    x,
    y: lift + height / 2,
    z: z - 0.05,
  });
  const W = 640;
  const H = Math.round((W * height) / width);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const screen = addMesh(
    g,
    new THREE.PlaneGeometry(width, height),
    noOutline(new THREE.MeshBasicMaterial({ map: texture })),
    { x, y: lift + height / 2, z: z + 0.12 },
  );
  screen.castShadow = false;
  // Not merged: its picture changes.
  screen.userData.dynamic = true;
  return {
    draw(view, now) {
      drawRace(canvas.getContext('2d')!, W, H, view, now);
      texture.needsUpdate = true;
    },
  };
}
