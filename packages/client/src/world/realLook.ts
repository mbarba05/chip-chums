/**
 * A more realistic look for the town: photo textures, glossy cars, real trees, a
 * sunset after rain with long shadows, and glowing neon.
 *
 * It's a second set of clothes for the same scene. Each cartoon material out
 * of doors gets a stand-in, and the switch swaps them (and the lights, sky and extra
 * models) over, so both looks can be compared from the same spot. Nothing here
 * changes where you can walk. Indoors: carpet, damask, polished wood and
 * brass. The animals get fur, knitted clothes and bright eyes (style/critter.ts).
 */
import {
  CASINO_FLOOR,
  ROAD,
  SHOP_DEPTH,
  SHOP_INTERIORS,
  STOREFRONTS,
  STOREFRONT_WIDTH,
  STOREFRONT_Z,
  STREET_LAMPS,
  shopHeight,
  storefrontAt,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ContactShadows } from '../engine/contactShadows';
import {
  DETAIL,
  loadGraphics,
  Sharpness,
  pixelRatio,
  saveGraphics,
  type Detail,
  type Graphics,
} from '../engine/graphicsLogic';
import {
  finishOf,
  realOf,
  setReal,
  type DisplayCar,
  type Finish,
  type Plant,
  type PlantSpot,
} from '../style/finish';
import { FUR_REACH, coatFor, critterMaterial, setCoats } from '../style/critter';
import { mergeStatic } from '../style/merge';
import { OPEN_FRONTS, buildFacades } from './facades';
import { buildStreetWear } from './streetWear';
import { buildLandmarks, clock, water } from './landmarks';
import { buildShopFittings, showMirrors } from './shopFittings';
import { buildSconces } from './sconces';
import {
  assetUrl,
  glowing,
  loadTextures,
  allTextures,
  plain,
  surface,
} from '../style/realMaterials';
import { PALETTE, canvasTexture, noOutline, setSoftShading } from '../style/toon';
import { buildCarMesh } from './carFleet';
import type { CasinoScene } from './casino';
import type { SkyShow } from './skyShow';
import { HIDDEN_LAYER, dressCar } from './realCars';
import { buildHedges, buildPalms, buildStreetPalms, buildTrees } from './realPlants';

/** What the cartoon look's plain colors are made of, where nothing says otherwise. */
const MADE_OF: Record<string, Finish> = {
  '#2e2a3a': 'road',
  '#b9b4cc': 'concrete',
  '#a29eb4': 'concrete', // driveways
  '#a9a4bd': 'concrete', // the post office's paving
  '#7d7896': 'sidewalk',
  '#22382c': 'grass',
  '#2c6b40': 'grass',
  '#3f7a46': 'grass',
  '#5fae4a': 'grass',
  '#7a5a3a': 'dirt',
  '#8a5a3a': 'dirt',
  '#6b4426': 'dirt',
  '#c9a26b': 'dirt',
  '#c9b98f': 'dirt', // the park's paths
  '#a89a86': 'dirt', // gravel
  '#8a3b2a': 'brick', // chimneys
  '#b5523b': 'brick', // the post office
  '#b8323a': 'siding', // the barn
};

interface Light {
  sun: THREE.Color;
  sunPower: number;
  sky: THREE.Color;
  ground: THREE.Color;
  skyPower: number;
}

/** Animals come and go, so they're dressed as they turn up (see dressAnimals). */
const isAnimal = (o: THREE.Object3D) => o.userData.animal === true;
/** Animals' smallest pieces aren't drawn further off than this (m). */
const SMALL_REACH = 17;
interface Animal {
  swaps: Map<THREE.Mesh, THREE.Material>;
  coats: THREE.Mesh[];
  /** Too small to see from far off (laces, lips), and whether they're left out now. */
  small: THREE.Mesh[];
  far: boolean;
}

/** What polished things indoors reflect: warm lamps overhead in a dim purple room. */
function casinoReflections(renderer: THREE.WebGLRenderer): THREE.Texture {
  const room = new THREE.Scene();
  const glow = (color: string, strength: number, w: number, h: number, d: number) => {
    const m = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    m.color.set(color).multiplyScalar(strength);
    const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    room.add(box);
    return box;
  };
  glow('#4a2f52', 0.5, 20, 8, 20);
  glow('#5a2a3c', 0.35, 19.8, 0.1, 19.8).position.y = -3.8;
  for (const x of [-6, 0, 6])
    for (const z of [-6, 0, 6]) glow('#ffd08a', 14, 1.1, 0.4, 1.1).position.set(x, 3.2, z);
  glow('#ff5fb0', 3, 19, 0.2, 0.2).position.set(0, 2.6, -9.7);
  glow('#ffd84d', 2, 0.2, 0.2, 19).position.set(9.7, 2.6, 0);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const { texture } = pmrem.fromScene(room, 0.03);
  pmrem.dispose();
  room.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.dispose();
    (o.material as THREE.Material).dispose();
  });
  return texture;
}

const nextFrame = () => new Promise((done) => requestAnimationFrame(done));

const hex = (m: THREE.MeshToonMaterial | THREE.MeshBasicMaterial) => `#${m.color.getHexString()}`;

