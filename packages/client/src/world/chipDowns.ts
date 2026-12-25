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
  DOWNS_TRACK,
  downsPoint,
  downsRacing,
  gateAway,
  gateShut,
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
import { Dust, buildGrandstand, buildRails, buildVenue, venueStuffs } from './downsVenue';
import { HorseModel } from './racehorse';
import { Kit } from '../style/kit';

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
  update(now: number, dt: number, viewer: { x: number; y?: number; z: number }): void;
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
  addFences(still);
  addGateSign(still);
  addBarn(still);
  const board = addToteBoard(still);
  mergeStatic(still);
  const venue = new THREE.Group();
  venue.name = 'downs-venue';
  root.add(venue);
  buildRails(venue, railOpen);
  buildVenue(venue);
  const roof = buildGrandstand(venue);

  const gate = buildStartingGate();
  root.add(gate.root);
  const dust = new Dust();
  root.add(dust.points);
  const field = new FieldOnTrack(root, dust);

  let last = -1;
  let shown = 0;
  let started = -1;
  let finished = -1;
  let beat = 0;
  return {
    root,
    fadeables: [roof],
    racing: (now) => downsRacing(horses.raceAt(now).race, now),
    update(now, dt, viewer) {
      // (From up in the air, there's nothing in the way.)
      const aloft = (viewer.y ?? 0) > 9;
      const away = Math.hypot(viewer.x - LOT_MIDDLE.x, viewer.z - LOT_MIDDLE.z);
      const near = away < (aloft ? SEEN_FROM * 3 : SEEN_FROM);
      // Drawn only from out back (the casino hides it from the front); heard from nearer.
      root.visible = near && (aloft || viewer.z < CASINO_BACK + 4);
      if (!near) return;
      shown += dt;
      // The tote board: about ten pictures a second.
      if (shown - last >= 0.1) {
        last = shown;
        board.draw(raceFeed.view, now);
      }
      const { race } = horses.raceAt(now);
      gate.root.position.z = NORTH - gateAway(race, now) * GATE_ROLL;
      gate.swing(gateShut(race, now), dt);
      field.update(now, dt);
      dust.update(dt);
      // The thunder of hooves, from wherever the field is.
      beat += dt;
      if (field.leader && beat > 0.24) {
        beat = 0;
        sound.play('hooves', { at: field.leader });
      }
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

  constructor(
    private readonly parent: THREE.Group,
    private readonly dust: Dust,
  ) {}

  /** The horse in front, while they're running. */
  leader: { x: number; z: number } | null = null;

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
    this.leader = null;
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
      models.forEach((m, i) => {
        const pose = horsePose(r, i, run, now);
        m.place(pose, dt);
        if (!pose || pose.speed < 4) return;
        this.leader = pose;
        if (Math.random() < dt * 14) this.dust.kick(pose.x, pose.z, pose.rotY);
      });
    }
  }
}

/**
 * Six padded stalls across the home straight, on the line; rolled into the infield for the
 * race. Each has a pair of doors at the front, which spring open for the off.
 */
