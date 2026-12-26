/**
 * The sky itself: a dome that follows the camera, with the sun or moon, stars and drifting
 * clouds, the painted sunset at sundown, and the far-off city round the bottom. One shader
 * and one picture: cheap enough for slow computers. Both looks use it.
 */
import * as THREE from 'three';
import { noOutline } from '../style/toon';
import type { Daylight } from './daylight';
import { buildCityBand } from './outside';

/** Where the sun is in the sunset picture, and which way it should be. */
const PICTURE_SUN = 0.6328;
const SUNSET_WAY = Math.atan2(8, -14);
const CITY_GROUND = '#a08797';

/** Soft lumps that tile, for the clouds: made once, so the shader needn't work them out. */
function cloudTexture(): THREE.DataTexture {
  const N = 256;
  const data = new Uint8Array(N * N);
  let seed = 11;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const layers = [4, 8, 16, 32, 64].map((n) => ({
    n,
    at: Float32Array.from({ length: n * n }, rand),
  }));
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      let v = 0;
      let weight = 0.5;
      for (const { n, at } of layers) {
        const fx = (x / N) * n;
        const fy = (y / N) * n;
        const [ix, iy] = [Math.floor(fx), Math.floor(fy)];
        const ease = (t: number) => t * t * (3 - 2 * t);
        const [tx, ty] = [ease(fx - ix), ease(fy - iy)];
        const get = (i: number, j: number) => at[((iy + j) % n) * n + ((ix + i) % n)]!;
        const top = get(0, 0) + (get(1, 0) - get(0, 0)) * tx;
        const low = get(0, 1) + (get(1, 1) - get(0, 1)) * tx;
        v += (top + (low - top) * ty) * weight;
        weight /= 2;
      }
      data[y * N + x] = Math.min(255, (v / 0.97) * 255);
    }
  const t = new THREE.DataTexture(data, N, N, THREE.RedFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

const VERTEX = /* glsl */ `
  varying vec3 vWay;
  void main() {
    vWay = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const FRAGMENT = /* glsl */ `
  uniform vec3 uZenith, uHorizon, uHaze, uSun, uMoon, uSunColor;
  uniform float uNight, uClouds, uTime, uFlash, uSunset, uTurn, uDisc, uMist;
  uniform sampler2D uLumps, uPicture;
  varying vec3 vWay;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  void main() {
    vec3 way = normalize(vWay);
    float up = max(way.y, 0.0);
    vec3 color = mix(uHorizon, uZenith, pow(up, 0.55));

    // Stars, twinkling a little, unless it's clouded over.
    float open = 1.0 - smoothstep(0.35, 0.8, uClouds);
    vec3 cell = floor(way * 130.0);
    float star = step(0.994, hash(cell)) * smoothstep(0.45, 0.1, length(fract(way * 130.0) - 0.5));
    star *= 0.65 + 0.35 * sin(uTime * 2.0 + hash(cell + 3.0) * 40.0);
    color += vec3(1.0, 0.95, 0.85) * star * open * uNight * smoothstep(0.04, 0.3, up);

    // The sun and its glow, then the moon.
    float toSun = dot(way, uSun);
    float low = smoothstep(-0.12, 0.05, uSun.y);
    color += uSunColor * low * (0.35 * pow(max(toSun, 0.0), 8.0) + 0.5 * pow(max(toSun, 0.0), 90.0))
      * (1.0 - uClouds * 0.8);
    float disc = smoothstep(0.99925, 0.9995, toSun) * step(0.0, way.y);
    float toMoon = dot(way, uMoon);
    float moon = smoothstep(0.9988, 0.9990, toMoon) * smoothstep(-0.02, 0.05, uMoon.y);
    float face = 0.82 + 0.18 * texture2D(uLumps, way.xy * 7.0).r;

    // The sunset, as painted.
    if (uSunset > 0.0) {
      vec2 at = vec2(atan(way.z, way.x) / 6.2831853 + 0.5 + uTurn, asin(clamp(way.y, -1.0, 1.0)) / 3.1415927 + 0.5);
      // (No blurring at the seam, where the picture joins up.)
      color = mix(color, textureLod(uPicture, vec2(fract(at.x), at.y), 0.0).rgb, uSunset);
    }
    color += uSunColor * disc * 6.0 * uDisc * (1.0 - uSunset) * (1.0 - uClouds * 0.95);
    color = mix(color, vec3(1.0, 0.96, 0.84) * face * 1.1, moon * uNight * uDisc * (0.12 + 0.88 * open));

    // Clouds, on a flat ceiling a long way up.
    if (way.y > 0.01) {
      vec2 at = way.xz / (way.y + 0.18) * 0.16;
      float lumps = texture2D(uLumps, at + uTime * vec2(0.0011, 0.0004)).r * 0.65
        + texture2D(uLumps, at * 2.7 - uTime * vec2(0.0006, 0.0012)).r * 0.35;
      float edge = mix(0.43, 0.1, uClouds);
      float thick = smoothstep(edge, edge + 0.3, lumps);
      vec3 lit = mix(uHorizon, vec3(1.0), 0.42 * (1.0 - uNight) * (1.0 - uClouds * 0.75));
      lit += uSunColor * 0.25 * low * pow(max(toSun, 0.0), 6.0) * (1.0 - uClouds);
      vec3 dark = mix(uZenith, uHorizon, 0.45) * mix(0.95, 0.72, uClouds);
      vec3 cloud = mix(lit, dark, smoothstep(0.35, 0.9, lumps) * (0.35 + 0.65 * uClouds));
      cloud += vec3(0.75, 0.8, 1.0) * uFlash * (0.4 + lumps);
      color = mix(color, cloud, thick * smoothstep(0.01, 0.16, way.y) * 0.92 * (1.0 - uSunset * 0.7));
    }
    // Down into the haze at the bottom.
    color = mix(uHaze, color, smoothstep(-0.03, 0.12, way.y));
    // Fog hides the lot, a little less so overhead.
    color = mix(color, uHaze, uMist * mix(0.97, 0.75, up));
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class Heavens {
  readonly root: THREE.Mesh;
  private readonly band: THREE.Mesh;
  private readonly night = { value: 0 };
  private readonly mist = { value: 0 };
  private readonly haze = { value: new THREE.Color() };
  private readonly dome: THREE.ShaderMaterial;

  constructor() {
    const color = () => ({ value: new THREE.Color() });
    this.dome = noOutline(
      new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          uZenith: color(),
          uHorizon: color(),
          uHaze: this.haze,
          uSunColor: color(),
          uSun: { value: new THREE.Vector3(0, 1, 0) },
          uMoon: { value: new THREE.Vector3(0, -1, 0) },
          uNight: { value: 0 },
          uClouds: { value: 0 },
          uTime: { value: 0 },
          uFlash: { value: 0 },
          uSunset: { value: 0 },
          uTurn: { value: PICTURE_SUN - 0.5 - SUNSET_WAY / (Math.PI * 2) },
          uDisc: { value: 1 },
          uMist: this.mist,
          uLumps: { value: cloudTexture() },
          uPicture: { value: null },
        },
      }),
    );
    this.dome.userData.live = true;
    this.root = new THREE.Mesh(new THREE.SphereGeometry(150, 48, 24), this.dome);
    this.root.name = 'sky';
    this.root.renderOrder = -1;
    this.root.frustumCulled = false;
    this.root.castShadow = this.root.receiveShadow = false;

    // The city, painted for the sunset, tinted for the rest of the day, its windows lit at night.
    this.band = buildCityBand({
      far: '#94809a',
      farWindows: ['#a993a5', '#c9a99a'],
      near: '#5d5069',
      haze: '214, 160, 140',
      hazeStrength: 0.35,
      ground: CITY_GROUND,
    });
    const paint = this.band.material as THREE.MeshBasicMaterial;
    paint.userData.live = true;
    paint.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { uNight: this.night, uMist: this.mist, uHaze: this.haze });
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform float uNight, uMist;\nuniform vec3 uHaze;',
        )
        .replace(
          '#include <map_fragment>',
          `vec4 painted = texture2D(map, vMapUv);
          float lit = smoothstep(0.8, 0.95, max(painted.r, painted.b)) * uNight;
          diffuseColor *= painted;
          diffuseColor.rgb = mix(diffuseColor.rgb, painted.rgb, lit * 0.8);
          diffuseColor.rgb = mix(diffuseColor.rgb, uHaze, uMist * 0.95);`,
        );
    };
    this.root.add(this.band);
  }

  /** The painted sunset, once it's been fetched. */
  set picture(t: THREE.Texture | null) {
    this.dome.uniforms.uPicture!.value = t;
  }

  /** How far below eye level the city stands (see horizonDip). */
  set dip(down: number) {
    this.band.position.y = -down;
  }

  show(
    light: Daylight,
    sky: { sun: THREE.Vector3Like; moon: THREE.Vector3Like; clouds: number; flash: number },
    time: number,
    haze: THREE.Color,
  ): void {
    const u = this.dome.uniforms;
    u.uZenith!.value.copy(light.zenith);
    u.uHorizon!.value.copy(light.horizon);
    this.haze.value.copy(haze);
    this.mist.value = light.mist;
    u.uSunColor!.value.copy(light.sun);
    u.uSun!.value.copy(sky.sun);
    u.uMoon!.value.copy(sky.moon);
    u.uNight!.value = light.night;
    u.uClouds!.value = sky.clouds;
    u.uTime!.value = time;
    u.uFlash!.value = sky.flash;
    u.uSunset!.value = u.uPicture!.value ? light.sunset : 0;
    this.night.value = light.lamps;
    // The band's ground is painted CITY_GROUND: tinted so it comes out as the haze, to the dot.
    const ground = new THREE.Color(CITY_GROUND);
    (this.band.material as THREE.MeshBasicMaterial).color.setRGB(
      haze.r / ground.r,
      haze.g / ground.g,
      haze.b / ground.b,
    );
  }

  /** A room with only this sky in it, to make reflections from (without the sun's disc). */
  reflections(make: (room: THREE.Scene) => THREE.WebGLRenderTarget): THREE.WebGLRenderTarget {
    const room = new THREE.Scene();
    const dome = new THREE.Mesh(this.root.geometry, this.dome);
    dome.scale.setScalar(0.3);
    room.add(dome);
    this.dome.uniforms.uDisc!.value = 0;
    try {
      return make(room);
    } finally {
      this.dome.uniforms.uDisc!.value = 1;
      room.remove(dome);
    }
  }
}
