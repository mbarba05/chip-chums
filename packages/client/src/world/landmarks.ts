/**
 * What the realistic look adds to the post office, Chip Park, and the backs of the shops on
 * Main Street. Like the rest of that look, nothing here changes where you can walk.
 */
import {
  CASINO_FLOOR,
  FOUNTAIN,
  PARK,
  PARK_GATE,
  PARK_TREES,
  POND,
  POST_OFFICE,
  SHOP_DEPTH,
  SHOP_INTERIORS,
  STOREFRONTS,
  STOREFRONT_WIDTH,
  STOREFRONT_Z,
  storefrontAt,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Kit, plainStuffs, seeded, type Stuff } from '../style/kit';
import { plain, surface } from '../style/realMaterials';
import { buildPanes, type Pane } from '../style/rooms';
import { FONT, canvasTexture } from '../style/toon';
import { PARK_SIGN_Y } from './town';

type Materials = Record<Stuff, THREE.Material>;

const STONE = '#c9c0b0';
const IRON = '#1d1f22';
const STEEL = '#8d9298';

/** Seconds, for what moves by itself. Whatever's being drawn keeps it going. */
const clock = { value: 0 };
const ticking = <T extends THREE.Mesh>(mesh: T): T => {
  mesh.onBeforeRender = () => {
    clock.value = performance.now() / 1000;
  };
  return mesh;
};

/** A wall's own directions: x along it, y up, z out of it. */
const wall = (x: number, z: number, turn: number, y = 0) =>
  new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z);

const onWall = (at: THREE.Matrix4, x: number, y: number, z = 0) =>
  at.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z));

interface WindowStyle {
  frame: string;
  trim: string;
  across: number;
  up: number;
  bars?: boolean;
  kind?: Pane['kind'];
}

/** A window in a wall: a room behind the glass, its frame, a sill and a lintel. */
function addWindow(
  k: Kit,
  panes: Pane[],
  at: THREE.Matrix4,
  [x, y, w, h]: [number, number, number, number],
  { frame, trim, across, up, bars, kind = 'home' }: WindowStyle,
): void {
  const middle = onWall(at, x, y, 0.035);
  panes.push({ matrix: middle, width: w, height: h, kind });
  k.at = middle;
  const t = 0.1;
  for (const s of [-1, 1]) {
    k.box('gloss', frame, [t, h + t * 2, 0.1], [s * (w / 2 + t / 2), 0, 0.03]);
    k.box('gloss', frame, [w, t, 0.1], [0, s * (h / 2 + t / 2), 0.03]);
  }
  for (let i = 1; i < across; i++)
    k.box('gloss', frame, [0.045, h, 0.05], [(i / across - 0.5) * w, 0, 0.02]);
  for (let i = 1; i < up; i++)
    k.box('gloss', frame, [w, 0.045, 0.05], [0, (i / up - 0.5) * h, 0.02]);
  k.box('matte', trim, [w + 0.5, 0.13, 0.26], [0, -h / 2 - 0.16, 0.08], 0.02);
  k.box('matte', trim, [w + 0.5, 0.26, 0.12], [0, h / 2 + 0.22, 0.02], 0.02);
  if (bars) {
    for (let i = 0; i <= 6; i++)
      k.bar(
        'metal',
        IRON,
        0.014,
        [(i / 6 - 0.5) * w, -h / 2, 0.14],
        [(i / 6 - 0.5) * w, h / 2, 0.14],
      );
    for (const s of [-1, 1])
      k.box('metal', IRON, [w + 0.1, 0.04, 0.03], [0, s * (h / 2 - 0.12), 0.14]);
  }
  k.at = null;
}

/** A drainpipe down a wall, with its brackets. */
function drainpipe(k: Kit, at: THREE.Matrix4, x: number, top: number, color: string): void {
  k.at = at;
  k.bar('gloss', color, 0.055, [x, 0.25, 0.1], [x, top, 0.1]);
  k.bar('gloss', color, 0.055, [x, 0.27, 0.1], [x, 0.12, 0.28]);
  k.box('gloss', color, [0.26, 0.26, 0.2], [x, top, 0.11], 0.03);
  for (let y = 1.2; y < top - 0.4; y += 1.8)
    k.box('metal', STEEL, [0.17, 0.05, 0.16], [x, y, 0.07]);
  k.at = null;
}

/** A lamp on a wall, under a little hood. */
function wallLamp(k: Kit, at: THREE.Matrix4, x: number, y: number): void {
  k.at = at;
  k.box('metal', IRON, [0.14, 0.22, 0.05], [x, y, 0.03], 0.015);
  k.bar('metal', IRON, 0.018, [x, y + 0.06, 0.04], [x, y + 0.06, 0.24]);
  k.post('metal', IRON, [0.05, 0.16, 0.12], [x, y + 0.04, 0.24], 16);
  k.add('glow', new THREE.SphereGeometry(0.075, 12, 8).translate(x, y - 0.03, 0.24), '#ffcf8a');
  k.at = null;
}

// ------------------------------------------------------------------ the post office

/** As town.ts builds it. */
const POST_HEIGHT = 6;

function flagTexture(): THREE.Texture {
  return canvasTexture(320, 200, (c, w, h) => {
    c.fillStyle = '#24458f';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#b8323c';
    c.fillRect(0, h * 0.62, w, h * 0.38);
    c.fillStyle = '#f1ead8';
    c.fillRect(0, h * 0.58, w, h * 0.06);
    // An envelope.
    c.fillRect(w * 0.3, h * 0.2, w * 0.4, h * 0.44);
    c.strokeStyle = '#24458f';
    c.lineWidth = 6;
    c.beginPath();
    c.moveTo(w * 0.3, h * 0.2);
    c.lineTo(w * 0.5, h * 0.46);
    c.lineTo(w * 0.7, h * 0.2);
    c.stroke();
  });
}

