/**
 * Windows with a room behind them. There's no room: each pixel of the glass works out where its
 * line of sight would hit the walls, floor and furniture of one, so it shifts as you walk by
 * like the real thing, for the cost of a flat pane.
 */
import * as THREE from 'three';
import { noOutline } from './toon';

export interface Pane {
  /** Where the middle of the glass is, and which way it faces (its +z is out of the wall). */
  matrix: THREE.Matrix4;
  width: number;
  height: number;
  kind: 'home' | 'shop';
}

const ROOM = /* glsl */ `
  varying vec2 vPane; varying vec2 vSize; varying vec3 vSight;
  // Flat: the least wobble across the pane would roll different dice for some of its pixels.
  flat varying float vSeed; flat varying float vShop;
  float dice(float n) { return fract(sin(vSeed * 91.7 + n * 37.3) * 4375.85); }
  float boxed(vec2 p, vec2 at, vec2 half_) {
    vec2 q = abs(p - at) - half_;
    return 1.0 - smoothstep(0.0, 0.03, max(q.x, q.y));
  }
  vec3 paint(float n) {
    return 0.5 + 0.42 * cos(6.2832 * (vec3(0.0, 0.33, 0.62) + n));
  }
  vec3 room() {
    vec3 d = normalize(vSight);
    d = vec3(abs(d.x) < 1e-4 ? 1e-4 : d.x, abs(d.y) < 1e-4 ? 1e-4 : d.y, min(d.z, -1e-3));
    vec3 p = vec3(vPane, 0.0);
    float deep = mix(3.4, 5.5, vShop);
    vec3 lo = vec3(-vSize.x * 0.5 - 0.8, -2.25, -deep);
    vec3 hi = vec3(vSize.x * 0.5 + 0.8, mix(1.35, 1.9, vShop), 0.0);
    vec3 t = max((lo - p) / d, (hi - p) / d);
    float far = min(t.x, min(t.y, t.z));
    vec3 at = p + d * far;
    vec3 lamp = vec3((dice(1.0) - 0.5) * vSize.x * 0.6, hi.y - 0.6, -deep * 0.55);
    vec3 wall = mix(vec3(0.78, 0.68, 0.54), paint(dice(2.0)) * 0.7 + 0.15, 0.4);
    vec3 c;
    if (far == t.y) {
      c = d.y < 0.0
        ? vec3(0.36, 0.2, 0.11) * (0.8 + 0.25 * step(0.5, fract(at.x * 3.0)))
        : vec3(0.8, 0.76, 0.7);
    } else if (far == t.z) {
      c = wall;
      if (vShop > 0.5) {
        // Shelves of things.
        float row = floor((at.y + 2.2) / 0.62);
        float up = fract((at.y + 2.2) / 0.62);
        float n = floor(at.x / 0.24) + row * 17.0;
        float tall = 0.35 + 0.45 * dice(n);
        float thing = step(up, tall) * step(0.12, fract(at.x / 0.24)) * step(0.25, dice(n + 0.5));
        c = mix(c * 0.55, paint(dice(n + 0.2)) * 0.8, thing);
        c = mix(c, vec3(0.3, 0.17, 0.09), step(0.92, up));
      } else {
        c *= at.y < -1.35 ? 0.72 : 1.0;
        // Pictures.
        vec2 frame = vec2((dice(3.0) - 0.5) * 1.6, 0.25);
        c = mix(c, vec3(0.2, 0.12, 0.07), boxed(at.xy, frame, vec2(0.46, 0.36)));
        c = mix(c, paint(dice(4.0)) * 0.7, boxed(at.xy, frame, vec2(0.38, 0.28)));
      }
    } else {
      c = wall * 0.85;
    }
    float gap = distance(at, lamp);
    vec3 warm = vec3(1.0, 0.78, 0.5);
    c *= warm * (0.3 + 1.7 / (1.0 + 0.55 * gap * gap));

    // Things standing in the room, flat but at their own distance.
    vec2 q = p.xy + d.xy * (-deep * 0.62 / d.z);
    float inside = step(lo.x, q.x) * step(q.x, hi.x);
    if (vShop < 0.5) {
      float side = dice(5.0) > 0.5 ? 1.0 : -1.0;
      vec2 seat = vec2(-side * 0.5, -1.55);
      float sofa = max(boxed(q, seat, vec2(0.95, 0.5)), boxed(q, seat + vec2(0.0, 0.25), vec2(0.8, 0.55)));
      vec3 cloth = paint(dice(6.0)) * 0.42;
      c = mix(c, cloth * (0.7 + 0.5 * smoothstep(-2.0, -0.8, q.y)), sofa * inside);
      vec2 stand = vec2(side * (vSize.x * 0.5 - 0.05), 0.0);
      c = mix(c, vec3(0.12, 0.08, 0.05), boxed(q, stand + vec2(0.0, -1.2), vec2(0.015, 1.0)) * inside);
      float flare = 0.2 + (0.12 - (q.y + 0.02)) * 0.35;
      c = mix(c, vec3(1.9, 1.35, 0.75), boxed(q, stand + vec2(0.0, 0.0), vec2(flare, 0.17)) * inside);
      c += vec3(0.5, 0.3, 0.12) * 0.7 * exp(-3.0 * distance(q, stand) * distance(q, stand));
      // Curtains, just inside the glass.
      vec2 e = p.xy + d.xy * (-0.12 / d.z);
      float open = vSize.x * (0.24 + 0.1 * dice(7.0)) + 0.05 * sin(e.y * 1.7);
      float folds = 0.62 + 0.3 * sin(e.x * 46.0 + sin(e.y * 2.0));
      vec3 drape = mix(vec3(0.85, 0.78, 0.68), paint(dice(8.0)) * 0.75, 0.55);
      c = mix(c, drape * folds * 0.75, smoothstep(open, open + 0.02, abs(e.x)));
    } else {
      // A counter, and lamps hanging over it.
      c = mix(c, vec3(0.34, 0.19, 0.1), boxed(q, vec2(0.0, -1.7), vec2(1.9, 0.55)) * inside);
      c = mix(c, vec3(0.75, 0.68, 0.6), boxed(q, vec2(0.0, -1.12), vec2(2.0, 0.05)) * inside);
      float x = q.x - clamp(floor(q.x / 1.3 + 0.5), -1.0, 1.0) * 1.3;
      c = mix(c, vec3(0.05), boxed(vec2(x, q.y), vec2(0.0, 1.5), vec2(0.012, 0.6)));
      c = mix(c, vec3(2.0, 1.45, 0.8), 1.0 - smoothstep(0.15, 0.18, length(vec2(x, (q.y - 0.8) * 1.4))));
    }
    // Some people are out, or asleep.
    if (vShop < 0.5 && dice(9.0) > 0.72) c = c * vec3(0.05, 0.06, 0.1);
    // The evening sky in the glass, more of it from the side.
    float edge = pow(1.0 - abs(d.z), 3.0);
    return mix(c * 0.85, vec3(0.5, 0.38, 0.42), 0.05 + 0.55 * edge);
  }`;

