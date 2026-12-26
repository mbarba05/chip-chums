/**
 * What the animals are made of in the realistic look: fur, woven cloth, wet eyes.
 *
 * Fur is drawn in shells: the same surface over and over, each copy a little further out, and
 * each keeping only the dots where a hair passes through it. The copies are instances, so a
 * furry head is one more thing to draw, not fourteen. It's for animals near you; further off
 * (and on Low) the skin underneath, shaded like fur, is all you'd see anyway.
 */
import * as THREE from 'three';
import { finishOf } from './finish';
import { plain } from './realMaterials';
import { PALETTE, noOutline } from './toon';

/** Copies in a coat of fur. */
const SHELLS = 14;
/** Fur thins out between these distances from the camera (m). */
const FADE = [8, 13] as const;
export const FUR_REACH = FADE[1];
/** Parts smaller than this (m) have no coat of their own. */
const SMALLEST = 0.08;

/** 1 while there are coats of fur (High): the skin under them is then in their shade. */
const coats = { value: 1 };
export const setCoats = (on: boolean) => void (coats.value = on ? 1 : 0);

const COMMON = /* glsl */ `
  varying vec3 vAt;
  varying vec3 vOut;
  float hash21(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise21(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x),
               mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y);
  }
  float noise31(vec3 p) {
    float i = floor(p.z), f = fract(p.z);
    f = f * f * (3.0 - 2.0 * f);
    return mix(noise21(p.xy + i * 17.0), noise21(p.xy + (i + 1.0) * 17.0), f);
  }
  // Laid on from whichever side the surface faces most.
  vec2 flatten3(vec3 p, vec3 n) {
    n = abs(n);
    return n.y > n.x && n.y > n.z ? p.xz : n.x > n.z ? p.zy : p.xy;
  }
`;
const VERTEX = /* glsl */ `
  varying vec3 vAt;
  varying vec3 vOut;
`;
/**
 * Light catching the fuzz round the edge. (Clamped: rounding can take a dot product past 1, the
 * power of a negative is not a number, and the glow would spread one bad pixel over the screen.)
 */
const rim = (strength: number) => /* glsl */ `
  outgoingLight *= 1.0 + ${strength.toFixed(2)} *
    pow(clamp(1.0 - abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 2.5);
  #include <opaque_fragment>`;

type Patch = Partial<Record<'vertex' | 'color' | 'normal' | 'uniforms' | 'attributes', string>> & {
  rim?: number;
  /** Hair's shine: a soft band of light where it curves toward the light above you. */
  shine?: boolean;
  values?: Record<string, THREE.IUniform>;
};
function patched<T extends THREE.Material>(m: T, name: string, p: Patch): T {
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, p.values);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\n${VERTEX}${p.uniforms ?? ''}${p.attributes ?? ''}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\nvAt = position; vOut = normal;\n${p.vertex ?? ''}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}${p.uniforms ?? ''}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${p.color ?? ''}`);
    if (p.normal)
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>\n${p.normal}`,
      );
    if (p.shine)
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `// Hair shines in a band across the way it runs, broken up strand by strand.
        vec3 toLight = normalize(vec3(0.15, 0.72, 0.68));
        float facing = smoothstep(0.0, 0.8, dot(normal, toLight)) *
          smoothstep(0.02, 0.25, vLock.y) * (1.0 - smoothstep(0.88, 1.0, vLock.y));
        float runs = length(vRun);
        vec3 run = normalize(vRun + 1e-4 + normal * (strands - 0.5) * 0.5 * runs);
        float across = sqrt(max(0.0, 1.0 - pow(dot(run, toLight), 2.0))) * step(0.1, runs);
        outgoingLight += (outgoingLight + 0.045) * facing *
          (0.55 * pow(across, 10.0) + 1.5 * pow(across, 70.0) * (0.4 + 1.2 * strands));
        #include <opaque_fragment>`,
      );
    if (p.rim)
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        rim(p.rim),
      );
  };
  m.customProgramCacheKey = () => `critter|${name}`;
  return noOutline(m);
}

