/**
 * Physically based materials for the realistic look, from CC0 photo textures
 * (Poly Haven, see assets/real/CREDITS.md).
 *
 * The textures are laid out by where a surface is in the world rather than by
 * its UVs, so a brick is the same size on every wall and one material covers
 * them all. A slow noise breaks up the repeats, and leaves puddles on the road.
 */
import * as THREE from 'three';
import { noOutline } from './toon';

const files = import.meta.glob<string>('../assets/real/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});
export const assetUrl = (name: string): string => files[`../assets/real/${name}.webp`]!;

type Surface =
  | 'asphalt'
  | 'sidewalk'
  | 'brick'
  | 'stucco'
  | 'grass'
  | 'siding'
  | 'roof'
  | 'dirt'
  | 'wood'
  | 'carpet'
  | 'damask'
  | 'leather';

/** Textures start empty; `loadTextures` fills them in the first time the look is switched on. */
const pending = new Map<string, THREE.Texture>();

function texture(name: string, color: boolean): THREE.Texture {
  let t = pending.get(name);
  if (!t) {
    t = new THREE.Texture();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    pending.set(name, t);
  }
  return t;
}

export const allTextures = () => [...pending.values()];

let loading: Promise<unknown> | null = null;
export function loadTextures(): Promise<unknown> {
  const loader = new THREE.ImageLoader();
  return (loading ??= Promise.all(
    [...pending].map(async ([name, t]) => {
      t.image = await loader.loadAsync(assetUrl(name));
      t.needsUpdate = true;
    }),
  ).catch((e: unknown) => {
    loading = null; // so the next try fetches them again
    throw e;
  }));
}

const NOISE = /* glsl */ `
  varying vec3 vRealPos;
  float realHash(vec2 p) {
    p = fract(p * vec2(0.1031, 0.1030));
    p += dot(p, p.yx + 33.33);
    return fract((p.x + p.y) * p.x);
  }
  float realNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(realHash(i), realHash(i + vec2(1, 0)), f.x),
               mix(realHash(i + vec2(0, 1)), realHash(i + vec2(1, 1)), f.x), f.y);
  }
  float realFbm(vec2 p) {
    return realNoise(p) * 0.55 + realNoise(p * 2.3 + 7.1) * 0.3 + realNoise(p * 5.1 + 3.7) * 0.15;
  }
`;

/** How wet the streets are, 0 (dry) to 1 (pouring): the weather sets it (see skyShow.ts). */
export const wetness = { value: 0 };

interface SurfaceOptions {
  /** How many meters one copy of the texture covers. */
  tile: number;
  /** Multiplies the photo's color (may go over 1, to lighten a dark photo). */
  tint?: THREE.Color;
  bump?: number;
  /** Puddles, 0 (none) to 1. */
  wet?: number;
  /** How much the slow noise lightens and darkens it. */
  blotches?: number;
  /** A cartoon road's own texture: its bright parts are the paint, laid over this surface. */
  paint?: THREE.Texture | null;
  /** The surface's own picture (a carpet's pattern), given this surface's feel. */
  print?: THREE.Texture | null;
  /** No picture at all: just the color, with this surface's feel. */
  bare?: boolean;
  /** Laid out in the thing's own space, not the world's: for furniture, which stands any way round. */
  local?: boolean;
  /** Multiplies the texture's own roughness. */
  rough?: number;
}

/** A photo-textured surface, laid out in world space. */
export function surface(name: Surface, o: SurfaceOptions): THREE.MeshStandardMaterial {
  const arm = texture(`${name}-arm`, false);
  const m = new THREE.MeshStandardMaterial({
    color: o.tint ?? new THREE.Color(1, 1, 1),
    map: o.bare ? null : (o.print ?? texture(`${name}-color`, true)),
    roughness: o.rough ?? 1,
    normalMap: texture(`${name}-normal`, false),
    normalScale: new THREE.Vector2(o.bump ?? 1, o.bump ?? 1),
    roughnessMap: arm,
    aoMap: arm,
  });
  const { paint, local } = o;
  const ownMap = Boolean(o.print) || o.bare;
  const wet = (o.wet ?? 0).toFixed(2);
  const blotches = (o.blotches ?? 0.3).toFixed(2);
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uWet = wetness;
    if (paint) {
      paint.updateMatrix();
      shader.uniforms.uPaint = { value: paint };
      shader.uniforms.uPaintMatrix = { value: paint.matrix };
    }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vRealPos;
        ${paint ? 'uniform mat3 uPaintMatrix; varying vec2 vPaintUv;' : ''}`,
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        vRealPos = ${local ? 'position' : '(modelMatrix * vec4(position, 1.0)).xyz'};
        vec3 realN = abs(normalize(${local ? 'normal' : 'mat3(modelMatrix) * normal'}));
        vec2 realUv = realN.y > 0.5
          // On a slope the picture's up runs up the slope (rows of slates run along the eaves).
          ? (realN.x > 0.1 && realN.x > realN.z ? vRealPos.zx : vRealPos.xz)
          : realN.x > realN.z ? vRealPos.zy : vRealPos.xy;
        realUv /= ${o.tile.toFixed(3)};
        ${ownMap ? '' : 'vMapUv = '}vNormalMapUv = vRoughnessMapUv = vAoMapUv = realUv;
        ${paint ? 'vPaintUv = (uPaintMatrix * vec3(uv, 1.0)).xy;' : ''}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        ${NOISE}
        uniform float uWet;
        ${paint ? 'uniform sampler2D uPaint; varying vec2 vPaintUv;' : ''}`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        vec2 realAt = vRealPos.xz + vRealPos.y * vec2(0.7, 1.0);
        diffuseColor.rgb *= 1.0 + ${blotches} * (realFbm(realAt * 0.35) - 0.5) * 2.0;
        ${
          paint
            ? `vec3 paintColor = texture2D(uPaint, vPaintUv).rgb;
        float painted = smoothstep(0.1, 0.35, max(paintColor.r, max(paintColor.g, paintColor.b)));
        painted *= 0.55 + 0.4 * smoothstep(0.3, 0.55, realFbm(vRealPos.xz * 3.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, paintColor * 0.8, painted);`
            : ''
        }
        // Damp all over when it's wet, and puddles in the hollows that grow with the rain.
        float realDamp = min(1.0, ${wet} * 1.4) * uWet;
        float hollow = mix(0.66, 0.4, uWet);
        float realWet = ${wet} * smoothstep(hollow, hollow + 0.13, realFbm(vRealPos.xz * 0.22));
        diffuseColor.rgb *= (1.0 - 0.55 * realWet) * (1.0 - 0.25 * realDamp);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(mix(roughnessFactor, 0.45, realDamp), 0.16, realWet);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        normal = normalize(mix(normal, nonPerturbedNormal, realWet * 0.95));`,
      );
  };
  // Different settings make different shaders.
  m.customProgramCacheKey = () =>
    `real|${o.tile}|${wet}|${blotches}|${Boolean(paint)}|${ownMap}|${local}`;
  return noOutline(m);
}

/** A plain painted, metal or cloth surface. */
export function plain(
  color: THREE.ColorRepresentation,
  roughness = 0.6,
  metalness = 0,
  extra: THREE.MeshStandardMaterialParameters = {},
): THREE.MeshStandardMaterial {
  return noOutline(new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra }));
}

/** Something that shines (over 1, so the glow pass picks it up). */
export function glowing(color: THREE.ColorRepresentation, strength = 3): THREE.MeshBasicMaterial {
  const m = noOutline(new THREE.MeshBasicMaterial());
  m.color.set(color).multiplyScalar(strength);
  return m;
}