/** Cloth on a pole, rippling: its edge at x = 0 stays put. */
function flag(width: number, height: number): THREE.Mesh {
  const cloth = plain('#ffffff', 0.9, 0, { map: flagTexture(), side: THREE.DoubleSide });
  cloth.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = clock;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        float ripple = position.x * 4.2 - uTime * 4.5 + position.y * 0.8;
        float loose = position.x / ${width.toFixed(2)};
        objectNormal = normalize(vec3(-cos(ripple) * 0.75 * loose, 0.0, 1.0));`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        transformed.z += sin(ripple) * 0.17 * loose;
        transformed.y -= 0.16 * loose * loose;`,
      );
  };
  cloth.customProgramCacheKey = () => 'flag';
  return ticking(
    new THREE.Mesh(new THREE.PlaneGeometry(width, height, 20, 4).translate(width / 2, 0, 0), cloth),
  );
}

function addPostOffice(root: THREE.Group, panes: Pane[], materials: Materials): void {
  const g = new THREE.Group();
  g.name = 'post-office';
  const k = new Kit();
  const { minX, maxX, minZ, maxZ } = POST_OFFICE;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  const H = POST_HEIGHT;
  const sides = [
    { at: wall(cx, maxZ, 0), w: maxX - minX },
    { at: wall(cx, minZ, Math.PI), w: maxX - minX },
    { at: wall(maxX, cz, Math.PI / 2), w: maxZ - minZ },
    { at: wall(minX, cz, -Math.PI / 2), w: maxZ - minZ },
  ] as const;
  const [front, back, east, west] = sides;
  // All round: a stone foot, a band under the cornice with its row of teeth, and stone corners.
  for (const { at, w } of sides) {
    k.at = at;
    k.box('matte', '#8f877a', [w + 0.2, 0.55, 0.1], [0, 0.275, 0.05]);
    k.box('matte', STONE, [w + 0.24, 0.09, 0.16], [0, 0.58, 0.05], 0.02);
    k.box('matte', STONE, [w + 0.12, 0.3, 0.1], [0, H - 0.55, 0.03]);
    for (let x = -w / 2 + 0.2; x < w / 2; x += 0.42)
      k.box('matte', STONE, [0.2, 0.2, 0.22], [x, H - 0.13, 0.1]);
    for (let i = 0; i < 9; i++)
      for (const s of [-1, 1]) {
        const long = i % 2 ? 0.62 : 0.4;
        k.box(
          'matte',
          STONE,
          [long, 0.5, 0.07],
          [s * (w / 2 - long / 2 + 0.03), 0.9 + i * 0.53, 0.02],
          0.02,
        );
      }
  }
  k.at = null;
  const sash: WindowStyle = { frame: '#ece6d8', trim: STONE, across: 3, up: 2, kind: 'shop' };
  for (const x of [-4.5, 4.5]) {
    addWindow(k, panes, front.at, [x, 2.2, 2.6, 2], sash);
    // A keystone over each.
    k.at = front.at;
    k.box('matte', STONE, [0.3, 0.4, 0.2], [x, 3.45, 0.06], 0.02);
  }
  const small: WindowStyle = { ...sash, across: 2, kind: 'home' };
  for (const x of [-3.6, 0, 3.6]) addWindow(k, panes, west.at, [x, 2.4, 1.3, 1.9], small);
  for (const x of [-4.6, -1.6, 4.6]) addWindow(k, panes, back.at, [x, 2.4, 1.3, 1.9], small);
  addWindow(k, panes, east.at, [3.9, 2.4, 1.3, 1.9], small);

  // The front door: a stone surround, two glazed leaves in navy, a window over them.
  k.at = front.at;
  k.box('matte', STONE, [3.4, 0.12, 1.5], [0, 0.06, 0.72], 0.02);
  k.box('matte', STONE, [2.9, 0.12, 1.1], [0, 0.17, 0.52], 0.02);
  for (const s of [-1, 1]) {
    k.box('matte', STONE, [0.34, 3, 0.2], [s * 1.38, 1.6, 0.08], 0.02);
    k.box('matte', STONE, [0.44, 0.16, 0.28], [s * 1.38, 3.02, 0.1], 0.02);
    k.box('matte', STONE, [0.44, 0.24, 0.28], [s * 1.38, 0.33, 0.1], 0.02);
  }
  k.box('matte', STONE, [3.3, 0.3, 0.3], [0, 3.24, 0.12], 0.02);
  k.box('matte', STONE, [3.6, 0.1, 0.42], [0, 3.43, 0.16], 0.02);
  const navy = '#1c3566';
  for (const s of [-1, 1]) {
    const x = s * 0.6;
    for (const e of [-1, 1]) k.box('gloss', navy, [0.15, 2.3, 0.08], [x + e * 0.52, 1.38, 0.08]);
    k.box('gloss', navy, [1.19, 0.6, 0.08], [x, 0.53, 0.08]);
    k.box('gloss', navy, [0.8, 0.36, 0.04], [x, 0.53, 0.125], 0.015);
    k.box('gloss', navy, [1.19, 0.16, 0.08], [x, 2.47, 0.08]);
    k.box('metal', '#c79a4a', [0.8, 0.1, 0.02], [x, 0.3, 0.13]);
    k.bar('metal', '#c79a4a', 0.022, [s * 0.14, 1.1, 0.19], [s * 0.14, 1.75, 0.19]);
  }
  k.box('gloss', navy, [2.4, 0.1, 0.1], [0, 3.05, 0.08]);
  panes.push({ matrix: onWall(front.at, 0, 1.66, 0.045), width: 2.3, height: 2.7, kind: 'shop' });
  for (const s of [-1, 1]) wallLamp(k, front.at, s * 1.95, 2.75);
  // Brass round the sign.
  k.at = front.at;
  for (const s of [-1, 1]) {
    k.box('metal', '#b8893f', [9.2, 0.1, 0.12], [0, 4.4 + s * 0.78, 0.06], 0.02);
    k.box('metal', '#b8893f', [0.1, 1.66, 0.12], [s * 4.55, 4.4, 0.06], 0.02);
  }
  // Slots for letters by the door, each with its plate.
  for (const [i, y] of [1.35, 1.75].entries()) {
    k.box('metal', '#c79a4a', [0.5, 0.2, 0.03], [2.05, y, 0.02], 0.01);
    k.box('matte', '#15130f', [0.38, 0.05, 0.02], [2.05, y + 0.02 * i, 0.032]);
  }

  // The bay's side: a roll-up door with rubber buffers, a lamp, and stripes on the posts.
  k.at = east.at;
  k.box('metal', STEEL, [3.7, 0.2, 0.3], [-1, 3.45, 0.12], 0.03);
  for (let y = 0.25; y < 3.35; y += 0.24)
    k.box('gloss', '#b9b6ae', [3.3, 0.225, 0.06], [-1, y, 0.03], 0.02);
  for (const s of [-1, 1]) {
    k.box('metal', STEEL, [0.16, 3.4, 0.14], [-1 + s * 1.72, 1.7, 0.06]);
    k.box('matte', '#17171a', [0.3, 0.55, 0.2], [-1 + s * 1.2, 0.6, 0.14], 0.05);
    for (let i = 0; i < 5; i++)
      k.box(
        'matte',
        i % 2 ? '#1d1d20' : '#d9a21f',
        [0.17, 0.2, 0.15],
        [-1 + s * 1.72, 0.2 + i * 0.2, 0.065],
      );
  }
  k.box('metal', '#5f646a', [0.6, 0.08, 0.05], [-1, 0.55, 0.08], 0.015);
  wallLamp(k, east.at, -1, 4);
  // The back door.
  k.at = back.at;
  k.box('matte', STONE, [1.7, 0.16, 0.8], [1.5, 0.08, 0.4]);
  k.box('gloss', '#ece6d8', [1.36, 2.4, 0.08], [1.5, 1.3, 0.03]);
  k.box('gloss', navy, [1.12, 2.2, 0.08], [1.5, 1.26, 0.06], 0.015);
  k.box('metal', '#c79a4a', [0.05, 0.16, 0.06], [1.08, 1.25, 0.12]);
  wallLamp(k, back.at, 1.5, 2.9);
  drainpipe(k, back.at, 6.4, H - 0.45, '#d8d2c4');
  drainpipe(k, back.at, -6.4, H - 0.45, '#d8d2c4');
  drainpipe(k, west.at, 5, H - 0.45, '#d8d2c4');

  // The drop box: a rounded top, a flap to pull, short legs.
  k.at = wall(cx + 2.6, maxZ + 1.4, 0);
  const side = new THREE.Shape();
  side.moveTo(-0.4, 0);
  side.lineTo(0.4, 0);
  side.lineTo(0.4, 0.95);
  side.absarc(0, 0.95, 0.4, 0, Math.PI, false);
  side.closePath();
  const body = new THREE.ExtrudeGeometry(side, {
    depth: 0.6,
    bevelSize: 0.025,
    bevelThickness: 0.025,
    bevelSegments: 2,
    curveSegments: 14,
  }).translate(0, 0.16, -0.3);
  const post = '#1f4a9c';
  k.add('gloss', body, post);
  for (const x of [-0.32, 0.32])
    for (const z of [-0.24, 0.24]) k.box('metal', IRON, [0.08, 0.18, 0.08], [x, 0.09, z]);
  k.box('gloss', '#17397c', [0.6, 0.26, 0.05], [0, 1.18, 0.33], 0.02);
  k.bar('metal', '#c9ccd2', 0.014, [-0.2, 1.1, 0.39], [0.2, 1.1, 0.39]);
  k.box('gloss', '#ece6d8', [0.4, 0.26, 0.01], [0, 0.72, 0.33]);
  k.box('gloss', '#b8323c', [0.4, 0.05, 0.012], [0, 0.63, 0.331]);
  // On the pole: a gilt ball and the flag.
  k.at = null;
  const pole = { x: maxX - 0.8, z: maxZ + 1.4 };
  k.add('metal', new THREE.SphereGeometry(0.14, 16, 12).translate(pole.x, 9.08, pole.z), '#d9a84a');
  k.post('matte', STONE, [0.3, 0.36, 0.22], [pole.x, 0.11, pole.z], 20);
  const colors = flag(1.9, 1.2);
  colors.position.set(pole.x, 8.25, pole.z + 0.07);
  colors.rotation.y = -Math.PI / 2;
  colors.castShadow = true;
  g.add(colors);
  roofThings(k, cx, H + 0.6, cz, 2);
  k.build(g, materials, true);
  root.add(g);
}