/** One of each: a crowd shares its materials. */
const made = new Map<string, THREE.Material>();
function shared(key: string, make: () => THREE.Material): THREE.Material {
  let m = made.get(key);
  if (!m) made.set(key, (m = make()));
  return m;
}

const skin = (color: THREE.Color, side: THREE.Side, vertexColors: boolean) =>
  patched(new THREE.MeshLambertMaterial({ color, side, vertexColors }), 'skin', {
    uniforms: 'uniform float uCoats;',
    values: { uCoats: coats },
    color: /* glsl */ `
      vec2 furAt = flatten3(vAt, vOut);
      diffuseColor.rgb *= 0.86 + 0.28 * noise21(furAt * vec2(110.0, 38.0));
      diffuseColor.rgb *= 0.93 + 0.14 * noise21(furAt * 9.0);
      diffuseColor.rgb *= 1.0 - 0.35 * uCoats *
        (1.0 - smoothstep(${FADE[0].toFixed(1)}, ${FADE[1].toFixed(1)}, length(vViewPosition)));`,
    rim: 0.7,
  });

/** `length` and `scale`: how long the hairs are in the part's own units, and how big it's drawn. */
const coat = (color: THREE.Color, length: number, scale: number, vertexColors: boolean) =>
  patched(new THREE.MeshLambertMaterial({ color, vertexColors, alphaToCoverage: true }), 'coat', {
    uniforms:
      'uniform float uLong; uniform float uDense; varying float vLayer; varying float vBald;',
    attributes: 'attribute float bald;',
    values: { uLong: { value: length }, uDense: { value: 78 * scale } },
    vertex: /* glsl */ `
      vBald = bald;
      vLayer = float(gl_InstanceID + 1) / ${SHELLS.toFixed(1)};
      float away = distance((modelMatrix * vec4(position, 1.0)).xyz, cameraPosition);
      float grown = uLong * (1.0 - smoothstep(${FADE[0].toFixed(1)}, ${FADE[1].toFixed(1)}, away));
      transformed += normal * grown * vLayer;
      // The tips hang down a little.
      transformed.y -= grown * vLayer * vLayer * 0.45;`,
    color: /* glsl */ `
      vec2 hairAt = flatten3(vAt, vOut) * uDense;
      vec2 cell = floor(hairAt);
      float seed = hash21(cell);
      // Hairs are all lengths, in clumps.
      float tall = (0.5 + 0.5 * seed) * (0.72 + 0.4 * noise21(hairAt * 0.13));
      vec2 root = vec2(0.5) + 0.36 * (vec2(hash21(cell + 17.0), hash21(cell + 41.0)) - 0.5);
      float off = distance(fract(hairAt), root);
      float thick = 0.62 * (1.0 - 0.8 * vLayer / tall);
      float cover = clamp((thick - off) / max(fwidth(off), 0.02) + 0.5, 0.0, 1.0);
      if (vLayer > tall || cover < 0.1 || vBald > 0.5) discard;
      diffuseColor.a = cover;
      diffuseColor.rgb *= mix(0.62, 1.12, vLayer) * (0.86 + 0.28 * hash21(cell + 5.0));`,
    rim: 0.6,
  });

/** Locks of hair (see characters/hair.ts): fine strands running along each one. */
const hair = (color: THREE.Color, side: THREE.Side) =>
  patched(new THREE.MeshLambertMaterial({ color, side, vertexColors: true }), 'hair', {
    uniforms: 'varying vec2 vLock; varying vec3 vRun;',
    attributes: 'attribute vec3 run;',
    vertex: 'vLock = uv; vRun = normalMatrix * run;',
    color: /* glsl */ `
      float strands = noise21(vec2(vLock.x * 26.0, vLock.y * 2.5)) * 0.65 +
        noise21(vec2(vLock.x * 61.0, vLock.y * 4.0 + 9.0)) * 0.35;
      diffuseColor.rgb = (diffuseColor.rgb + 0.022) * (0.74 + 0.52 * strands);`,
    shine: true,
    rim: 0.35,
  });