export class RealLook {
  /** Is the realistic look showing? */
  on = false;
  /** What was asked for (it may still be getting ready). */
  chosen: Graphics = 'cartoon';
  onChange: (() => void) | null = null;
  private lastReal: Exclude<Graphics, 'cartoon'> = 'high';
  private detail: Detail = DETAIL.high;
  private readonly ready = new Set<Graphics>();
  private preparing: Promise<void> | null = null;
  private readonly lampLights: THREE.SpotLight[] = [];
  /** Light on the shop fronts, from their own signs. */
  private wash: THREE.MeshBasicMaterial | null = null;
  /** Every animal about, and what's been swapped on it. */
  private readonly animals = new Map<THREE.Object3D, Animal>();
  private frame = 0;
  private readonly sharpness = new Sharpness();
  private readonly halos: THREE.Sprite[] = [];
  /** Windows of the towers downtown: lit up at night. */
  private readonly windows: THREE.MeshStandardMaterial[] = [];
  /** The neon out front, which daylight drowns out. */
  private readonly neon: THREE.PointLight[] = [];
  /** The car you're driving, for its headlights. */
  headlights: { x: number; y: number; z: number; rotY: number } | null = null;
  private glow: UnrealBloomPass | null = null;
  /** The lamps indoors, and the lights that go round them (see moveRoomLights). */
  private readonly lamps: THREE.PointLight[] = [];
  /** Lamps in rooms of their own (a player's home), lighting nothing in the old look. */
  readonly roomsLamps: THREE.PointLight[] = [];
  private readonly roomLights: THREE.SpotLight[] = [];
  private readonly fittings: THREE.Object3D[] = [];
  private openFronts: THREE.Object3D | null = null;
  /** 0 somewhere bright (the food court, a shop) → 1 under the casino's chandeliers. */
  private mood = 1;
  /** Stand-ins indoors: they reflect the casino, not the sunset. */
  private readonly indoors = new Set<THREE.MeshStandardMaterial>();
  private readonly canopyLights: Array<{ light: THREE.PointLight; was: number }> = [];
  private readonly dressed = new Set<THREE.Mesh>();
  private readonly swaps: Array<{
    mesh: THREE.Mesh;
    old: THREE.Material | THREE.Material[];
    real: THREE.Material | THREE.Material[];
  }> = [];
  /** Cartoon things with a new model in their place. */
  private readonly hidden: THREE.Object3D[] = [];
  /** Things only this look has. */
  private readonly extras: THREE.Object3D[] = [];
  private composer: EffectComposer | null = null;
  private contact: ContactShadows | null = null;
  private readonly size = new THREE.Vector2();
  /** What shiny things out of doors reflect: the sky, made again every so often as it changes. */
  private environment: THREE.WebGLRenderTarget | null = null;
  private pmrem: THREE.PMREMGenerator | null = null;
  private reflected = { at: -Infinity, looked: '' };
  private readonly before: {
    background: THREE.Scene['background'];
    fog: THREE.Fog;
    shadowBias: number;
    light: Light;
  };
  private readonly sunAtFirst: THREE.Vector3;
  /** 0 indoors → 1 out in the sunset. */
  private outdoors = 0;
  /** 1 in one of the shops on Main Street, which have their lights on whatever the hour. */
  private shopping = 0;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly casino: CasinoScene,
    private readonly sky: SkyShow,
  ) {
    const { sun, skyGlow } = casino;
    this.sunAtFirst = sun.position.clone().sub(sun.target.position);
    this.before = {
      background: scene.background,
      fog: scene.fog as THREE.Fog,
      shadowBias: sun.shadow.bias,
      light: {
        sun: sun.color.clone(),
        sunPower: sun.intensity,
        sky: skyGlow.color.clone(),
        ground: skyGlow.groundColor.clone(),
        skyPower: skyGlow.intensity,
      },
    };
    this.prepare();
  }

  /**
   * Go for the graphics you last chose. Call once the wall fader knows the walls: it has to
   * see their cartoon materials, to find both sets.
   */
  start(): void {
    void this.choose(loadGraphics());
  }

  /**
   * Change the graphics. The realistic look takes the graphics card a while to get ready the
   * first time (several seconds on a new computer), so what you had stays on until it is.
   */
  async choose(graphics: Graphics): Promise<void> {
    this.chosen = graphics;
    saveGraphics(graphics);
    this.onChange?.();
    if (graphics !== 'cartoon') {
      this.lastReal = graphics;
      if (!this.ready.has(graphics)) {
        try {
          await (this.preparing ??= this.load());
        } catch (e) {
          // Offline, say. Stay with the old look; choosing the new one again tries again.
          console.warn('The new look did not load', e);
          this.preparing = null;
          if (this.chosen === graphics) this.chosen = 'cartoon';
          this.onChange?.();
          return;
        }
        if (this.chosen === graphics) await this.warmUp(graphics);
      }
      // Changed your mind meanwhile?
      if (this.chosen !== graphics) return;
    }
    this.sharpness.reset();
    this.sharpen();
    if (graphics !== 'cartoon') this.setDetail(DETAIL[graphics]);
    this.set(graphics !== 'cartoon');
    this.onChange?.();
  }

  /** On low, count a frame that took `ms`: draws fewer pixels if that keeps the game moving. */
  pace(ms: number): void {
    if (this.on && this.chosen === 'low' && this.sharpness.add(ms)) this.sharpen();
  }

  private sharpen(): void {
    const ratio = pixelRatio(this.chosen, window.devicePixelRatio);
    this.renderer.setPixelRatio(ratio * this.sharpness.scale);
  }

  /** Between the old look and the new one (as you last had it). */
  toggle(): void {
    void this.choose(this.chosen === 'cartoon' ? this.lastReal : 'cartoon');
  }

  /** Chosen, but still being made ready. */
  get waiting(): boolean {
    return this.chosen !== 'cartoon' && !this.ready.has(this.chosen);
  }

  /** How small, for how far off it is, a thing can be and still be drawn (see Visibility). */
  get speck(): number {
    return this.on ? this.detail.speck : 0;
  }

  private setDetail(detail: Detail): void {
    this.detail = detail;
    this.roomLights.forEach((l, i) => (l.visible = i < detail.roomLamps));
    this.lampLights.forEach((l, i) => (l.visible = i < detail.streetLamps));
    this.pipeline();
    this.glow!.enabled = detail.glow;
    const contact = this.contact!;
    contact.strength = detail.contactShadows ? 1 : 0;
    if (contact.view.samples !== detail.samples) {
      contact.view.samples = detail.samples;
      contact.view.dispose();
    }
    const { shadow } = this.casino.sun;
    if (shadow.mapSize.x !== detail.shadowSize) {
      shadow.mapSize.setScalar(detail.shadowSize);
      shadow.map?.dispose();
      shadow.map = null;
    }
  }

  private set(on: boolean): void {
    this.on = on;
    // The old look has its shadows at full size.
    if (!on) this.setDetail({ ...this.detail, shadowSize: DETAIL.high.shadowSize });
    // The canopy's lamp is tuned for the cartoon look; here it would bleach whoever's under it.
    for (const l of this.canopyLights) l.light.intensity = on ? l.was * 0.35 : l.was;
    // `moveRoomLights` stands in for the indoor lamps.
    for (const l of this.lamps) l.layers.set(on ? HIDDEN_LAYER : 0);
    for (const s of this.swaps) s.mesh.material = on ? s.real : s.old;
    for (const o of this.hidden) o.layers.set(on ? HIDDEN_LAYER : 0);
    for (const o of this.extras) o.visible = on;
    // The glow pass gives the lamps their halos; the painted ones on top were too much.
    for (const s of this.halos) s.material.opacity = on ? 0.16 : 1;
    // The low sun grazes round things, which would speckle themselves with shadow.
    const { shadow } = this.casino.sun;
    shadow.bias = on ? 0 : this.before.shadowBias;
    shadow.normalBias = on ? 0.12 : 0;
    setSoftShading(on);
    setCoats(this.detail.fur);
    if (on) this.dressAnimals();
    else for (const root of [...this.animals.keys()]) this.undress(root);
    this.renderer.toneMapping = on ? THREE.NeutralToneMapping : THREE.NoToneMapping;
    this.scene.fog = on ? new THREE.Fog(this.sky.light.haze, 45, 150) : this.before.fog;
    this.scene.environment = on ? (this.environment?.texture ?? null) : null;
    this.scene.environmentIntensity = 0.75;
    this.casino.outside?.haloStrength(on ? 0.16 : 1);
    this.light(this.outdoors);
  }

  /** Fetch the textures and the sky, a little work at a time so the menu keeps moving. */
  private async load(): Promise<void> {
    const [sky] = await Promise.all([
      new THREE.TextureLoader().loadAsync(assetUrl('sky')),
      loadTextures(),
    ]);
    for (const t of allTextures()) {
      await nextFrame();
      this.renderer.initTexture(t);
    }
    sky.colorSpace = THREE.SRGBColorSpace;
    await nextFrame();
    const room = casinoReflections(this.renderer);
    for (const m of this.indoors) m.envMap = room;
    await nextFrame();
    this.sky.heavens.picture = sky;
    this.reflectSky();
  }

  /** Make the reflections again from the sky as it is now. Always the same size, or every material would need rebuilding. */
  private reflectSky(): void {
    const pmrem = (this.pmrem ??= new THREE.PMREMGenerator(this.renderer));
    const was = this.environment;
    this.environment = this.sky.heavens.reflections((room) =>
      pmrem.fromScene(room, 0, 0.1, 100, { size: 128 }),
    );
    if (this.on) this.scene.environment = this.environment.texture;
    was?.dispose();
  }

  /** The sky moves slowly, so its reflections only need making again now and then. */
  private keepReflecting(): void {
    const now = performance.now();
    const every = this.chosen === 'low' ? 20_000 : 6_000;
    if (now - this.reflected.at < every || this.outdoors < 0.01) return;
    const { zenith, horizon, sunset } = this.sky.light;
    const looked = [zenith.r, zenith.b, horizon.r, horizon.b, sunset]
      .map((n) => n.toFixed(2))
      .join();
    if (looked === this.reflected.looked) return;
    this.reflected = { at: now, looked };
    this.reflectSky();
  }

  /** The light at `k` of the way from indoors (as it always was) to out under the sky. */
  private light(k: number): void {
    const { sun, skyGlow } = this.casino;
    const was = this.before.light;
    const now = this.sky.light;
    const flash = this.sky.flash * k;
    // The casino is dim between its pools of lamplight; the old look is bright all over.
    const fill = this.on ? THREE.MathUtils.lerp(0.88, 0.3, this.mood) : 1;
    const sky = this.on ? THREE.MathUtils.lerp(0.88, 0.42, this.mood) : 1;
    // (The old look's paint is brighter, and takes less light.)
    const sunny = this.on ? now.sunPower : 0.1 + now.sunPower * 0.42;
    const glow = this.on ? now.skyPower : 0.15 + now.skyPower * 1.15;
    sun.color.copy(was.sun).lerp(now.sun, k);
    sun.intensity = THREE.MathUtils.lerp(was.sunPower * fill, sunny, k);
    skyGlow.color.copy(was.sky).lerp(now.sky, k);
    skyGlow.groundColor
      .copy(was.ground)
      .lerp(new THREE.Color('#5a3a48'), this.on ? this.mood * 0.7 : 0)
      .lerp(now.ground, k);
    skyGlow.intensity = THREE.MathUtils.lerp(was.skyPower * sky, glow, k) + flash * 1.6;
    // In a shop at night it's the ceiling lights you see by, not the moon.
    const dim = Math.max(0, was.skyPower * 1.05 - skyGlow.intensity) * this.shopping;
    if (dim > 0) {
      skyGlow.intensity += dim;
      skyGlow.color.lerp(this.bulbs, 0.8 * this.shopping);
      skyGlow.groundColor.lerp(this.bounce, 0.8 * this.shopping);
    }
    this.casino.aimSun(k > 0.5 ? now.toward : this.sunAtFirst);
    // The old look's rooms fade into purple; out of doors everything fades into the sky.
    const fog = this.scene.fog as THREE.Fog;
    fog.color.copy(now.haze);
    if (!this.on) fog.color.lerp(this.dusk, 1 - k);
    this.casino.outside?.lampsLit(now.lamps);
    for (const m of this.windows) m.emissiveIntensity = 0.06 + 0.8 * now.lamps;
    if (this.wash) this.wash.opacity = now.lamps;
    for (const l of this.neon) l.intensity = 26 * (0.25 + 0.75 * now.lamps);
    if (this.on)
      for (const c of this.canopyLights) c.light.intensity = c.was * (0.15 + 0.2 * now.lamps);
  }
  private readonly dusk = new THREE.Color('#1a1026');
  private readonly bulbs = new THREE.Color('#fff1dc');
  private readonly bounce = new THREE.Color('#8d7f74');

  update(dt: number, outside: boolean, camera: THREE.Vector3, you: { x: number; z: number }): void {
    this.outdoors += ((outside ? 1 : 0) - this.outdoors) * (1 - Math.exp(-dt * 5));
    const shop = SHOP_INTERIORS.find(
      ({ x }) =>
        Math.abs(you.x - x) < STOREFRONT_WIDTH / 2 &&
        you.z > STOREFRONT_Z &&
        you.z < STOREFRONT_Z + SHOP_DEPTH,
    );
    this.shopping += ((shop ? 1 : 0) - this.shopping) * (1 - Math.exp(-dt * 5));
    this.light(this.outdoors);
    const time = performance.now() / 1000;
    this.sky.draw(time, (this.scene.fog as THREE.Fog).color);
    if (!this.on) return;
    clock.value = time; // (the water's)
    this.keepReflecting();
    this.moveLamps(you);
    showMirrors(this.fittings, this.detail === DETAIL.high ? (shop?.kind ?? null) : null);
    if (this.openFronts)
      this.openFronts.visible = !(you.z > STOREFRONT_Z && you.z < STOREFRONT_Z + SHOP_DEPTH);
    this.moveRoomLights(camera, dt);
    // Changing floors turns the canopy's lamp off, and the number of lights mustn't change.
    for (const l of this.canopyLights) l.light.visible = true;
  }

  /** Draw the frame as a picture for another effect to work on, rather than to the screen. */
  picture(): THREE.Texture {
    const { renderer } = this;
    const space = renderer.outputColorSpace;
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // the other effect converts it
    this.render(false);
    renderer.outputColorSpace = space;
    return this.composer!.readBuffer.texture;
  }

  render(toScreen = true): void {
    const { renderer } = this;
    const composer = this.pipeline();
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    if (!size.equals(this.size)) {
      this.size.copy(size);
      composer.setSize(size.x, size.y);
    }
    // Indoors only neon and lamps glow, not whoever's sitting under one.
    // Nor, by day, everything white in the sun: signs and road paint would be a blur.
    const open = THREE.MathUtils.lerp(2.6, 1, this.sky.light.lamps);
    if (this.glow) this.glow.threshold = THREE.MathUtils.lerp(1.7, open, this.outdoors);
    composer.renderToScreen = toScreen;
    composer.render();
  }

  private draw(): void {
    const { shadowMap } = this.renderer;
    shadowMap.autoUpdate = this.detail.shadowEvery === 1;
    if (this.frame++ % this.detail.shadowEvery === 0) shadowMap.needsUpdate = true;
    if (this.frame % 15 === 1) this.dressAnimals();
    this.showCoats();
    this.renderer.render(this.scene, this.camera);
    shadowMap.autoUpdate = true; // as the old look has it
  }

  /** Dress any animal that's turned up (or put something on), and forget those who've gone. */
  private dressAnimals(): void {
    const here = new Set<THREE.Object3D>();
    const look = (o: THREE.Object3D) => {
      if (isAnimal(o)) here.add(o);
      else for (const child of o.children) look(child);
    };
    look(this.scene);
    for (const root of [...this.animals.keys()]) if (!here.has(root)) this.undress(root);
    for (const root of here) {
      let animal = this.animals.get(root);
      if (!animal)
        this.animals.set(root, (animal = { swaps: new Map(), coats: [], small: [], far: false }));
      const { swaps, coats, small, far } = animal;
      const found: THREE.Mesh[] = [];
      root.traverse((o) => {
        if (o instanceof THREE.Mesh && !Array.isArray(o.material) && !swaps.has(o)) found.push(o);
      });
      for (const mesh of found) {
        if (mesh.userData.small && !small.includes(mesh)) {
          small.push(mesh);
          if (far) mesh.layers.disableAll();
        }
        const old = mesh.material as THREE.Material;
        const real = critterMaterial(old);
        if (!real) continue;
        const coat = coatFor(mesh);
        if (coat) {
          coat.visible = false;
          coat.matrixAutoUpdate = false; // (just where the part is)
          mesh.add(coat);
          coat.updateMatrixWorld(true); // (everything else is in its place already)
          coats.push(coat);
        }
        swaps.set(mesh, old);
        mesh.material = real;
      }
    }
  }

  private undress(root: THREE.Object3D): void {
    const { swaps, coats, small } = this.animals.get(root)!;
    for (const mesh of small) mesh.layers.enable(0);
    for (const [mesh, old] of swaps) mesh.material = old;
    for (const coat of coats) {
      coat.removeFromParent();
      coat.geometry.dispose();
    }
    this.animals.delete(root);
  }

  /** Only animals near enough to see it on have their coats drawn. */
  private showCoats(): void {
    const at = new THREE.Vector3();
    for (const [root, animal] of this.animals) {
      const away = at.setFromMatrixPosition(root.matrixWorld).distanceTo(this.camera.position);
      const near = this.detail.fur && away < FUR_REACH + 1;
      for (const coat of animal.coats) coat.visible = near;
      const far = away > SMALL_REACH;
      if (far === animal.far) continue;
      animal.far = far;
      // (Not `visible`: faces switch that themselves.)
      for (const mesh of animal.small) mesh.layers.set(far ? 1 : 0);
    }
  }

  private pipeline(): EffectComposer {
    if (!this.composer) {
      const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
      this.composer = new EffectComposer(this.renderer, target);
      this.composer.setPixelRatio(1);
      this.contact = new ContactShadows(this.camera, () => this.draw());
      this.composer.addPass(this.contact);
      this.glow = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.32, 0.55, 1);
      this.composer.addPass(this.glow);
      this.composer.addPass(new OutputPass());
    }
    return this.composer;
  }

  // ---------------------------------------------------------------- getting the block ready

  private prepare(): void {
    const { root } = this.casino;
    root.updateMatrixWorld(true);
    const named = (name: string) => root.getObjectByName(name);
    for (const name of [
      'front-wall',
      'front-wall-upper',
      'canopy',
      'valet',
      'street',
      'speedway',
      'downs-ground',
    ])
      this.dress(named(name));
    named('canopy')?.traverse((o) => {
      if (o instanceof THREE.PointLight) this.canopyLights.push({ light: o, was: o.intensity });
    });
    this.dress(named('balcony'));
    // The rooms, and the building's other outside walls.
    this.dress(root, true);
    const rooms: THREE.Object3D[] = [];
    root.traverse((o) => {
      if (/^(floor|shop)-/.test(o.name)) rooms.push(o);
    });
    const seen = new Set<THREE.Object3D>(this.canopyLights.map((l) => l.light));
    for (const room of rooms)
      room.traverse((o) => {
        if (!(o instanceof THREE.PointLight) || seen.has(o)) return;
        seen.add(o);

        this.lamps.push(o);
      });
    const lower = named('front-wall');
    const upper = named('front-wall-upper');
    if (lower) this.extra(this.pilasters(8.4, 0), lower);
    if (upper) this.extra(this.pilasters(3.2, 0, [14]), upper);

    this.casino.root.traverse((o) => {
      if (o instanceof THREE.Sprite && o.name === 'halo') this.halos.push(o);
    });
    const plants: PlantSpot[] = [];
    const cars: Array<DisplayCar & { matrix: THREE.Matrix4 }> = [];
    const street = named('street');
    for (const piece of [street, named('valet'), named('speedway'), named('downs-venue')])
      piece?.traverse((o) => {
        // One of a merged piece's plants, or one standing on its own.
        plants.push(...((o.userData.plants as PlantSpot[] | undefined) ?? []));
        cars.push(...((o.userData.cars as typeof cars | undefined) ?? []));
        const p = o.userData.plant as Plant | undefined;
        if (p)
          plants.push({ kind: p.kind, x: o.position.x, y: o.position.y - p.up, z: o.position.z });
      });
    const of = (kind: Plant['kind']) => plants.filter((p) => p.kind === kind);
    const potted: PlantSpot[] = [];
    root.traverse((o) => {
      const p = o.userData.plant as Plant | undefined;
      if (p?.kind !== 'potted') return;
      const { x, y, z } = o.getWorldPosition(new THREE.Vector3());
      potted.push({ kind: 'potted', x, y: y - p.up, z });
    });
    this.extra(buildHedges(potted), root);
    const roomLight = new THREE.Group();
    for (let i = 0; i < DETAIL.high.roomLamps; i++) {
      const light = new THREE.SpotLight('#ffffff', 0, 15, 1, 1, 1.2);
      this.roomLights.push(light);
      roomLight.add(light, light.target);
    }
    this.extra(roomLight, root);
    if (street) {
      this.extra(buildPalms(of('palm')), street);
      this.extra(buildStreetPalms(of('streetPalm')), street);
      this.extra(buildTrees(of('tree')), street);
      this.extra(buildHedges(of('bush')), street);
      this.extra(this.displayCars(cars), street);
      this.extra(this.streetPaint(), street);
      this.extra(this.shopTrim(), street);
      const wear = buildStreetWear();
      this.wash = wear.wash;
      this.extra(wear.root, street);
      const facades = buildFacades();
      this.openFronts = facades.getObjectByName(OPEN_FRONTS) ?? null;
      this.extra(facades, street);
      this.extra(buildLandmarks(), street);
      this.extra(this.lampLight(), street);
    }
    for (const shop of SHOP_INTERIORS) {
      const fittings = buildShopFittings(shop);
      this.fittings.push(fittings);
      this.extra(fittings, named(`shop-${shop.kind}`) ?? root);
    }
    this.extra(buildSconces(root, CASINO_FLOOR), root);
  }

  private extra(o: THREE.Object3D, parent: THREE.Object3D): void {
    o.visible = false;
    parent.add(o);
    this.extras.push(o);
  }

  /** Find stand-ins for everything in a piece of the block. */
  private dress(piece: THREE.Object3D | undefined, indoors = false): void {
    if (!piece || isAnimal(piece)) return;
    if (piece instanceof THREE.Mesh) this.dressMesh(piece as THREE.Mesh, indoors);
    const inside = indoors || piece.name.startsWith('shop-');
    for (const child of piece.children) this.dress(child, inside);
  }

  private dressMesh(mesh: THREE.Mesh, indoors: boolean): void {
    if (this.dressed.has(mesh)) return;
    this.dressed.add(mesh);
    const old = mesh.material;
    const list = Array.isArray(old) ? old : [old];
    if (list.some((m) => finishOf(m) === 'hidden')) {
      this.hidden.push(mesh);
      return;
    }
    if (list.some((m) => m.userData.live)) return;
    const real = list.map((m) => this.standIn(m, indoors) ?? m);
    if (real.every((m, i) => m === list[i])) return;
    this.swaps.push({ mesh, old, real: Array.isArray(old) ? real : real[0]! });
  }

  private standIn(m: THREE.Material, indoors: boolean): THREE.Material | undefined {
    const known = realOf(m);
    if (known) return known;
    const made = indoors && !finishOf(m) ? this.furnish(m) : this.makeStandIn(m);
    if (indoors && made instanceof THREE.MeshStandardMaterial) this.indoors.add(made);
    if (made) setReal(m, made);
    return made;
  }

  /** What untagged things indoors are made of, going by their color. */
  private furnish(m: THREE.Material): THREE.Material | undefined {
    // Signs, screens, bulbs, and things that glow or are see-through, stay as they are.
    if (!(m instanceof THREE.MeshToonMaterial)) return undefined;
    if (m.map || m.transparent || m.emissive.getHex() !== 0) return undefined;
    const color = m.color.clone();
    const { side } = m;
    let made: THREE.MeshStandardMaterial;
    switch (hex(m)) {
      case PALETTE.gold:
      case PALETTE.goldDeep:
        made = plain('#f0b850', 0.32, 0.85, { envMapIntensity: 1.6 });
        break;
      case '#e0a030': // the feet of chairs
        made = plain('#b8822f', 0.5, 0.8);
        break;
      case '#c9ccd8': // chrome
      case '#c9c9d6':
      case '#b9bfcc':
        made = plain('#d5d8de', 0.22, 1);
        break;
      case PALETTE.wood:
      case PALETTE.woodDark:
      case '#8a5a3c':
      case '#4a2a1c':
        made = surface('wood', {
          tile: 1.4,
          local: true,
          blotches: 0,
          rough: 0.7,
          tint: color.lerp(new THREE.Color('#8a6a55'), 0.25).multiplyScalar(4.5),
        });
        break;
      case PALETTE.velvet:
      case '#d9344a': // chairs, stools and couches
        made = surface('leather', {
          tile: 0.5,
          local: true,
          bare: true,
          blotches: 0,
          rough: 0.8,
          tint: color.multiplyScalar(0.7),
        });
        break;
      default:
        made = plain(color, 0.7);
    }
    made.side = side;
    return made;
  }

  private makeStandIn(m: THREE.Material): THREE.Material | undefined {
    if (finishOf(m) === 'window' && m instanceof THREE.MeshBasicMaterial) {
      const glass = plain('#8d8d94', 0.12, 0.1, {
        map: m.map,
        emissive: '#ffffff',
        emissiveMap: m.map,
        emissiveIntensity: 0.55,
        envMapIntensity: 1.5,
      });
      this.windows.push(glass);
      return glass;
    }
    if (m instanceof THREE.MeshBasicMaterial) {
      // Neon, lamps and lit signs shine. (The marquee's bulbs change color as they chase.)
      if (m.transparent && !m.map) return undefined;
      if (m.blending !== THREE.NormalBlending || hex(m) === '#fff6c8') return undefined;
      // Lit shop windows glow softly, not like neon.
      if (finishOf(m) === 'paint' || hex(m) === '#ffe7a0' || hex(m) === '#2a1610') {
        const soft = m.clone();
        soft.color.multiplyScalar(0.8);
        return soft;
      }
      const lit = m.clone();
      lit.color.multiplyScalar(m.map ? 1.12 : 2.6);
      return lit;
    }
    if (!(m instanceof THREE.MeshToonMaterial)) return undefined;
    const color = m.color.clone();
    switch (finishOf(m) ?? (m.map ? undefined : MADE_OF[hex(m)])) {
      case 'road':
      case 'linedRoad':
        return surface('asphalt', {
          tile: 3.2,
          wet: 1,
          blotches: 0.35,
          tint: color.setScalar(1.15),
          paint: finishOf(m) === 'linedRoad' ? m.map : null,
        });
      case 'dirt': {
        const { l } = color.getHSL({ h: 0, s: 0, l: 0 });
        return surface('dirt', {
          tile: 2.6,
          blotches: 0.4,
          wet: 0.3,
          tint: color.setScalar(THREE.MathUtils.clamp(l * 2.4, 0.6, 1.1)),
        });
      }
      case 'carpet':
        return surface('carpet', {
          tile: 0.8,
          blotches: 0.12,
          bump: 1.4,
          ...(m.map ? { print: m.map } : { bare: true }),
          tint: color.multiplyScalar(0.85),
        });
      case 'wallpaper':
        return surface('damask', {
          tile: 1.1,
          print: m.map,
          blotches: 0.08,
          bump: 1.3,
          rough: 0.8,
          tint: color.multiplyScalar(0.9),
        });
      case 'tile':
        return plain('#b9b2aa', 0.22, 0, { map: m.map });
      case 'cloth':
        return surface('carpet', {
          tile: 0.35,
          local: true,
          blotches: 0.05,
          bump: 0.35,
          ...(m.map ? { print: m.map } : { bare: true }),
          tint: color.multiplyScalar(0.85),
        });
      case 'siding':
        return surface('siding', {
          tile: 1.5,
          blotches: 0.12,
          tint: color.lerp(new THREE.Color('#b9b2a8'), 0.35).multiplyScalar(1.9),
        });
      case 'roof':
        return surface('roof', {
          tile: 3,
          blotches: 0.25,
          tint: color.lerp(new THREE.Color('#77757c'), 0.45).multiplyScalar(2.6),
        });
      case 'sidewalk':
        return surface('sidewalk', {
          tile: 3.6,
          blotches: 0.25,
          wet: 0.35,
          tint: color.set('#d9d5da'),
        });
      case 'concrete':
        return surface('stucco', {
          tile: 5,
          blotches: 0.3,
          wet: 0.25,
          bump: 0.6,
          tint: color.set('#a09ca0'),
        });
      case 'felt':
        return surface('stucco', {
          tile: 1.6,
          blotches: 0.3,
          wet: 0.2,
          bump: 1.6,
          tint: color.lerp(new THREE.Color('#4f6076'), 0.85),
        });
      case 'metal':
        return plain(color, 0.42, 0.55, { envMapIntensity: 1.2 });
      case 'water':
        return water(color.multiplyScalar(0.5).getStyle(), 0.07);
      case 'sand':
        return surface('dirt', {
          tile: 3,
          blotches: 0.2,
          tint: color.setRGB(1.05, 1.2, 1.25),
        });
      case 'leaves':
        return surface('grass', {
          tile: 1.7,
          local: true,
          blotches: 0.2,
          tint: color.setRGB(2.2, 2.2, 1.9),
        });
      case 'grass':
        return surface('grass', { tile: 3, blotches: 0.4, tint: color.setRGB(0.5, 0.85, 0.42) });
      case 'stucco':
        return surface('stucco', {
          tile: 2.4,
          blotches: 0.14,
          tint: m.map ? color.set('#9a7cb4') : color.lerp(new THREE.Color('#d8cfc2'), 0.35),
        });
      case 'brick':
        // Painted brick: the shop's color, calmed down (the photo is a mid grey, so lifted too).
        return surface('brick', {
          tile: 2.2,
          blotches: 0.2,
          tint: color.lerp(new THREE.Color('#9a7f70'), 0.3).multiplyScalar(2.3),
        });
      case 'canvas':
        return plain('#ffffff', 0.9, 0, { map: m.map });
      case 'paint':
        return plain(color, 0.7, 0, {
          map: m.map,
          transparent: true,
          opacity: 0.82,
          depthWrite: m.depthWrite,
        });
    }
    // Printed things (signs, wallpaper) stay as drawn.
    if (m.map) return undefined;
    const was = hex(m);
    if (was === '#3a8fd0') return plain('#1f4653', 0.04); // the pond
    // Fences, netting and water keep how see-through they are; the casino's doors are glass.
    if (m.transparent && was !== '#9fe3ff')
      return plain(color, 0.5, 0.2, {
        transparent: true,
        opacity: m.opacity,
        side: m.side,
        depthWrite: m.depthWrite,
      });
    if (m.transparent)
      return noOutline(
        new THREE.MeshPhysicalMaterial({
          color: '#a9c4cc',
          roughness: 0.03,
          transparent: true,
          opacity: 0.35,
          depthWrite: false,
        }),
      );
    if (was === PALETTE.gold || was === PALETTE.goldDeep) return plain('#e2ab4e', 0.28, 1);
    if (was === PALETTE.velvet) return plain('#8e1f35', 0.95);
    if (was === PALETTE.ink) return plain('#1d1b22', 0.45, 0.6);
    return plain(color, 0.6, 0, { side: m.side });
  }

  /** Brass pilasters up the casino's front, where the cartoon stucco has painted ones. */
  private pilasters(height: number, y: number, at = [4.6, 9.2, 14]): THREE.Group {
    const g = new THREE.Group();
    const wall = this.casino.root.getObjectByName('front-wall')!;
    const box = new THREE.Box3();
    // The wall's own front face (its signs stick out further).
    let front = -Infinity;
    wall.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !Array.isArray(o.material)) return;
      front = Math.max(front, box.setFromObject(o).max.z);
    });
    const brass = plain('#d9a24a', 0.3, 1);
    const stone = plain('#6f5788', 0.8);
    // (Upstairs only the outer pair: the big sign hangs where the others would be.)
    for (const x of at) {
      for (const side of [-1, 1]) {
        const add = (w: number, h: number, d: number, up: number, m: THREE.Material) => {
          const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
          o.position.set(side * x, up, front + d / 2 - 0.01);
          o.castShadow = o.receiveShadow = true;
          g.add(o);
        };
        // Either side of the neon strips, so they sit in a channel.
        add(0.9, height, 0.06, y + height / 2, stone);
        add(1.05, 0.14, 0.16, y + height, brass);
        add(1.05, 0.3, 0.14, y + 0.15, brass);
      }
    }
    return g;
  }

  /** Lane lines worn by tires, and manhole covers. */
  private streetPaint(): THREE.Group {
    const g = new THREE.Group();
    const flat = (w: number, d: number, m: THREE.Material, x: number, z: number, y: number) => {
      const o = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), m);
      o.position.set(x, y, z);
      o.receiveShadow = true;
      g.add(o);
    };
    const depth = ROAD.maxZ - ROAD.minZ;
    const lines = canvasTexture(
      1024,
      512,
      (c, w, h) => {
        const line = (y: number, thick: number, color: string) => {
          c.fillStyle = color;
          c.fillRect(0, y, w, thick);
        };
        const px = h / depth;
        line(h / 2 - 0.22 * px, 0.12 * px, '#d9a63a');
        line(h / 2 + 0.1 * px, 0.12 * px, '#d9a63a');
        for (const y of [0.35, depth - 0.47]) line(y * px, 0.12 * px, '#d4d0cc');
        // Worn: specks of road showing through.
        c.globalCompositeOperation = 'destination-out';
        let seed = 3;
        const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
        for (let i = 0; i < 9000; i++) {
          c.globalAlpha = rand() * 0.8;
          c.fillRect(rand() * w, rand() * h, 1 + rand() * 5, 1 + rand() * 2);
        }
      },
      [220 / 14, 1],
    );
    flat(
      220,
      depth,
      plain('#ffffff', 0.7, 0, { map: lines, transparent: true, depthWrite: false }),
      0,
      (ROAD.minZ + ROAD.maxZ) / 2,
      0.004,
    );
    const cover = canvasTexture(128, 128, (c, w) => {
      c.fillStyle = '#4a4848';
      c.beginPath();
      c.arc(w / 2, w / 2, w / 2 - 2, 0, 7);
      c.fill();
      c.strokeStyle = '#262525';
      c.lineWidth = 5;
      for (const r of [24, 40, 56]) {
        c.beginPath();
        c.arc(w / 2, w / 2, r, 0, 7);
        c.stroke();
      }
    });
    const iron = plain('#ffffff', 0.45, 0.7, { map: cover, transparent: true, depthWrite: false });
    for (const [x, z] of [
      [-19, 26.4],
      [9, 32.6],
      [31, 26.4],
    ] as const)
      flat(1.1, 1.1, iron, x, z, 0.0045);
    return g;
  }

  /** Roof cornices, party walls, and upstairs windows for the shops. */
  private shopTrim(): THREE.Group {
    const g = new THREE.Group();
    const stone = plain('#b7a998', 0.8);
    const dark = plain('#2a2830', 0.6, 0.3);
    const lit = glowing('#ffc27a', 1.15);
    const unlit = plain('#1b2430', 0.08, 0.2);
    const add = (
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      m: THREE.Material,
    ) => {
      const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      o.position.set(x, y, z);
      o.castShadow = Math.min(w, h) > 0.2;
      o.receiveShadow = true;
      g.add(o);
    };
    STOREFRONTS.forEach((_, i) => {
      const { x } = storefrontAt(i);
      const height = shopHeight(i);
      const z = STOREFRONT_Z;
      const w = STOREFRONT_WIDTH;
      // The cornice, in three steps, and a string course over the shop sign.
      add(w - 0.1, 0.16, 0.3, x, height - 0.35, z - 0.12, stone);
      add(w - 0.1, 0.2, 0.46, x, height - 0.16, z - 0.18, stone);
      for (let b = 0; b < 12; b++)
        add(0.22, 0.26, 0.26, x - w / 2 + 0.55 + b * 0.9, height - 0.56, z - 0.1, stone);
      // Brick piers at each end, down to the sidewalk.
      for (const side of [-1, 1])
        add(
          0.46, // a little past the shop fronts' own posts, or the two flicker
          height - 0.4,
          0.16,
          x + side * (w / 2 - 0.36),
          (height - 0.4) / 2,
          z - 0.07,
          stone,
        );
      if (height >= 9)
        for (let c = -2; c <= 2; c++) {
          const wx = x + c * 1.9;
          const top = height - 0.95;
          const wh = Math.min(1.5, top - 7.1);
          if (wh < 0.7) continue;
          add(1.1, wh, 0.06, wx, top - wh / 2, z - 0.01, (i * 5 + c * 3) % 4 === 0 ? lit : unlit);
          add(1.3, 0.12, 0.2, wx, top - wh - 0.05, z - 0.08, stone);
          add(1.3, 0.14, 0.14, wx, top + 0.07, z - 0.05, stone);
          add(0.05, wh, 0.1, wx, top - wh / 2, z - 0.03, dark);
          add(1.1, 0.05, 0.1, wx, top - wh / 2, z - 0.03, dark);
        }
    });
    return g;
  }

  /** Real light from the casino's neon, and from the street lamps nearest you (see moveLamps). */
  private lampLight(): THREE.Group {
    const g = new THREE.Group();
    for (let i = 0; i < DETAIL.high.streetLamps; i++) {
      const light = new THREE.SpotLight('#ffcf8a', 0, 13, 1.05, 0.7, 1);
      this.lampLights.push(light);
      g.add(light, light.target);
    }
    for (const x of [-11.6, 11.6]) {
      const neon = new THREE.PointLight('#ff5fb0', 26, 12, 1.8);
      neon.position.set(x, 4.5, ROAD.minZ - 5);
      this.neon.push(neon);
      g.add(neon);
    }
    return g;
  }

  /**
   * There are far too many street lamps to light them all, so a few lights go round with
   * you. Each fades out as its lamp drops to the back of the queue, so none pops.
   */
  private moveLamps(you: { x: number; z: number }): void {
    const near = STREET_LAMPS.map((l) => ({ l, d: Math.hypot(l.x - you.x, l.z - you.z) })).sort(
      (a, b) => a.d - b.d,
    );
    const { lamps } = this.sky.light;
    // At the wheel in the dark, the last of the lights is your headlights.
    const car = lamps > 0.05 ? this.headlights : null;
    const count = this.detail.streetLamps - (car ? 1 : 0);
    const cutoff = near[count]?.d ?? Infinity;
    this.lampLights.forEach((light, i) => {
      if (car && i === count) {
        const [x, z] = [Math.sin(car.rotY), Math.cos(car.rotY)];
        light.position.set(car.x + x * 2.9, car.y + 1.2, car.z + z * 2.9);
        light.target.position.set(car.x + x * 14, car.y, car.z + z * 14);
        light.distance = 34;
        light.angle = 0.62;
        light.color.set('#fff0cf');
        light.intensity = 130 * lamps;
        return;
      }
      light.distance = 13;
      light.angle = 1.05;
      light.color.set('#ffcf8a');
      const { l, d } = near[i]!;
      light.position.set(l.x + l.ax * 1.2, 5, l.z + l.az * 1.2);
      light.target.position.set(l.x + l.ax * 1.6, 0, l.z + l.az * 1.6);
      light.intensity = 19 * lamps * THREE.MathUtils.clamp((cutoff - d) / 5, 0, 1);
    });
  }

  /**
   * Light from the indoor lamps nearest the camera. The number of lights never changes: if it
   * did (as when each floor's own lamps go on and off), every material would have to be
   * rebuilt for the new number, and the game would freeze while it was.
   */
  private moveRoomLights(camera: THREE.Vector3, dt: number): void {
    const near = [...this.lamps, ...this.roomsLamps]
      .map((lamp) => {
        const at = lamp.getWorldPosition(new THREE.Vector3());
        return { lamp, at, d: at.distanceTo(camera) };
      })
      .sort((a, b) => a.d - b.d);
    const nearest = near.find(({ lamp }) => lamp.name === 'chandelier' || lamp.distance > 10);
    const mood = !nearest || nearest.lamp.name === 'chandelier' ? 1 : 0;
    this.mood += (mood - this.mood) * (1 - Math.exp(-dt * 3));
    const cutoff = near[this.detail.roomLamps]?.d ?? Infinity;
    this.roomLights.forEach((light, i) => {
      const from = near[i];
      if (!from) {
        light.intensity = 0;
        return;
      }
      const { lamp, at, d } = from;
      const chandelier = lamp.name === 'chandelier';
      const floor = Math.max(0, ...CASINO_FLOOR.floors.map((f) => f.y).filter((y) => y < at.y));
      const hangs = at.y - floor; // the lower it hangs, the less it needs
      light.position.copy(at);
      light.target.position.copy(at).setY(at.y - 1);
      // A chandelier throws a warm pool, soft-edged, on the table under it.
      light.angle = chandelier ? 0.88 : 1.45;
      // Fading slowly with distance, it lights the table without bleaching the heads round it.
      light.decay = chandelier ? 0.6 : 1.2;
      light.color.copy(lamp.color).lerp(new THREE.Color('#ffffff'), chandelier ? 0.2 : 0.45);
      light.distance = lamp.distance;
      // They reach further than the cartoon's lamps and burn less right under them (or they'd
      // bleach the dealers).
      light.intensity =
        lamp.intensity *
        (chandelier ? 0.06 * hangs : 0.3) *
        THREE.MathUtils.clamp((cutoff - d) / 5, 0, 1);
    });
  }

  /**
   * Get every material ready for the graphics card up front, rather than the first time you go
   * somewhere (which would freeze the game for a moment each time). It works on them in the
   * background: the look is put on just long enough to say what's needed, and taken off again
   * before anything is drawn.
   */
  private async warmUp(graphics: Exclude<Graphics, 'cartoon'>): Promise<void> {
    const { renderer } = this;
    const before = { on: this.on, detail: this.detail };
    this.setDetail(DETAIL[graphics]);
    this.set(true);
    // Changing floors turns the canopy's lamp off (see update).
    for (const l of this.canopyLights) l.light.visible = true;
    this.requestMaterials();
    const programs = [...(renderer.info.programs ?? [])] as unknown as Array<{
      isReady(): boolean;
    }>;
    this.setDetail(before.detail);
    this.set(before.on);
    for (let left = programs; left.length; left = left.filter((p) => !p.isReady()))
      await nextFrame();
    this.ready.add(graphics);
  }

  private requestMaterials(): void {
    const { renderer, scene, camera } = this;
    // Made ready for the picture they'll be drawn into.
    const target = renderer.getRenderTarget();
    this.pipeline();
    renderer.setRenderTarget(this.contact!.view);
    renderer.compile(scene, camera);
    // Walls that fade need a see-through version too.
    for (const piece of this.casino.outside?.fadeables ?? []) {
      const solid = new Set<THREE.Material>();
      piece.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        for (const m of [o.material].flat() as THREE.Material[]) if (!m.transparent) solid.add(m);
      });
      const flip = (transparent: boolean) => {
        for (const m of solid) {
          m.transparent = transparent;
          m.needsUpdate = true;
        }
      };
      flip(true);
      renderer.compile(piece, camera, scene);
      flip(false);
    }
    renderer.setRenderTarget(target);
  }

  /** The cars in the showroom and in people's garages, merged into a few meshes. */
  private displayCars(cars: Array<DisplayCar & { matrix: THREE.Matrix4 }>): THREE.Group {
    const all = new THREE.Group();
    for (const car of cars) {
      const parts = buildCarMesh(car.model, car.color);
      dressCar(parts, car.model, car.color).show(true);
      const unseen: THREE.Object3D[] = [];
      parts.root.traverse((o) => {
        if (o instanceof THREE.Mesh && !o.layers.isEnabled(0)) unseen.push(o);
      });
      for (const o of unseen) o.removeFromParent();
      parts.root.scale.setScalar(1); // (the matrix has how big it is)
      parts.root.applyMatrix4(car.matrix);
      all.add(parts.root);
    }
    mergeStatic(all);
    return all;
  }
}
