/** The aircraft themselves, and a parachute: nose along +z, wheels on y = 0. */
import { AIRCRAFT, type AircraftId } from '@chip-chums/shared';
import * as THREE from 'three';
import { addMesh, noOutline, toon } from '../style/toon';

export interface AircraftParts {
  root: THREE.Group;
  /** What goes round when it's running, and what about. */
  spinners: Array<{ part: THREE.Object3D; axis: 'x' | 'y' | 'z'; rate: number }>;
  /** Where the pilot sits: out in the open, so you see who it is. */
  seat: THREE.Vector3;
}

const DARK = '#2a1838';

/** Two or three blades and the blur they make, turning about their middle. */
function blades(n: number, length: number, width: number, flat: boolean): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const arm = new THREE.Group();
    const size = flat ? ([width, 0.05, length] as const) : ([width, length, 0.05] as const);
    addMesh(arm, new THREE.BoxGeometry(...size), toon('#4a4658'), {
      [flat ? 'z' : 'y']: length / 2,
    });
    arm.rotation[flat ? 'y' : 'z'] = (i / n) * Math.PI * 2;
    g.add(arm);
  }
  const blur = addMesh(
    g,
    new THREE.CircleGeometry(length, 28),
    noOutline(
      new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.12,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    ),
  );
  if (flat) blur.rotation.x = -Math.PI / 2;
  blur.castShadow = blur.receiveShadow = false;
  return g;
}

function wheel(g: THREE.Group, x: number, z: number, r: number): void {
  const tire = addMesh(g, new THREE.CylinderGeometry(r, r, 0.22, 14), toon(DARK), { x, y: r, z });
  tire.rotation.z = Math.PI / 2;
}