/** Cloth hangs in folds: a bump map worked out on the spot. `folds` is how deep they are. */
const folds = (deep: number) => /* glsl */ `
  {
    vec3 at = vAt * vec3(1.0, 0.62, 1.0);
    float fold = noise31(at * 6.5 + 3.0) * 0.65 + noise31(at * 13.0) * 0.35;
    vec3 across = dFdx(-vViewPosition), upward = dFdy(-vViewPosition);
    vec3 r1 = cross(upward, normal), r2 = cross(normal, across);
    float det = dot(across, r1);
    vec3 grad = sign(det) * (dFdx(fold) * r1 + dFdy(fold) * r2);
    normal = normalize(abs(det) * normal - ${deep.toFixed(3)} * grad);
  }`;

interface Weave {
  /** The thread: sets `thread` (about 1), given `flat2`, where on the cloth it is. */
  thread: string;
  folds: number;
  rim: number;
}
const WEAVES = {
  // Jersey: fine rows, only seen up close.
  cloth: {
    thread: `vec2 j = flat2 * vec2(150.0, 110.0);
      thread = 0.9 + 0.2 * smoothstep(0.1, 0.5, abs(fract(j.y + abs(fract(j.x) - 0.5) * 0.8) - 0.5));
      thread = mix(thread, 1.0, smoothstep(0.25, 0.7, max(fwidth(j.x), fwidth(j.y))));`,
    folds: 0.055,
    rim: 0.35,
  },
  // Rows of chunky little Vs.
  knit: {
    thread: `vec2 j = flat2 * vec2(62.0, 48.0);
      float row = fract(j.y + abs(fract(j.x) - 0.5) * 0.9);
      float stitch = smoothstep(0.0, 0.35, row) * (1.0 - smoothstep(0.7, 1.0, row));
      stitch *= smoothstep(0.0, 0.14, abs(fract(j.x + 0.5) - 0.5));
      thread = mix(0.68 + 0.42 * stitch, 0.92, smoothstep(0.25, 0.7, max(fwidth(j.x), fwidth(j.y))));`,
    folds: 0.03,
    rim: 0.5,
  },
  // Slanting ribs, faded where it's rubbed.
  denim: {
    thread: `float rib = (flat2.x + flat2.y * 1.4) * 130.0;
      thread = mix(0.82 + 0.36 * smoothstep(0.2, 0.6, abs(fract(rib) - 0.5) * 2.0), 1.0,
        smoothstep(0.25, 0.7, fwidth(rib)));
      thread *= 0.86 + 0.42 * smoothstep(0.35, 0.8, noise21(flat2 * vec2(7.0, 4.5) + 9.0));`,
    folds: 0.05,
    rim: 0.2,
  },
  // Smooth wool, with the faintest pinstripe.
  suiting: {
    thread: `float line = flat2.x * 26.0;
      thread = 1.0 + 0.22 * (1.0 - smoothstep(0.02, 0.07, abs(fract(line) - 0.5))) *
        (1.0 - smoothstep(0.05, 0.16, fwidth(line)));`,
    folds: 0.035,
    rim: 0.25,
  },
  canvas: {
    thread: `vec2 j = flat2 * 120.0;
      thread = mix(0.9 + 0.2 * step(0.5, fract((floor(j.x) + floor(j.y)) * 0.5)) , 1.0,
        smoothstep(0.25, 0.7, max(fwidth(j.x), fwidth(j.y))));`,
    folds: 0.045,
    rim: 0.2,
  },
} as const satisfies Record<string, Weave>;

const cloth = (color: THREE.Color, side: THREE.Side, kind: keyof typeof WEAVES) => {
  const w = WEAVES[kind];
  return patched(new THREE.MeshLambertMaterial({ color, side }), kind, {
    color: `vec2 flat2 = flatten3(vAt, vOut); float thread = 1.0; { ${w.thread} }
      diffuseColor.rgb *= thread * (0.9 + 0.18 * noise21(flat2 * vec2(5.0, 11.0)));`,
    normal: folds(w.folds),
    rim: w.rim,
  });
};

