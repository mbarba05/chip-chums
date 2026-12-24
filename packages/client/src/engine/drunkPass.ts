/**
 * The "drunk" screen effect, drawn over the finished frame:
 *
 * - wonky colors: hues drift around the color wheel and saturation pumps up
 * - a slow wavy warp, like looking through a fishbowl
 * - double vision: a second, offset copy of the scene that drifts in and out
 * - color fringes at the edges, and a darker vignette
 * - napping: the screen fades nearly to black
 *
 * The scene renders into an offscreen target first, then one full-screen
 * triangle runs this shader. When `amount` and `sleep` are both zero the pass
 * is skipped entirely, so sober players pay nothing for it.
 */
import * as THREE from 'three';

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D tScene;
  uniform float uTime;
  uniform float uAmount; // 0 sober → 1 very drunk
  uniform float uSleep;  // 0 awake → 1 eyes shut
  uniform float uAspect;
  varying vec2 vUv;

  vec3 hueShift(vec3 c, float a) {
    // Rotate around the grey axis (Rodrigues' formula).
    const vec3 k = vec3(0.57735);
    float ca = cos(a);
    return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
  }

  void main() {
    float a = uAmount;
    vec2 uv = vUv;
    // Wavy warp
    uv.x += sin(uv.y * 7.0 + uTime * 1.3) * 0.010 * a;
    uv.y += cos(uv.x * 6.0 + uTime * 1.1) * 0.010 * a;
    // Breathe in and out from the center
    uv = (uv - 0.5) * (1.0 - 0.03 * a * sin(uTime * 0.8)) + 0.5;

    // Double vision: a second copy drifting sideways
    vec2 ghost = vec2(sin(uTime * 0.7), cos(uTime * 0.5) * 0.4) * 0.022 * a;
    // Color fringes
    vec2 fringe = (uv - 0.5) * 0.012 * a;
    vec3 col;
    col.r = texture2D(tScene, uv + fringe).r;
    col.g = texture2D(tScene, uv).g;
    col.b = texture2D(tScene, uv - fringe).b;
    vec3 second = texture2D(tScene, uv + ghost).rgb;
    col = mix(col, second, 0.42 * smoothstep(0.15, 0.6, a));

    // Wonky colors
    col = hueShift(col, sin(uTime * 0.45) * 1.4 * a);
    float grey = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(vec3(grey), col, 1.0 + 0.6 * a);

    // Vignette, then nap darkness
    vec2 d = (vUv - 0.5) * vec2(uAspect, 1.0);
    col *= 1.0 - smoothstep(0.35, 1.0, length(d)) * (0.35 * a + 0.6 * uSleep);
    col *= 1.0 - 0.85 * uSleep;
    gl_FragColor = vec4(max(col, 0.0), 1.0);
    #include <colorspace_fragment>
  }
`;

export class DrunkPass {
  /** 0 sober → 1 very drunk. */
  amount = 0;
  /** 0 awake → 1 asleep. */
  sleep = 0;
  private readonly target: THREE.WebGLRenderTarget;
  private readonly material: THREE.ShaderMaterial;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        tScene: { value: this.target.texture },
        uTime: { value: 0 },
        uAmount: { value: 0 },
        uSleep: { value: 0 },
        uAspect: { value: 1 },
      },
      depthTest: false,
      depthWrite: false,
    });
    // One triangle that covers the whole screen.
    const tri = new THREE.BufferGeometry();
    tri.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
    );
    const mesh = new THREE.Mesh(tri, this.material);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  get active(): boolean {
    return this.amount > 0.005 || this.sleep > 0.005;
  }

  /**
   * Draw a frame. `draw` renders the scene to whatever target is current;
   * when the effect is on, that's our offscreen target. (Or it draws the scene
   * somewhere of its own, and returns that picture.)
   */
  render(draw: () => THREE.Texture | void, time: number): void {
    if (!this.active) {
      draw();
      return;
    }
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    if (this.target.width !== size.x || this.target.height !== size.y) {
      this.target.setSize(size.x, size.y);
    }
    this.renderer.setRenderTarget(this.target);
    const picture = draw();
    this.renderer.setRenderTarget(null);
    const u = this.material.uniforms;
    u.tScene!.value = picture ?? this.target.texture;
    u.uTime!.value = time;
    u.uAmount!.value = this.amount;
    u.uSleep!.value = this.sleep;
    u.uAspect!.value = size.x / Math.max(1, size.y);
    this.renderer.render(this.scene, this.camera);
  }
}
