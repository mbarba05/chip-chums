/**
 * Rain: streaks falling all round the camera, and splashes on the ground. The graphics card
 * moves every drop (each wraps round to the other side as you walk), so it costs two draws.
 * None falls inside the casino or the shops: seen from indoors, it's out there past the doors.
 */
import { CASINO_BACK, SHOP_DEPTH, STOREFRONT_Z } from '@chip-chums/shared';
import * as THREE from 'three';
import { noOutline } from '../style/toon';

const DROPS = 1600;
const SPLASHES = 420;
/** The box of rain round the camera (m). */
const WIDE = 34;
const TALL = 18;

/** Roofs: x from and to, z from and to, and how high. */
const ROOFS = [
  [-47.5, 41.5, CASINO_BACK, 14.2],
  [-60, 60, STOREFRONT_Z, STOREFRONT_Z + SHOP_DEPTH],
] as const;

const COMMON = /* glsl */ `
  attribute vec4 luck;
  uniform vec3 uEye;
  uniform float uTime;
  /** No rain under the roofs below this (m): above it you're up on top of them. */
  uniform float uRoofTop;
  uniform vec4 uRoofs[${ROOFS.length}];
  float dry(vec3 p) {
    if (p.y > uRoofTop) return 0.0;
    for (int i = 0; i < ${ROOFS.length}; i++) {
      vec4 r = uRoofs[i];
      if (p.x > r.x && p.x < r.y && p.z > r.z && p.z < r.w) return 1.0;
    }
    return 0.0;
  }
  vec2 around(vec2 p, vec2 eye) {
    return mod(p - eye, ${WIDE.toFixed(1)}) - ${(WIDE / 2).toFixed(1)} + eye;
  }
`;

function falling(count: number, vertexShader: string, fragmentShader: string): THREE.Mesh {
  const shape = new THREE.InstancedBufferGeometry();
  shape.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3),
  );
  shape.setIndex([0, 1, 2, 0, 2, 3]);
  const luck = Float32Array.from({ length: count * 4 }, () => Math.random());
  shape.setAttribute('luck', new THREE.InstancedBufferAttribute(luck, 4));
  shape.instanceCount = 0;
  const material = noOutline(
    new THREE.ShaderMaterial({
      vertexShader: COMMON + vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uEye: { value: new THREE.Vector3() },
        uTime: { value: 0 },
        uRoofTop: { value: 0 },
        uColor: { value: new THREE.Color() },
        uRoofs: { value: ROOFS.map((r) => new THREE.Vector4(...r)) },
      },
    }),
  );
  material.userData.live = true;
  const mesh = new THREE.Mesh(shape, material);
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = false;
  mesh.visible = false;
  return mesh;
}

export class Rain {
  readonly root = new THREE.Group();
  private readonly drops = falling(
    DROPS,
    /* glsl */ `
    varying float vAlong;
    void main() {
      float speed = 17.0 + 6.0 * luck.w;
      vec3 p;
      p.y = uEye.y + ${(TALL / 2).toFixed(1)} - mod(luck.y * ${TALL.toFixed(1)} + uTime * speed + uEye.y, ${TALL.toFixed(1)});
      vec2 slant = vec2(0.09, 0.04);
      p.xz = around(luck.xz * ${WIDE.toFixed(1)} - slant * p.y, uEye.xz);
      vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), uEye - p));
      float off = dry(p) + step(p.y, 0.0) + step(distance(p, uEye), 1.2);
      p += side * position.x * 0.009;
      p += vec3(-slant.x, 1.0, -slant.y) * position.y * (0.55 + 0.5 * luck.w);
      vAlong = position.y;
      gl_Position = off > 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`,
    /* glsl */ `
    uniform vec3 uColor;
    varying float vAlong;
    void main() {
      gl_FragColor = vec4(uColor, 0.34 * sin(vAlong * 3.14159));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  );
  private readonly splashes = falling(
    SPLASHES,
    /* glsl */ `
    varying vec2 vAt;
    varying float vAge;
    void main() {
      float beat = uTime * 2.6 + luck.w * 9.0;
      vAge = fract(beat);
      // Somewhere else each time.
      vec2 at = fract(luck.xz + floor(beat) * vec2(0.618, 0.382)) * ${WIDE.toFixed(1)};
      vec3 p = vec3(around(at, uEye.xz), 0.05).xzy;
      float off = dry(p);
      vAt = vec2(position.x, position.y * 2.0 - 1.0);
      p.xz += vAt * (0.04 + 0.16 * vAge);
      gl_Position = off > 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`,
    /* glsl */ `
    uniform vec3 uColor;
    varying vec2 vAt;
    varying float vAge;
    void main() {
      float d = length(vAt);
      float ring = smoothstep(0.55, 0.8, d) * smoothstep(1.0, 0.85, d);
      gl_FragColor = vec4(uColor, ring * 0.5 * (1.0 - vAge));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  );

  constructor() {
    this.root.name = 'rain';
    this.root.add(this.drops, this.splashes);
  }

  /** `much` 0 to 1. `ground`: near enough to the ground for splashes. */
  update(
    much: number,
    eye: THREE.Vector3,
    time: number,
    color: THREE.Color,
    ground: boolean,
    few: boolean,
  ): void {
    for (const [mesh, most] of [
      [this.drops, DROPS],
      [this.splashes, ground ? SPLASHES : 0],
    ] as const) {
      const count = Math.round(most * much * (few ? 0.5 : 1));
      mesh.visible = count > 0;
      (mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = count;
      const u = (mesh.material as THREE.ShaderMaterial).uniforms;
      u.uEye!.value.copy(eye);
      u.uTime!.value = time;
      u.uRoofTop!.value = ground ? 1000 : 8;
      u.uColor!.value.copy(color);
    }
  }
}