/** Air conditioners and vents, on a flat roof. */
function roofThings(k: Kit, x: number, y: number, z: number, many: number): void {
  for (let i = 0; i < many; i++) {
    const at = x + (i - (many - 1) / 2) * 3.4;
    k.box('gloss', '#a9a9a6', [1.7, 1, 1.3], [at, y + 0.6, z], 0.04);
    for (const s of [-1, 1]) k.box('metal', STEEL, [0.1, 0.14, 1.3], [at + s * 0.7, y + 0.07, z]);
    for (let n = 0; n < 6; n++)
      k.box('matte', '#4d4f52', [1.4, 0.05, 0.03], [at, y + 0.32 + n * 0.1, z + 0.66]);
    k.post('matte', '#2c2d30', [0.48, 0.48, 0.05], [at, y + 1.12, z], 24);
    k.box('metal', STEEL, [0.95, 0.02, 0.05], [at, y + 1.15, z]);
    k.box('metal', STEEL, [0.05, 0.02, 0.95], [at, y + 1.15, z]);
  }
  k.post('metal', STEEL, [0.12, 0.12, 0.8], [x + 1.2, y + 0.4, z - 2.4]);
  k.post('metal', STEEL, [0.06, 0.22, 0.14], [x + 1.2, y + 0.85, z - 2.4]);
}

// ------------------------------------------------------------------ Chip Park