export function buildPanes(panes: Pane[]): THREE.InstancedMesh {
  const glass = noOutline(new THREE.MeshBasicMaterial());
  glass.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 pane;
        varying vec2 vPane; varying vec2 vSize; varying vec3 vSight;
        flat varying float vSeed; flat varying float vShop;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        transformed.xy *= pane.xy;
        vPane = transformed.xy; vSize = pane.xy; vSeed = pane.z; vShop = pane.w;
        mat4 toWorld = modelMatrix * instanceMatrix;
        vSight = transpose(mat3(toWorld)) * ((toWorld * vec4(transformed, 1.0)).xyz - cameraPosition);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${ROOM}`)
      .replace('#include <map_fragment>', 'diffuseColor.rgb = room();');
  };
  glass.customProgramCacheKey = () => 'room';
  const geometry = new THREE.PlaneGeometry(1, 1);
  const about = new Float32Array(panes.length * 4);
  const all = new THREE.InstancedMesh(geometry, glass, panes.length);
  panes.forEach(({ matrix, width, height, kind }, i) => {
    all.setMatrixAt(i, matrix);
    about.set([width, height, ((i * 0.618) % 1) + 0.01, kind === 'shop' ? 1 : 0], i * 4);
  });
  geometry.setAttribute('pane', new THREE.InstancedBufferAttribute(about, 4));
  return all;
}