/** Leather: creased, with a shine along the creases. */
const leather = (color: THREE.Color, side: THREE.Side) =>
  patched(new THREE.MeshStandardMaterial({ color, side, roughness: 0.42 }), 'leather', {
    color: `vec2 flat2 = flatten3(vAt, vOut);
      diffuseColor.rgb *= 0.8 + 0.4 * noise21(flat2 * 34.0) * noise21(flat2 * 9.0 + 4.0) + 0.1;`,
    normal: folds(0.075),
  });

const iris = (color: THREE.Color) =>
  patched(new THREE.MeshStandardMaterial({ color, roughness: 0.06 }), 'iris', {
    // (A cap on the front of the eyeball: see characters/face.ts.)
    color: /* glsl */ `
      float r = length(vAt.xy) / 0.071;
      float ray = noise21(vec2(atan(vAt.y, vAt.x) * 9.0, r * 2.0));
      diffuseColor.rgb *= (0.65 + 0.8 * ray) * mix(1.25, 0.75, r);
      diffuseColor.rgb *= smoothstep(0.42, 0.52, r) * (1.0 - 0.85 * smoothstep(0.82, 0.98, r));`,
  });

/** The realistic stand-in for one of an animal's cartoon materials (none: it stays as it is). */
export function critterMaterial(m: THREE.Material): THREE.Material | undefined {
  const { color } = m as THREE.MeshToonMaterial;
  const { side } = m;
  const kind = finishOf(m);
  const key = `${kind}|${color?.getHexString()}|${side}|${m.vertexColors}`;
  if (kind === 'iris') {
    const tone = m.userData.iris as string;
    return shared(`iris|${tone}`, () => iris(new THREE.Color(tone)));
  }
  if (!(m instanceof THREE.MeshToonMaterial) || m.transparent || m.map) return undefined;
  switch (kind) {
    case 'fur':
      return shared(key, () => skin(color.clone(), side, m.vertexColors));
    case 'hair':
      return shared(key, () => hair(color.clone(), side));
    case 'cloth':
    case 'knit':
    case 'denim':
    case 'suiting':
    case 'canvas':
      return shared(key, () => cloth(color.clone(), side, kind));
    case 'leather':
      return shared(key, () => leather(color.clone(), side));
    case 'gloss':
      return shared(key, () => plain(color.clone(), 0.14));
    default:
      if (color.getHexString() === new THREE.Color(PALETTE.gold).getHexString())
        return shared(key, () => plain('#e2ab4e', 0.3, 0.9, { side }));
      return shared(key, () => plain(color.clone(), 0.5, 0, { side }));
  }
}

/** Every coat's geometry has the attribute that says where it's bald, or the shader has none. */
function shells(from: THREE.BufferGeometry): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.index = from.index;
  for (const name of ['position', 'normal']) g.setAttribute(name, from.getAttribute(name));
  const painted = from.getAttribute('color');
  if (painted) g.setAttribute('color', painted);
  g.setAttribute(
    'bald',
    from.getAttribute('bald') ??
      new THREE.Float32BufferAttribute(new Float32Array(from.getAttribute('position').count), 1),
  );
  g.boundingSphere = from.boundingSphere;
  g.instanceCount = SHELLS;
  return g;
}

/** A coat of fur for one of an animal's parts, if it's furry and big enough to want one. */
export function coatFor(mesh: THREE.Mesh): THREE.Mesh | undefined {
  const m = mesh.material as THREE.MeshToonMaterial;
  if (Array.isArray(mesh.material) || finishOf(m) !== 'fur' || mesh.userData.bare) return undefined;
  if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
  const scale = Math.max(mesh.scale.x, mesh.scale.y, mesh.scale.z);
  const size = Math.round(scale * 50) / 50;
  const radius = mesh.geometry.boundingSphere!.radius * scale;
  if (radius < SMALLEST) return undefined;
  // Long on a head, short on a paw.
  const length =
    Math.round((THREE.MathUtils.clamp(radius * 0.085, 0.014, 0.045) / scale) * 500) / 500;
  const material = shared(
    `coat|${m.color.getHexString()}|${length}|${size}|${m.vertexColors}`,
    () => coat(m.color.clone(), length, size, m.vertexColors),
  );
  const fur = new THREE.Mesh(shells(mesh.geometry), material);
  fur.name = 'coat';
  fur.receiveShadow = true;
  return fur;
}
