/**
 * Soft shade where things meet: under chairs, along the foot of a wall, in the crook of an
 * arm. It's worked out from how far away each pixel of the finished picture is, at half size,
 * then smoothed and laid over the picture.
 */
import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const DEPTH = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tDepth;
  uniform vec2 uNearFar;
  /** Metres in front of the camera. */
  float away(vec2 uv) {
    float d = textureLod(tDepth, uv, 0.0).x;
    return uNearFar.x * uNearFar.y / (uNearFar.y - d * (uNearFar.y - uNearFar.x));
  }`;

const SHADE = /* glsl */ `
  ${DEPTH}
  uniform vec2 uLens; // half the view's width and height, a metre away
  uniform vec2 uTexel;
  const float REACH = 1.0;
  const int TAPS = 14;
  vec3 at(vec2 uv) { float z = away(uv); return vec3((uv * 2.0 - 1.0) * uLens * z, -z); }
  vec3 flatter(vec3 a, vec3 b) { return abs(a.z) < abs(b.z) ? a : b; }
  void main() {
    vec3 p = at(vUv);
    float z = -p.z;
    if (z > 45.0) { gl_FragColor = vec4(1.0, z, 0.0, 1.0); return; }
    vec2 dx = vec2(uTexel.x, 0.0), dy = vec2(0.0, uTexel.y);
    vec3 n = normalize(cross(
      flatter(at(vUv + dx) - p, p - at(vUv - dx)),
      flatter(at(vUv + dy) - p, p - at(vUv - dy))));
    // A different turn for each pixel of a 4 by 4 block; the smoothing averages the block.
    vec2 cell = mod(floor(gl_FragCoord.xy), 4.0);
    float turn = mod(cell.x * 5.0 + cell.y * 11.0 + cell.x * cell.y * 3.0, 16.0) / 16.0;
    vec2 size = min(REACH / (uLens * z) * 0.5, vec2(0.22));
    float sum = 0.0;
    for (int i = 0; i < TAPS; i++) {
      float k = (float(i) + 0.3 + 0.7 * turn) / float(TAPS);
      float a = 6.2832 * (turn + k * 5.0);
      vec3 v = at(vUv + vec2(cos(a), sin(a)) * size * k) - p;
      float d2 = dot(v, v);
      float near = max(0.0, 1.0 - d2 / (REACH * REACH));
      sum += near * max(0.0, dot(v, n) - 0.03 - 0.004 * z) / (sqrt(d2) + 0.02);
    }
    // Levels off well short of black: even the back of a shelf gets some light.
    float open = 1.0 - 0.7 * (1.0 - exp(-sum * 5.5 / float(TAPS) / 0.7));
    gl_FragColor = vec4(mix(open, 1.0, smoothstep(25.0, 45.0, z)), z, 0.0, 1.0);
  }`;

const LAY = /* glsl */ `
  ${DEPTH}
  uniform sampler2D tPicture;
  uniform sampler2D tShade;
  uniform vec2 uTexel; // of the half-size shade
  uniform float uStrength;
  void main() {
    vec4 picture = texture2D(tPicture, vUv);
    // A glint a hundred times brighter than white comes and goes as you move, and the glow
    // would smear it into a flashing patch.
    picture.rgb = min(picture.rgb, vec3(4.0));
    if (uStrength > 0.0) {
      float z = away(vUv), sum = 0.0, all = 0.0001;
      for (int x = 0; x < 4; x++) for (int y = 0; y < 4; y++) {
        vec2 s = textureLod(tShade, vUv + (vec2(x, y) - 1.5) * uTexel, 0.0).xy;
        float same = max(0.0, 1.0 - abs(s.y - z) / (0.06 + 0.03 * z));
        sum += s.x * same;
        all += same;
      }
      float shade = all > 0.01 ? sum / all : 1.0;
      // Neon and lamps aren't shaded.
      float lum = max(picture.r, max(picture.g, picture.b));
      shade = mix(1.0, shade, uStrength * (1.0 - smoothstep(0.8, 1.6, lum)));
      picture.rgb *= shade;
    }
    gl_FragColor = picture;
  }`;

export class ContactShadows extends Pass {
  /** The scene is drawn into this, with its depth. */
  readonly view: THREE.WebGLRenderTarget;
  strength = 1;
  private readonly shade = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
  });
  private readonly nearFar = { value: new THREE.Vector2() };
  private readonly texel = { value: new THREE.Vector2() };
  private readonly lens = { value: new THREE.Vector2() };
  private readonly power = { value: 1 };
  private readonly shader: FullScreenQuad;
  private readonly layer: FullScreenQuad;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly draw: () => void,
  ) {
    super();
    const depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    this.view = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: 4,
      depthTexture,
    });
    const quad = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
      new FullScreenQuad(
        new THREE.ShaderMaterial({
          vertexShader: VERTEX,
          fragmentShader,
          depthTest: false,
          depthWrite: false,
          uniforms: {
            tDepth: { value: depthTexture },
            uNearFar: this.nearFar,
            uTexel: this.texel,
            ...uniforms,
          },
        }),
      );
    this.shader = quad(SHADE, { uLens: this.lens });
    this.layer = quad(LAY, {
      tPicture: { value: this.view.texture },
      tShade: { value: this.shade.texture },
      uStrength: this.power,
    });
  }

  override setSize(width: number, height: number): void {
    this.view.setSize(width, height);
    const [w, h] = [Math.ceil(width / 2), Math.ceil(height / 2)];
    this.shade.setSize(w, h);
    this.texel.value.set(1 / w, 1 / h);
  }

  override render(renderer: THREE.WebGLRenderer, write: THREE.WebGLRenderTarget): void {
    renderer.setRenderTarget(this.view);
    renderer.clear();
    this.draw();
    const { camera } = this;
    this.nearFar.value.set(camera.near, camera.far);
    const up = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / camera.zoom;
    this.lens.value.set(up * camera.aspect, up);
    this.power.value = this.strength;
    if (this.strength > 0) {
      renderer.setRenderTarget(this.shade);
      this.shader.render(renderer);
    }
    renderer.setRenderTarget(this.renderToScreen ? null : write);
    this.layer.render(renderer);
  }
}
