/**
 * Skid marks: dark strips laid behind a sliding car's back wheels, which wear away after a
 * while. One mesh for all of them, the oldest making room for the newest.
 */
import * as THREE from 'three';
import { noOutline } from '../style/toon';

const MOST = 1400;
/** They're this wide, laid a piece this long at a time (m), and wear off from / by (s). */
const HALF = 0.12;
const PIECE = 0.3;
const FADES = { from: 14, by: 24 };

interface Trail {
  /** The last edge laid behind each back wheel: left then right of it. */
  edges: Array<[THREE.Vector3, THREE.Vector3]>;
  at: THREE.Vector3;
}

export class SkidMarks {
  readonly mesh: THREE.Mesh;
  private readonly position = new THREE.BufferAttribute(new Float32Array(MOST * 12), 3);
  private readonly born = new THREE.BufferAttribute(new Float32Array(MOST * 4).fill(-1000), 1);
  private readonly now = { value: 0 };
  private readonly trails = new Map<string, Trail>();
  private next = 0;
  laid = 0;

  constructor(parent: THREE.Object3D) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', this.position);
    g.setAttribute('born', this.born);
    const index: number[] = [];
    for (let i = 0; i < MOST; i++) {
      const v = i * 4;
      index.push(v, v + 1, v + 2, v + 2, v + 1, v + 3);
    }
    g.setIndex(index);
    for (const a of [this.position, this.born]) a.setUsage(THREE.DynamicDrawUsage);
    const material = noOutline(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: true,
        uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uNow: this.now },
        // (Drawn as if a little nearer than it is, or it'd flicker in and out of the road.)
        vertexShader: /* glsl */ `
          attribute float born;
          uniform float uNow;
          varying float vDark;
          #include <fog_pars_vertex>
          void main() {
            vDark = 0.5 * (1.0 - smoothstep(${FADES.from.toFixed(1)}, ${FADES.by.toFixed(1)}, uNow - born));
            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
            mvPosition.xyz *= 1.0 - 0.06 / max(1.0, length(mvPosition.xyz));
            gl_Position = projectionMatrix * mvPosition;
            #include <fog_vertex>
          }`,
        fragmentShader: /* glsl */ `
          varying float vDark;
          #include <fog_pars_fragment>
          void main() {
            if (vDark < 0.01) discard;
            gl_FragColor = vec4(0.012, 0.011, 0.014, vDark);
            #include <fog_fragment>
          }`,
      }),
    );
    material.userData.live = true;
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.name = 'skid-marks';
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = false;
    parent.add(this.mesh);
  }

  /** A car's sliding: its back wheels are here, `across` pointing over to its left. */
  slide(id: string, wheels: THREE.Vector3[], across: THREE.Vector3, time: number): void {
    const trail = this.trails.get(id);
    const at = wheels[0]!;
    if (trail && trail.at.distanceTo(at) < PIECE) return;
    // (Strips are as wide as the tire whichever way it's sliding.)
    const way = trail ? at.clone().sub(trail.at).setY(0).normalize() : null;
    const side = way ? new THREE.Vector3(way.z, 0, -way.x) : across;
    const edges = wheels.map((w): [THREE.Vector3, THREE.Vector3] => [
      w.clone().addScaledVector(side, HALF),
      w.clone().addScaledVector(side, -HALF),
    ]);
    if (trail && trail.at.distanceTo(at) < 3)
      edges.forEach((e, i) => this.lay(trail.edges[i]!, e, time));
    this.trails.set(id, { edges, at: at.clone() });
  }

  /** It's stopped sliding (or it's gone). */
  stop(id: string): void {
    this.trails.delete(id);
  }

  private lay(
    from: [THREE.Vector3, THREE.Vector3],
    to: [THREE.Vector3, THREE.Vector3],
    time: number,
  ): void {
    const v = this.next * 4;
    [...from, ...to].forEach((p, i) => {
      this.position.setXYZ(v + i, p.x, p.y, p.z);
      this.born.setX(v + i, time);
    });
    this.position.addUpdateRange(v * 3, 12);
    this.born.addUpdateRange(v, 4);
    this.position.needsUpdate = this.born.needsUpdate = true;
    this.next = (this.next + 1) % MOST;
    this.laid++;
  }

  update(time: number): void {
    this.now.value = time;
  }
}