/** Water: the sky in it, broken up by small waves. */
function water(color: string, chop: number): THREE.MeshStandardMaterial {
  const m = plain(color, 0.26, 0.1);
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = clock;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWater;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvWater = (modelMatrix * vec4(position, 1.0)).xz;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWater; uniform float uTime;')
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        vec2 slope = vec2(0.0);
        for (int i = 0; i < 5; i++) {
          float n = float(i);
          float a = n * 2.4 + 0.6;
          vec2 way = vec2(cos(a), sin(a));
          float tight = 2.2 + n * 1.9;
          slope += way * cos(dot(vWater, way) * tight + uTime * (0.9 + n * 0.45)
            + sin(dot(vWater, way.yx) * 1.3 + n)) * (0.4 + 0.1 * n);
        }
        slope *= ${chop.toFixed(3)};
        normal = normalize((viewMatrix * vec4(-slope.x, 1.0, -slope.y, 0.0)).xyz);`,
      );
  };
  m.customProgramCacheKey = () => `water|${chop}`;
  return m;
}

function disc(radius: number, material: THREE.Material, x: number, y: number, z: number) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(radius, 48).rotateX(-Math.PI / 2), material);
  m.position.set(x, y, z);
  m.receiveShadow = true;
  return m;
}

const turned = (points: Array<[r: number, y: number]>, sides = 48) =>
  new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(r, y)),
    sides,
  );

/** Falling water: streaks running down it. */
function falling(): THREE.MeshStandardMaterial {
  const streaks = canvasTexture(
    64,
    128,
    (c, w, h) => {
      const random = seeded(12);
      c.fillStyle = '#3a3a3a';
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 60; i++) {
        const v = 90 + Math.floor(random() * 165);
        c.fillStyle = `rgb(${v},${v},${v})`;
        c.fillRect(random() * w, random() * h, 2 + random() * 5, 8 + random() * 30);
      }
    },
    [2, 1],
  );
  return plain('#e8f3f6', 0.15, 0, {
    alphaMap: streaks,
    transparent: true,
    opacity: 0.75,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

function addFountain(g: THREE.Group, k: Kit): void {
  const { x, z, r } = FOUNTAIN;
  k.at = wall(x, z, 0);
  // The basin's wall, with a rolled lip; the foot; the pillar; two bowls.
  k.add(
    'matte',
    turned([
      [r + 0.22, 0],
      [r + 0.22, 0.14],
      [r + 0.06, 0.2],
      [r + 0.02, 0.6],
      [r + 0.18, 0.7],
      [r + 0.2, 0.8],
      [r + 0.12, 0.88],
      [r - 0.24, 0.88],
      [r - 0.3, 0.8],
      [r - 0.3, 0.3],
    ]),
    STONE,
  );
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const panel = new THREE.BoxGeometry(0.16, 0.44, 0.1).translate(0, 0.42, r + 0.06).rotateY(a);
    k.add('matte', panel, '#b8ae9c');
  }
  k.add(
    'matte',
    turned(
      [
        [0.75, 0.5],
        [0.75, 0.78],
        [0.5, 0.86],
        [0.34, 1.05],
        [0.28, 1.3],
        [0.42, 1.5],
        [0.3, 1.68],
        [0.5, 1.8],
        [1.25, 2.02],
        [1.42, 2.18],
        [1.36, 2.24],
        [1.1, 2.12],
        [0.2, 2.06],
        [0.17, 2.4],
        [0.24, 2.62],
        [0.17, 2.78],
        [0.5, 2.92],
        [0.66, 3.04],
        [0.6, 3.08],
        [0.12, 3],
        [0.1, 3.2],
        [0.001, 3.26],
      ],
      40,
    ),
    '#d2c9b9',
  );
  k.at = null;
  const ripples = water('#31606a', 0.16);
  g.add(ticking(disc(r - 0.28, ripples, x, 0.72, z)));
  g.add(disc(1.32, ripples, x, 2.16, z), disc(0.58, ripples, x, 3.05, z));
  // Water arcing out of the top, over the big bowl's edge, and into the basin.
  const wet = falling();
  const stream = (
    n: number,
    turn: number,
    r0: number,
    y0: number,
    r1: number,
    y1: number,
    up: number,
    thick: number,
  ) => {
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * Math.PI * 2;
      const points = Array.from({ length: 9 }, (_, j) => {
        const t = j / 8;
        const out = r0 + (r1 - r0) * t;
        return new THREE.Vector3(
          x + Math.sin(a) * out,
          y0 + (y1 - y0) * t * t + up * 4 * t * (1 - t),
          z + Math.cos(a) * out,
        );
      });
      const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 12, thick, 6);
      // Streaks run along it.
      const uv = tube.getAttribute('uv');
      for (let j = 0; j < uv.count; j++) uv.setXY(j, uv.getY(j) * 0.5, -uv.getX(j));
      streams.push(tube);
    }
  };
  const streams: THREE.BufferGeometry[] = [];
  stream(8, 0.2, 0.05, 3.2, 0.95, 2.18, 0.42, 0.022);
  stream(14, 0, 1.4, 2.22, 1.95, 0.72, 0.06, 0.035);
  const falls = new THREE.Mesh(mergeGeometries(streams)!, wet);
  falls.onBeforeRender = () => {
    wet.alphaMap!.offset.y = (performance.now() / 700) % 1;
  };
  g.add(falls);
  // Foam where it lands.
  const foam = plain('#eaf4f6', 0.6, 0, { transparent: true, opacity: 0.4, depthWrite: false });
  const splashes = Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * Math.PI * 2;
    return new THREE.CircleGeometry(0.14, 16)
      .rotateX(-Math.PI / 2)
      .translate(x + Math.sin(a) * 1.95, 0.728, z + Math.cos(a) * 1.95);
  });
  g.add(new THREE.Mesh(mergeGeometries(splashes)!, foam));

  // A flower bed round it, with a kerb.
  const soil = new THREE.Mesh(
    new THREE.RingGeometry(r + 0.1, r + 1.15, 64).rotateX(-Math.PI / 2),
    surface('dirt', { tile: 1.4, tint: new THREE.Color('#5a4030').multiplyScalar(2) }),
  );
  soil.position.set(x, 0.03, z);
  soil.receiveShadow = true;
  g.add(soil);
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * Math.PI * 2;
    k.at = wall(x + Math.sin(a) * (r + 1.2), z + Math.cos(a) * (r + 1.2), a);
    k.box('matte', i % 3 ? '#aaa193' : '#9a9184', [0.54, 0.16, 0.16], [0, 0.06, 0], 0.035);
  }
  k.at = null;
  const random = seeded(77);
  const petals = ['#c8374a', '#e0a92e', '#e9e2ea', '#8a4fae', '#d9668a'];
  for (let i = 0; i < 230; i++) {
    const a = random() * Math.PI * 2;
    const out = r + 0.32 + random() * 0.72;
    const tall = 0.13 + random() * 0.16;
    const [fx, fz] = [x + Math.sin(a) * out, z + Math.cos(a) * out];
    k.add(
      'cloth',
      new THREE.ConeGeometry(0.1, tall, 5).translate(fx, 0.03 + tall / 2, fz),
      i % 2 ? '#3f6b34' : '#54803c',
    );
    // In swathes of a color.
    const color = petals[Math.floor((a / (Math.PI * 2)) * 10) % petals.length]!;
    k.add(
      'cloth',
      new THREE.IcosahedronGeometry(0.05 + random() * 0.03, 0)
        .scale(1, 0.6, 1)
        .translate(fx, 0.05 + tall, fz),
      color,
    );
  }
}

function addPond(g: THREE.Group, k: Kit): void {
  const { x, z, r } = POND;
  const random = seeded(41);
  const bank = new THREE.Mesh(
    new THREE.RingGeometry(r - 0.6, r + 0.65, 64).rotateX(-Math.PI / 2),
    surface('dirt', { tile: 1.8, wet: 0.6, tint: new THREE.Color('#6b5a44').multiplyScalar(1.7) }),
  );
  bank.position.set(x, 0.011, z);
  bank.receiveShadow = true;
  g.add(bank, ticking(disc(r - 0.05, water('#1d4038', 0.07), x, 0.03, z)));
  const greys = ['#8a867e', '#746f68', '#9b958a', '#67645f'];
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * Math.PI * 2 + random() * 0.08;
    const size = 0.2 + random() * 0.24;
    const stone = new THREE.DodecahedronGeometry(size, 1)
      .scale(1.25, 0.6 + random() * 0.2, 1)
      .rotateY(random() * 6)
      .translate(
        x + Math.sin(a) * (r + 0.08 + random() * 0.18),
        0.06,
        z + Math.cos(a) * (r + 0.08 + random() * 0.18),
      );
    k.add('matte', stone, greys[Math.floor(random() * greys.length)]!);
  }
  // Reeds and bulrushes in three clumps, on the far side from the path.
  for (const [around, many] of [
    [3.5, 34],
    [4.5, 26],
    [5.6, 22],
  ] as const)
    for (let i = 0; i < many; i++) {
      const a = around + (random() - 0.5) * 0.62;
      const out = r - 0.15 - random() * 0.7;
      const [px, pz] = [x + Math.sin(a) * out, z + Math.cos(a) * out];
      const tall = 0.7 + random() * 0.9;
      const lean = (random() - 0.5) * 0.35;
      const blade = new THREE.ConeGeometry(0.028, tall, 4)
        .translate(0, tall / 2, 0)
        .rotateZ(lean)
        .rotateY(random() * 6)
        .translate(px, 0.02, pz);
      k.add('cloth', blade, ['#5d7a35', '#748c40', '#4a6a30'][i % 3]!);
      if (i % 6 === 0) {
        k.bar('cloth', '#6d8440', 0.012, [px, 0, pz], [px, tall + 0.25, pz]);
        k.add(
          'cloth',
          new THREE.CapsuleGeometry(0.04, 0.2, 3, 8).translate(px, tall + 0.2, pz),
          '#5a3820',
        );
      }
    }
  // Lily pads, a few in flower.
  for (let i = 0; i < 15; i++) {
    const a = 0.6 + random() * 5.4;
    const out = 1 + random() * (r - 2);
    const [px, pz] = [x + Math.sin(a) * out, z + Math.cos(a) * out];
    const size = 0.2 + random() * 0.24;
    k.add(
      'gloss',
      new THREE.CylinderGeometry(
        size,
        size * 0.95,
        0.02,
        18,
        1,
        false,
        random() * 6,
        Math.PI * 1.86,
      ).translate(px, 0.045, pz),
      i % 2 ? '#3f6e36' : '#547f3c',
    );
    if (i % 4 === 0)
      for (let p = 0; p < 9; p++) {
        const petal = new THREE.SphereGeometry(0.05, 6, 5)
          .scale(0.6, 0.35, 1.7)
          .rotateX(p % 2 ? -0.9 : -0.35)
          .translate(0, 0.05, p % 2 ? 0.035 : 0.075)
          .rotateY((p / 9) * Math.PI * 2)
          .translate(px, 0.06, pz);
        k.add('cloth', petal, p % 2 ? '#f4dbe4' : '#e8a9c0');
      }
  }
}

/** Slats on cast-iron ends: one seat of a bench (two side by side make one). */
function benchSeat(k: Kit, seat: { x: number; z: number; rotY: number }): void {
  k.at = wall(seat.x, seat.z, seat.rotY);
  const wood = ['#8a5a34', '#7d5130', '#935f38'];
  for (let i = 0; i < 5; i++)
    k.box(
      'wood',
      wood[i % 3]!,
      [1.23, 0.045, 0.095],
      [0, 0.53 - Math.abs(i - 2) * 0.006, -0.22 + i * 0.12],
      0.012,
    );
  for (let i = 0; i < 4; i++) {
    const slat = new THREE.BoxGeometry(1.23, 0.1, 0.035)
      .rotateX(-0.16)
      .translate(0, 0.68 + i * 0.135, -0.31 - i * 0.022);
    k.add('wood', slat, wood[(i + 1) % 3]!);
  }
  for (const x of [-0.56, 0.56]) {
    k.bar('metal', IRON, 0.026, [x, 0, 0.27], [x, 0.5, 0.22]);
    k.bar('metal', IRON, 0.026, [x, 0, -0.36], [x, 0.5, -0.26]);
    k.bar('metal', IRON, 0.026, [x, 0.5, -0.28], [x, 1.14, -0.4]);
    k.bar('metal', IRON, 0.022, [x, 0.49, -0.28], [x, 0.49, 0.26]);
    k.bar('metal', IRON, 0.022, [x, 0.5, 0.24], [x, 0.74, 0.22]);
    k.bar('metal', IRON, 0.026, [x, 0.75, 0.26], [x, 0.78, -0.34]);
    k.bar('metal', IRON, 0.018, [x, 0.2, 0.26], [x, 0.2, -0.33]);
  }
  k.at = null;
}

/** An old-fashioned lamp: a fluted post with a glowing globe. */
function parkLamp(k: Kit, x: number, z: number): void {
  k.at = wall(x, z, 0);
  k.add(
    'gloss',
    turned(
      [
        [0.19, 0],
        [0.19, 0.12],
        [0.12, 0.2],
        [0.12, 0.6],
        [0.07, 0.72],
        [0.05, 2.7],
        [0.09, 2.78],
        [0.05, 2.86],
        [0.15, 2.98],
        [0.001, 3],
      ],
      12,
    ),
    '#1f2a26',
  );
  k.add('glow', new THREE.SphereGeometry(0.2, 18, 14).translate(0, 3.16, 0), '#ffd9a0');
  k.post('gloss', '#1f2a26', [0.02, 0.13, 0.1], [0, 3.38, 0], 12);
  k.at = null;
}

/** Longer grass here and there, off the paths. */
function tufts(): THREE.InstancedMesh {
  const blades: number[] = [];
  const up: number[] = [];
  const random = seeded(5);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + random();
    const [dx, dz] = [Math.sin(a), Math.cos(a)];
    const tall = 0.13 + random() * 0.13;
    const lean = 0.05 + random() * 0.08;
    const [a0, a1] = [
      [dz * 0.011, 0, -dx * 0.011],
      [-dz * 0.011, 0, dx * 0.011],
    ] as const;
    const tip = [dx * lean, tall, dz * lean] as const;
    // Both sides, lit from above like the lawn.
    blades.push(...a0, ...a1, ...tip, ...a1, ...a0, ...tip);
    for (let n = 0; n < 6; n++) up.push(0, 1, 0);
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(blades, 3));
  shape.setAttribute('normal', new THREE.Float32BufferAttribute(up, 3));
  const gateX = (PARK_GATE.minX + PARK_GATE.maxX) / 2;
  const pondWay = new THREE.Vector2(POND.x - FOUNTAIN.x, POND.z - FOUNTAIN.z).normalize();
  const clear = (x: number, z: number) => {
    const away = new THREE.Vector2(x - FOUNTAIN.x, z - FOUNTAIN.z);
    const alongPond = away.dot(pondWay);
    return (
      away.length() > FOUNTAIN.r + 4.4 &&
      Math.hypot(x - POND.x, z - POND.z) > POND.r + 0.7 &&
      !(Math.abs(x - gateX) < 1.8 && z < FOUNTAIN.z) &&
      !(alongPond > 0 && alongPond < 21 && Math.abs(away.cross(pondWay)) < 1.5)
    );
  };
  const spots: THREE.Matrix4[] = [];
  for (let i = 0; i < 2600; i++) {
    // Thicker round the trees and the pond.
    const near = i % 3 === 0 ? PARK_TREES[i % PARK_TREES.length]! : i % 7 === 0 ? POND : null;
    const a = random() * Math.PI * 2;
    const out = near ? near.r + 0.2 + random() ** 2 * 2.2 : 0;
    const x = near ? near.x + Math.sin(a) * out : PARK.minX + random() * (PARK.maxX - PARK.minX);
    const z = near ? near.z + Math.cos(a) * out : PARK.minZ + random() * (PARK.maxZ - PARK.minZ);
    if (!clear(x, z)) continue;
    const s = 0.7 + random() * 0.8;
    spots.push(
      new THREE.Matrix4()
        .makeRotationY(a)
        .scale(new THREE.Vector3(s, s, s))
        .setPosition(x, 0, z),
    );
  }
  const mesh = new THREE.InstancedMesh(shape, plain('#ffffff', 0.9), spots.length);
  const color = new THREE.Color();
  spots.forEach((m, i) => {
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, color.setHSL(0.2 + random() * 0.06, 0.45, 0.2 + random() * 0.1));
  });
  mesh.receiveShadow = true;
  return mesh;
}

function addPark(root: THREE.Group, materials: Materials): void {
  const g = new THREE.Group();
  g.name = 'park';
  const k = new Kit();
  addFountain(g, k);
  addPond(g, k);
  const seats = CASINO_FLOOR.seats.filter((s) => s.kind === 'bench');
  for (const seat of seats) benchSeat(k, seat);
  // A lamp behind each of the park's benches.
  for (let i = 0; i + 1 < seats.length; i += 2) {
    const [a, b] = [seats[i]!, seats[i + 1]!];
    if (a.x < PARK.minX || a.z > PARK.maxZ || a.z < PARK.minZ) continue;
    const back = 0.62;
    parkLamp(
      k,
      (a.x + b.x) / 2 - Math.sin(a.rotY) * back,
      (a.z + b.z) / 2 - Math.cos(a.rotY) * back,
    );
  }
  // Stone piers round the feet of the gate's posts.
  const half = (PARK_GATE.maxX - PARK_GATE.minX) / 2 + 0.3;
  for (const s of [-1, 1]) {
    k.at = wall((PARK_GATE.minX + PARK_GATE.maxX) / 2 + s * half, PARK.minZ - 0.9, 0);
    for (let i = 0; i < 4; i++)
      k.box(
        'matte',
        i % 2 ? '#a39a8b' : '#b3aa9a',
        [0.78, 0.36, 0.78],
        [0, 0.18 + i * 0.37, 0],
        0.03,
      );
    k.box('matte', STONE, [0.96, 0.14, 0.96], [0, 1.54, 0], 0.04);
    k.box('metal', IRON, [0.36, 0.12, 0.36], [0, PARK_SIGN_Y + 0.42, 0], 0.03);
  }
  k.at = null;
  k.build(g, materials, true);
  g.add(tufts());
  root.add(g);
}

// ------------------------------------------------------------------ behind the shops

/** An advertisement painted on a wall long ago. */
function paintedAd(lines: [string, string], back: string, ink: string): THREE.Material {
  const map = canvasTexture(640, 400, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.fillStyle = back;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = ink;
    c.lineWidth = 10;
    c.strokeRect(22, 22, w - 44, h - 44);
    c.fillStyle = ink;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `900 108px ${FONT}`;
    c.fillText(lines[0], w / 2, h * 0.4, w - 110);
    c.font = `700 50px ${FONT}`;
    c.fillText(lines[1], w / 2, h * 0.7, w - 110);
    // Flaked off here and there, along the courses of brick.
    const random = seeded(lines[0].length * 97 + 3);
    c.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 900; i++) {
      c.globalAlpha = 0.25 + random() * 0.6;
      c.fillRect(random() * w, Math.floor(random() * 50) * 8, 6 + random() * 26, 3 + random() * 5);
    }
  });
  return plain('#ffffff', 0.95, 0, { map, transparent: true, opacity: 0.85, depthWrite: false });
}

function dumpster(k: Kit, x: number, z: number, color: string): void {
  const body = new THREE.Shape();
  body.moveTo(-0.5, 0.18);
  body.lineTo(0.42, 0.18);
  body.lineTo(0.56, 0.75);
  body.lineTo(0.56, 1.1);
  body.lineTo(-0.5, 1.35);
  body.closePath();
  const box = new THREE.ExtrudeGeometry(body, { depth: 2, bevelEnabled: false })
    .translate(0, 0, -1)
    .rotateY(-Math.PI / 2)
    .translate(x, 0, z);
  k.add('gloss', box, color);
  for (const s of [-1, 1]) {
    const lid = new THREE.BoxGeometry(0.98, 0.05, 1.16)
      .rotateX(0.23)
      .translate(x + s * 0.5, 1.27, z + 0.03);
    k.add('matte', lid, '#25282a');
    k.box('metal', '#4d5256', [0.1, 0.16, 0.6], [x + s * 1.03, 0.8, z]);
    for (const dz of [-0.35, 0.3])
      k.post('matte', '#17181a', [0.09, 0.09, 0.18], [x + s * 0.8, 0.09, z + dz], 10);
  }
  for (const dx of [-0.6, 0, 0.6]) k.box('gloss', color, [0.08, 0.5, 0.05], [x + dx, 0.5, z + 0.5]);
}

function addShopBacks(root: THREE.Group, panes: Pane[], materials: Materials): void {
  const g = new THREE.Group();
  g.name = 'shop-backs';
  const k = new Kit();
  const half = (STOREFRONT_WIDTH - 0.3) / 2;
  const back = STOREFRONT_Z + SHOP_DEPTH;
  const random = seeded(19);
  const hungry = /DEN|DINER|HUT/;
  const doors = ['#4a5a52', '#5a4a44', '#3f4c5e', '#6a4038'];
  STOREFRONTS.forEach((shop, i) => {
    const { x } = storefrontAt(i);
    const height = 7 + ((i * 37) % 5); // as outside.ts builds it
    const at = wall(x, back, 0);
    if (SHOP_INTERIORS.some((s) => 'station' in shop && s.kind === shop.station)) {
      // Its walls are the room's color below and the shop's above; make them one.
      const brick = new THREE.Mesh(
        new THREE.PlaneGeometry(STOREFRONT_WIDTH, height),
        surface('brick', {
          tile: 2.2,
          blotches: 0.2,
          tint: new THREE.Color(shop.color)
            .lerp(new THREE.Color('#9a7f70'), 0.3)
            .multiplyScalar(2.3),
        }),
      );
      brick.position.set(x, height / 2, back + 0.02);
      brick.receiveShadow = true;
      g.add(brick);
    }
    const s = i % 2 ? 1 : -1;
    k.at = at;
    k.box('matte', '#7d766c', [half * 2, 0.5, 0.1], [0, 0.25, 0.05]);
    k.box('matte', '#a39a8c', [half * 2, 0.16, 0.1], [0, 4.05, 0.05]);
    for (let bx = -half + 0.2; bx < half; bx += 0.44)
      k.box('matte', '#8f7a6c', [0.22, 0.24, 0.12], [bx, height - 0.12, 0.06]);
    // A steel door with a step and a lamp.
    const dx = s * 2.9;
    k.box('matte', '#8b857b', [1.6, 0.18, 0.8], [dx, 0.09, 0.4]);
    k.box('metal', '#5f646a', [1.4, 2.5, 0.08], [dx, 1.4, 0.04]);
    k.box('gloss', doors[i % doors.length]!, [1.16, 2.3, 0.08], [dx, 1.33, 0.08], 0.01);
    k.box('metal', STEEL, [1.02, 0.3, 0.02], [dx, 0.42, 0.125]);
    k.bar('metal', STEEL, 0.02, [dx - 0.42, 1.2, 0.17], [dx - 0.42, 1.5, 0.17]);
    wallLamp(k, at, dx, 3.05);
    // Windows: a barred one below, and flats (or stores) above.
    addWindow(k, panes, at, [-s * 0.6, 2.35, 1.5, 1.1], {
      frame: '#4b4640',
      trim: '#a39a8c',
      across: 2,
      up: 1,
      bars: true,
    });
    for (let y = 5.35; y + 1.1 < height; y += 2.9)
      for (const wx of [-3.1, 0, 3.1])
        addWindow(k, panes, at, [wx, y, 1.15, 1.45], {
          frame: i % 3 ? '#d8d0c0' : '#4d5a52',
          trim: '#a39a8c',
          across: 1,
          up: 2,
        });
    drainpipe(k, at, -half + 0.3, height - 0.35, '#4c4a48');
    // The electricity: a meter, and its pipe up the wall.
    k.at = at;
    const mx = s * 1.55;
    k.box('gloss', '#8f9396', [0.42, 0.6, 0.18], [mx, 1.7, 0.09], 0.03);
    k.add(
      'gloss',
      new THREE.CylinderGeometry(0.13, 0.13, 0.08, 16)
        .rotateX(Math.PI / 2)
        .translate(mx, 1.8, 0.21),
      '#2b2d30',
    );
    k.bar('metal', STEEL, 0.03, [mx, 2, 0.06], [mx, 3.95, 0.06]);
    if (hungry.test(shop.name)) {
      // A kitchen's flue, up past the roof.
      const fx = -s * 4;
      k.box('metal', '#a8abad', [0.6, 0.6, 0.7], [fx, 3.1, 0.35], 0.02);
      k.box(
        'metal',
        '#a8abad',
        [0.5, height - 2.2, 0.45],
        [fx, 3.1 + (height - 2.2) / 2, 0.36],
        0.02,
      );
      for (let y = 4.2; y < height; y += 1.4)
        k.box('metal', '#7d8184', [0.58, 0.06, 0.52], [fx, y, 0.36]);
      k.post('metal', '#7d8184', [0.2, 0.42, 0.22], [fx, height + 1.05, 0.36], 16);
    } else {
      // An air conditioner on brackets.
      const ax = -s * 3.6;
      k.box('gloss', '#c4c2ba', [1, 0.7, 0.42], [ax, 3.2, 0.33], 0.04);
      k.add(
        'matte',
        new THREE.CylinderGeometry(0.27, 0.27, 0.03, 20)
          .rotateX(Math.PI / 2)
          .translate(ax - 0.14, 3.2, 0.545),
        '#2c2d30',
      );
      for (let n = 0; n < 5; n++)
        k.box('metal', STEEL, [0.54, 0.012, 0.02], [ax - 0.14, 3 + n * 0.1, 0.567]);
      for (const b of [-0.35, 0.35])
        k.bar('metal', IRON, 0.02, [ax + b, 2.55, 0.02], [ax + b, 2.85, 0.5]);
    }
    // What's been put out: a dumpster, bags and boxes, or a stack of crates.
    const out = -s * 2.9;
    if (i % 3 === 0) {
      dumpster(k, out, 1.05, i % 2 ? '#2f5a48' : '#345478');
      for (let n = 0; n < 3; n++)
        k.add(
          'gloss',
          new THREE.SphereGeometry(0.3 + random() * 0.1, 10, 8)
            .scale(1, 0.85, 1)
            .translate(out + s * (1.5 + n * 0.42), 0.27, 0.6 + random() * 0.4),
          '#1b1c1f',
        );
    } else if (i % 3 === 1) {
      for (let n = 0; n < 7; n++) {
        const [cx, cy] = [out + (n % 3) * 0.62 - 0.6, 0.24 + Math.floor(n / 3) * 0.42];
        for (const y of [-0.13, 0, 0.13])
          k.box('wood', n % 2 ? '#9a7148' : '#85603c', [0.56, 0.1, 0.46], [cx, cy + y, 0.5], 0.01);
      }
    } else {
      for (const n of [0, 1]) {
        k.post('gloss', '#50565a', [0.32, 0.27, 0.85], [out + n * 0.75, 0.44, 0.6], 18);
        k.post('gloss', '#6a7074', [0.1, 0.35, 0.1], [out + n * 0.75, 0.91, 0.6], 18);
      }
      k.box('cloth', '#a9834f', [0.7, 0.45, 0.5], [out - 0.95, 0.24, 0.5]);
      k.box('cloth', '#b8925c', [0.5, 0.35, 0.42], [out - 0.92, 0.64, 0.5]);
    }
    k.at = null;
    roofThings(k, x, height + 0.5, back - 4.6, 1 + (i % 2));
  });
  // The two ends of the row, seen from Maple Lane and the park.
  const ends = [
    {
      i: 0,
      turn: -Math.PI / 2,
      ad: paintedAd(['DONUT DEN', 'Fresh every morning'], '#7d3b4c', '#f3e2c4'),
    },
    {
      i: STOREFRONTS.length - 1,
      turn: Math.PI / 2,
      ad: paintedAd(['NOODLE HUT', 'Slurp loudly!'], '#24504a', '#f1dfae'),
    },
  ];
  for (const { i, turn, ad } of ends) {
    const { x } = storefrontAt(i);
    const height = 7 + ((i * 37) % 5);
    const at = wall(x + Math.sin(turn) * half, back - SHOP_DEPTH / 2, turn);
    k.at = at;
    k.box('matte', '#7d766c', [SHOP_DEPTH, 0.5, 0.1], [0, 0.25, 0.05]);
    for (let bx = -SHOP_DEPTH / 2 + 0.2; bx < SHOP_DEPTH / 2; bx += 0.44)
      k.box('matte', '#8f7a6c', [0.22, 0.24, 0.12], [bx, height - 0.12, 0.06]);
    k.at = null;
    for (const wx of [-5, 5])
      addWindow(k, panes, at, [wx, 5.3, 1.15, 1.45], {
        frame: '#d8d0c0',
        trim: '#a39a8c',
        across: 1,
        up: 2,
      });
    const mural = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 4), ad);
    mural.applyMatrix4(onWall(at, 0, 3.6, 0.03));
    mural.receiveShadow = true;
    g.add(mural);
  }
  // A lane behind them all for the bins.
  const row = STOREFRONTS.length * STOREFRONT_WIDTH;
  const lane = new THREE.Mesh(
    new THREE.PlaneGeometry(row, 2.3).rotateX(-Math.PI / 2),
    surface('asphalt', { tile: 3.2, wet: 1, blotches: 0.35, tint: new THREE.Color(1.3, 1.3, 1.3) }),
  );
  lane.position.set(storefrontAt((STOREFRONTS.length - 1) / 2).x, 0.012, back + 1.15);
  lane.receiveShadow = true;
  g.add(lane);
  k.build(g, materials);
  root.add(g);
}

export function buildLandmarks(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'landmarks';
  const materials = plainStuffs();
  const panes: Pane[] = [];
  addPostOffice(g, panes, materials);
  addPark(g, materials);
  addShopBacks(g, panes, materials);
  g.add(buildPanes(panes));
  return g;
}