function strut(g: THREE.Group, a: THREE.Vector3, b: THREE.Vector3, r = 0.05, color = DARK): void {
  const m = addMesh(g, new THREE.CylinderGeometry(r, r, a.distanceTo(b), 6), toon(color));
  m.position.copy(a).lerp(b, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
}
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A stubby open-cockpit plane. The stunt one has two wings, one over the other, and stripes. */
function buildPlane(id: 'hopper' | 'stunt'): AircraftParts {
  const { color, length: L } = AIRCRAFT[id];
  const stunt = id === 'stunt';
  const root = new THREE.Group();
  const paint = toon(color);
  const trim = toon(stunt ? '#fff6e0' : '#e8713d');
  const y = 1.45; // the middle of the body
  // The body: a fat nose, tapering to the tail.
  const nose = addMesh(root, new THREE.CylinderGeometry(0.62, 0.8, 1.2, 14), trim, {
    y,
    z: L * 0.36,
  });
  nose.rotation.x = Math.PI / 2;
  const body = addMesh(root, new THREE.CylinderGeometry(0.8, 0.26, L * 0.72, 14), paint, {
    y,
    z: L * 0.36 - 0.6 - L * 0.36,
  });
  body.rotation.x = Math.PI / 2;
  // The cockpit's rim and windshield.
  const rim = addMesh(root, new THREE.TorusGeometry(0.56, 0.1, 8, 18), toon(DARK), {
    y: y + 0.62,
    z: 0.3,
  });
  rim.rotation.x = Math.PI / 2;
  const screen = addMesh(
    root,
    new THREE.BoxGeometry(0.95, 0.5, 0.05),
    noOutline(toon('#bfeaff', { transparent: true, opacity: 0.55 })),
    { y: y + 0.92, z: 0.95 },
  );
  screen.rotation.x = -0.45;
  // Wings.
  const span = stunt ? 7.4 : 9.4;
  const wing = (wy: number, wz: number, w: number) => {
    addMesh(root, new THREE.BoxGeometry(w, 0.16, 1.35), paint, { y: wy, z: wz });
    for (const s of [-1, 1])
      addMesh(root, new THREE.BoxGeometry(0.9, 0.18, 1.37), trim, {
        x: s * (w / 2 - 0.7),
        y: wy,
        z: wz,
      });
  };
  wing(y - 0.4, 0.75, span);
  if (stunt) {
    // The top one's forward of the pilot, so there's room for a hat.
    wing(y + 1.55, 1.75, span * 0.92);
    for (const s of [-1, 1])
      for (const x of [0.75, span * 0.36])
        strut(root, v(s * x, y - 0.35, 1), v(s * x, y + 1.5, 1.75));
  }
  // The tail.
  const back = L * 0.36 - 0.6 - L * 0.68;
  addMesh(root, new THREE.BoxGeometry(2.8, 0.12, 0.8), paint, { y: y + 0.1, z: back });
  const fin = addMesh(root, new THREE.BoxGeometry(0.12, 1.25, 0.9), trim, {
    y: y + 0.7,
    z: back - 0.05,
  });
  fin.rotation.x = -0.2;
  // Wheels: two in front, and a little one at the back.
  for (const s of [-1, 1]) {
    wheel(root, s * 0.95, 1.1, 0.42);
    strut(root, v(s * 0.95, 0.42, 1.1), v(s * 0.4, y - 0.5, 0.9), 0.07);
  }
  wheel(root, 0, back + 0.2, 0.2);
  strut(root, v(0, 0.2, back + 0.2), v(0, y - 0.1, back + 0.35), 0.05);
  // The propeller, and its nose cone.
  const prop = blades(stunt ? 3 : 2, 1.25, 0.2, false);
  prop.position.set(0, y, L * 0.36 + 0.72);
  addMesh(prop, new THREE.SphereGeometry(0.24, 12, 8), trim);
  root.add(prop);
  return {
    root,
    spinners: [{ part: prop, axis: 'z', rate: 26 }],
    seat: v(0, y - 0.35, 0.2),
  };
}

/** A round little helicopter with no doors. */
function buildHeli(): AircraftParts {
  const { color } = AIRCRAFT.heli;
  const root = new THREE.Group();
  const paint = toon(color);
  const trim = toon('#fff6e0');
  // The cabin: a scooped-out tub with a glass bubble in front.
  const tub = addMesh(
    root,
    new THREE.SphereGeometry(1.35, 20, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    paint,
    {
      y: 1.75,
      z: 0.3,
    },
  );
  tub.scale.set(1, 0.85, 1.25);
  const lip = addMesh(root, new THREE.TorusGeometry(1.33, 0.08, 8, 28), trim, { y: 1.75, z: 0.3 });
  lip.rotation.x = Math.PI / 2;
  lip.scale.y = 1.25;
  const glass = addMesh(
    root,
    new THREE.SphereGeometry(1.32, 20, 12, Math.PI * 1.08, Math.PI * 0.84, 0.35, 1.2),
    noOutline(
      toon('#bfeaff', {
        transparent: true,
        opacity: 0.32,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    ),
    { y: 1.75, z: 0.3 },
  );
  glass.scale.set(1, 1.5, 1.25);
  glass.rotation.y = Math.PI;
  glass.castShadow = false;
  // Behind the seat: the engine, the mast up to the rotor, and the boom out to the tail.
  addMesh(root, new THREE.BoxGeometry(1.5, 1.5, 0.9), paint, { y: 2.2, z: -1.35 });
  const boom = addMesh(root, new THREE.CylinderGeometry(0.34, 0.16, 3.6, 10), paint, {
    y: 2.35,
    z: -3.4,
  });
  boom.rotation.x = Math.PI / 2;
  const fin = addMesh(root, new THREE.BoxGeometry(0.12, 1.4, 0.7), trim, { y: 2.8, z: -5.1 });
  fin.rotation.x = -0.25;
  strut(root, v(0, 2.8, -1.3), v(0, 4.45, -0.5), 0.13);
  // Skids.
  for (const s of [-1, 1]) {
    const skid = addMesh(root, new THREE.CylinderGeometry(0.08, 0.08, 3.4, 8), toon(DARK), {
      x: s * 1.05,
      y: 0.08,
      z: 0.1,
    });
    skid.rotation.x = Math.PI / 2;
    for (const z of [-0.8, 1]) strut(root, v(s * 1.05, 0.1, z), v(s * 0.7, 0.95, z * 0.8), 0.06);
  }
  const rotor = blades(3, 4, 0.32, true);
  rotor.position.set(0, 4.5, -0.45);
  addMesh(rotor, new THREE.CylinderGeometry(0.22, 0.22, 0.3, 10), toon(DARK));
  root.add(rotor);
  const tail = new THREE.Group();
  const small = blades(2, 0.75, 0.14, false);
  small.rotation.y = Math.PI / 2;
  tail.add(small);
  tail.position.set(0.24, 2.55, -5.1);
  root.add(tail);
  return {
    root,
    spinners: [
      { part: rotor, axis: 'y', rate: 17 },
      { part: tail, axis: 'x', rate: 30 },
    ],
    seat: v(0, 1.05, 0.15),
  };
}

export function buildAircraft(id: AircraftId): AircraftParts {
  const parts = id === 'heli' ? buildHeli() : buildPlane(id);
  parts.root.name = `aircraft-${id}`;
  // Heading, then nose up or down, then banked: the order a pilot would say it.
  parts.root.rotation.order = 'YXZ';
  return parts;
}

/** A striped parachute, its harness at y = 0. */
export function buildParachute(): THREE.Group {
  const g = new THREE.Group();
  const gores = 10;
  for (let i = 0; i < gores; i++) {
    const from = (i / gores) * Math.PI * 2;
    addMesh(
      g,
      new THREE.SphereGeometry(3, 4, 8, from, (Math.PI * 2) / gores, 0, Math.PI * 0.42),
      noOutline(toon(i % 2 ? '#fff6e0' : '#e8414b', { side: THREE.DoubleSide })),
      { y: 4.2 },
    );
    const a = from + Math.PI / gores;
    strut(g, v(0, 1.6, 0), v(Math.sin(a) * 2.85, 4.95, Math.cos(a) * 2.85), 0.02, '#f3f0ff');
  }
  return g;
}