function buildStartingGate(): { root: THREE.Group; swing(shut: boolean, dt: number): void } {
  const root = new THREE.Group();
  root.name = 'starting-gate';
  const kit = new Kit();
  const across = (i: number) => laneOffset(0) - 0.525 + i * 1.05;
  const x0 = DOWNS_TRACK.finishX - 0.2;
  const len = 2.8;
  const GREEN = '#1f7a4c';
  const span = across(horses.RUNNERS) - across(0);
  const mid = (across(0) + across(horses.RUNNERS)) / 2;
  for (let i = 0; i <= horses.RUNNERS; i++) {
    const z = across(i);
    // Padded partitions between steel uprights.
    kit.box('leather', i % 2 ? '#efe9da' : GREEN, [len - 0.3, 1.0, 0.13], [x0, 1.25, z], 0.06);
    kit.box('metal', '#aeb3bf', [len, 0.06, 0.06], [x0, 1.84, z]);
    kit.box('metal', '#aeb3bf', [len, 0.06, 0.06], [x0, 0.62, z]);
    for (const dx of [-len / 2, len / 2]) {
      kit.box('matte', GREEN, [0.12, 3, 0.12], [x0 + dx, 1.62, z], 0.02);
      kit.add(
        'leather',
        new THREE.CylinderGeometry(0.17, 0.17, 0.1, 16)
          .rotateX(Math.PI / 2)
          .translate(x0 + dx, 0.17, z),
        '#1b1820',
      );
    }
  }
  for (const dx of [-len / 2, 0, len / 2])
    kit.box('matte', GREEN, [0.16, 0.2, span + 0.4], [x0 + dx, 3.1, mid], 0.03);
  for (const dz of [across(0), across(horses.RUNNERS)])
    kit.box('matte', GREEN, [len + 0.2, 0.2, 0.16], [x0, 3.1, dz], 0.03);
  // A striped canopy along the top.
  for (let i = 0; i < 12; i++)
    kit.box(
      'cloth',
      i % 2 ? '#ffffff' : '#d8343f',
      [len + 0.5, 0.05, (span + 0.7) / 12],
      [x0, 3.24, across(0) - 0.35 + ((i + 0.5) * (span + 0.7)) / 12],
    );
  kit.build(root, venueStuffs(), true);
  // The numbers along the top, facing the way the stand looks.
  const numbers = canvasTexture(768, 80, (c, w, h) => {
    c.fillStyle = PALETTE.ink;
    c.fillRect(0, 0, w, h);
    c.font = `900 60px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffffff';
    for (let i = 0; i < horses.RUNNERS; i++)
      c.fillText(String(horses.RUNNERS - i), ((i + 0.5) * w) / horses.RUNNERS, h / 2 + 4);
  });
  const plateAt = (x: number, turn: number, map: THREE.Texture) => {
    const plate = addMesh(
      root,
      new THREE.PlaneGeometry(span, span / 9.6),
      noOutline(new THREE.MeshBasicMaterial({ map })),
      { x, y: 2.68, z: mid },
    );
    plate.rotation.y = turn;
    plate.castShadow = false;
  };
  plateAt(x0 + len / 2 + 0.09, Math.PI / 2, numbers);
  // The front doors, hinged on the uprights.
  const doors: Array<{ hinge: THREE.Group; way: number }> = [];
  for (let i = 0; i < horses.RUNNERS; i++)
    for (const way of [1, -1]) {
      const hinge = new THREE.Group();
      hinge.position.set(x0 - len / 2, 0, way > 0 ? across(i) + 0.07 : across(i + 1) - 0.07);
      const leaf = new Kit();
      leaf.box('metal', '#d6dae2', [0.05, 1.5, 0.05], [0, 1.35, way * 0.43]);
      for (const y of [0.65, 1.0, 1.35, 1.7, 2.05])
        leaf.box('metal', '#d6dae2', [0.04, 0.05, 0.44], [0, y, way * 0.22]);
      leaf.box('leather', '#d8343f', [0.07, 0.4, 0.36], [0.01, 1.35, way * 0.21], 0.03);
      leaf.build(hinge, venueStuffs());
      root.add(hinge);
      doors.push({ hinge, way });
    }
  root.position.z = NORTH;
  let open = 1;
  return {
    root,
    swing(shut, dt) {
      const to = shut ? 0 : 1;
      // Slowly shut, then open with a bang.
      open += (to - open) * Math.min(1, dt * (shut ? 5 : 22));
      for (const { hinge, way } of doors) hinge.rotation.y = -way * open * 1.75;
    },
  };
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

/** Whether the rail `off` meters out is open here: at the gate, and where the barn's path joins. */
const railOpen = (off: number, s: number) =>
  off === INNER
    ? s < GATE_GAP || s > DOWNS_LAP - GATE_GAP
    : Math.abs(s - BARN_JOIN) < DOWNS_RAILS.barnGap;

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
