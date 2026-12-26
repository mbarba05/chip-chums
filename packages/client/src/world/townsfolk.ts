/**
 * The townsfolk, drawn: each follows its day from the shared schedule
 * (pedestrianPose), so everyone sees the same critter on the same bench.
 *
 * Only the ones near the camera are shown and animated. A car coming at one
 * makes it hop out of the way with a shout; that's just for show, on this
 * screen only, and it's back on its way a moment later. So is running from trouble (a slap,
 * a crash), saying hello as you pass, and waving back.
 */
import {
  CASINO_FLOOR,
  pedestrians,
  pedestrianPose,
  stepMovement,
  type Emote,
  type Avatar,
  type Pedestrian,
  type PedestrianActivity,
} from '@chip-chums/shared';
import * as THREE from 'three';
import { showBubble } from '../characters/bubble';
import { buildCharacter, type CharacterRig } from '../characters/character';
import { finish } from '../style/finish';
import { addMesh, canvasTexture, noOutline, toon } from '../style/toon';

/** Townsfolk further than this from the camera aren't drawn (the fog hides them anyway). */
const SHOW_WITHIN = 75;
/** A car closer than this, and moving, sends a townsperson hopping aside. */
const DODGE_RANGE = 3.2;
const DODGE_SECONDS = 1.4;
const SHOUTS = ['Whoa!', 'Hey, watch it!', 'Yikes!', 'Slow down!', 'Eek!', 'Road hog!'];

interface Townie {
  p: Pedestrian;
  rig: CharacterRig;
  paper: THREE.Object3D;
  umbrella: THREE.Object3D;
  activity: PedestrianActivity | null;
  /** Hopping out of a car's way: which way, and when it started. */
  dodge: { x: number; z: number; at: number } | null;
  /** Slapped: where they landed, when they're back up (game seconds), and the pose then. */
  knocked: { x: number; z: number; until: number; from?: Back } | null;
  /** Running from trouble: which way, and until when. */
  away: { x: number; z: number; until: number } | null;
  /** When they'll next have something to say to you. */
  greetAt: number;
}

/** On their way back to wherever their day has got to: from where, taking how long. */
interface Back {
  x: number;
  z: number;
  seconds: number;
}

/** Somebody whose car's been taken, making a run for it. */
interface Runner {
  rig: CharacterRig;
  /** Out of the road first, then off down the street. */
  first: { x: number; z: number };
  then: { x: number; z: number };
  since: number;
}
const RUNNER_SECONDS = 9;
/** How fast they run (m/s), and for how long. */
const RUN = 6.2;
const RUN_SECONDS = 2.4;
const FRIGHTS = ['Aaah!', 'Run!', 'Help!', 'Oh no oh no!', 'Eeek!', 'Not again!'];
const SPOTTED = ['It’s them! Police!', 'That’s the one they’re after!', 'Stay back!'];
const ROBBED = ['My car!! Police!', 'Take it! Take it!', 'Help! Thief!'];
const HELLOS = ['Hi there!', 'Howdy, chum!', 'Hey, nice outfit!', 'Feeling lucky today?', 'Hiya!'];
const EVENINGS = ['Evening!', 'Lovely stars tonight', 'Out late, chum?', 'Off to the casino?'];
const RAINY = ['This rain!', 'You’ll catch a cold!', 'Forgot your umbrella?', 'My poor fur…'];
/** They say hello from this near (m), and know you're trouble from this near. */
const HELLO = 3.2;
const WARY = 8;
const any = (lines: string[]) => lines[Math.floor(Math.random() * lines.length)]!;

/** After getting up, seconds to walk back to wherever their day has got to. */
const BACK_SECONDS = 1.6;
const GRUMBLES = [
  'Ow! Rude!',
  'Hey! What was that for?!',
  'My fur!',
  'I’m telling!',
  'Ouch…',
  'Not cool!',
];

/** An open newspaper, held up in front: the headline faces out. */
function buildPaper(): THREE.Group {
  const page = canvasTexture(256, 160, (c, w, h) => {
    c.fillStyle = '#f4efe1';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#2a1838';
    c.font = '900 26px sans-serif';
    c.textAlign = 'center';
    c.fillText('CHIP TIMES', w / 2, 30);
    c.fillRect(10, 38, w - 20, 3);
    c.fillStyle = '#8d87a3';
    for (let col = 0; col < 3; col++)
      for (let y = 52; y < h - 10; y += 9)
        c.fillRect(14 + col * ((w - 28) / 3), y, (w - 28) / 3 - 10, 4);
  });
  const g = new THREE.Group();
  g.name = 'newspaper';
  const material = noOutline(toon('#ffffff', { map: page, side: THREE.DoubleSide }));
  // Two halves, their outer edges folded back toward the reader (behind the paper, at -z),
  // the way an open newspaper cups round whoever's reading it.
  for (const side of [-1, 1]) {
    const half = addMesh(g, new THREE.PlaneGeometry(0.5, 0.66), material, { x: side * 0.24 });
    half.rotation.y = side * 0.25;
    half.castShadow = false;
    // Each half shows its own side of the front page.
    const uv = half.geometry.attributes.uv!;
    for (let i = 0; i < uv.count; i++)
      uv.setX(i, side < 0 ? uv.getX(i) * 0.5 : 0.5 + uv.getX(i) * 0.5);
  }
  return g;
}

const UMBRELLAS = ['#e8414b', '#3cc6c0', '#ffc83d', '#7b4bd1', '#ff5fb0', '#4b8bff'];
/** An umbrella, held up over the head. */
function buildUmbrella(color: string): THREE.Group {
  const g = new THREE.Group();
  g.name = 'umbrella';
  const pole = finish(toon('#4a3a55'), 'gloss');
  addMesh(g, new THREE.CylinderGeometry(0.03, 0.03, 1.9, 6), pole, { y: 1.95 });
  const top = addMesh(
    g,
    new THREE.SphereGeometry(1.15, 8, 3, 0, Math.PI * 2, 0, Math.PI * 0.36),
    finish(toon(color, { side: THREE.DoubleSide }), 'cloth'),
    { y: 1.85 },
  );
  top.castShadow = true;
  g.position.set(-0.5, 0, 0.25);
  g.visible = false;
  return g;
}

export class Townsfolk {
  private readonly folk: Townie[] = [];
  private readonly runners: Runner[] = [];
  private helloAt = 0;
  private readonly lastCars = new Map<string, { x: number; z: number }>();

  constructor(private readonly scene: THREE.Scene) {
    for (const p of pedestrians()) {
      const rig = buildCharacter(p.avatar);
      rig.root.name = p.id;
      rig.root.visible = false;
      const paper = buildPaper();
      // Held up on the head (so it sits right for a short bunny and a tall bear alike), out
      // past the longest snout (a bear's or fox's reaches 0.9 forward; the folded edges come
      // in a little), the eyes just over the top.
      paper.position.set(0, -0.3, 1.02);
      paper.rotation.x = -0.1;
      paper.scale.setScalar(1.35);
      paper.visible = false;
      rig.head.add(paper);
      scene.add(rig.root);
      const umbrella = buildUmbrella(UMBRELLAS[this.folk.length % UMBRELLAS.length]!);
      rig.root.add(umbrella);
      this.folk.push({
        p,
        rig,
        paper,
        umbrella,
        activity: null,
        dodge: null,
        knocked: null,
        away: null,
        greetAt: 0,
      });
    }
  }

  /** How hard it's raining, 0 to 1: they've umbrellas. */
  rain = 0;

  /** Further than usual from up in an aircraft: this many times. */
  farther = 1;

  /**
   * Move everyone to where they are at `clock` (seconds, the shared wall
   * clock). `time` drives the animations; `cars` are the cars in town now.
   */
  update(
    clock: number,
    time: number,
    dt: number,
    camera: THREE.Vector3,
    cars: Array<{ id: string; x: number; z: number }>,
  ): void {
    // How fast each car is going, from how far it moved since last frame.
    const moving = cars.filter((c) => {
      const before = this.lastCars.get(c.id);
      this.lastCars.set(c.id, { x: c.x, z: c.z });
      return before && dt > 0 && Math.hypot(c.x - before.x, c.z - before.z) / dt > 2;
    });
    this.runOn(time, dt);
    for (const t of this.folk) {
      const pose = pedestrianPose(t.p, clock);
      const root = t.rig.root;
      if (t.away) {
        const { x, z } = root.position;
        if (time < t.away.until) {
          this.run(t.rig, t.away, time, dt);
          continue;
        }
        // Far enough. Back to what they were doing, at a walk.
        t.away = null;
        t.rig.setMood('calm');
        const seconds = Math.max(BACK_SECONDS, Math.hypot(pose.x - x, pose.z - z) / 4);
        t.knocked = { x, z, until: time, from: { x, z, seconds } };
      }
      if (t.knocked) {
        // Down: the knockout animation draws them (see Knockouts). Then they get up, grumble
        // and walk back to wherever their day has got to.
        if (time < t.knocked.until) continue;
        const k = (time - t.knocked.until) / (t.knocked.from?.seconds ?? BACK_SECONDS);
        if (!t.knocked.from) {
          t.knocked.from = { x: t.knocked.x, z: t.knocked.z, seconds: BACK_SECONDS };
          // Back upright (the knockout animation tipped and splayed them).
          root.rotation.order = 'XYZ';
          root.rotation.x = root.rotation.z = 0;
          for (const leg of t.rig.legs) leg.rotation.z = 0;
          t.rig.head.rotation.set(0, 0, 0);
          t.rig.setMood('angry');
          showBubble(root, { text: GRUMBLES[Math.floor(Math.random() * GRUMBLES.length)]! });
        }
        if (k < 1) {
          const f = t.knocked.from;
          root.visible = true;
          root.position.set(f.x + (pose.x - f.x) * k, 0, f.z + (pose.z - f.z) * k);
          const d = Math.hypot(pose.x - f.x, pose.z - f.z);
          if (d > 0.2) root.rotation.y = Math.atan2(pose.x - f.x, pose.z - f.z);
          t.rig.animate(time, d / f.seconds);
          continue;
        }
        t.knocked = null;
        t.rig.setMood('calm');
      }
      const near = Math.hypot(pose.x - camera.x, pose.z - camera.z) < SHOW_WITHIN * this.farther;
      root.visible = near && pose.activity !== 'inside';
      // (Some put theirs up sooner than others.)
      t.umbrella.visible = this.rain > 0.12 + (t.p.id.length % 3) * 0.1;
      if (!root.visible) {
        t.dodge = null;
        continue;
      }
      if (pose.activity !== t.activity) {
        t.activity = pose.activity;
        t.rig.setSitting(pose.activity === 'read', 0.02);
        t.paper.visible = pose.activity === 'read';
      }
      // A car coming? Hop out of its way.
      if (!t.dodge || time - t.dodge.at > DODGE_SECONDS) {
        t.dodge = null;
        const car = moving.find((c) => Math.hypot(c.x - pose.x, c.z - pose.z) < DODGE_RANGE);
        if (car) {
          const away = Math.atan2(pose.x - car.x, pose.z - car.z);
          t.dodge = { x: Math.sin(away), z: Math.cos(away), at: time };
          showBubble(root, { text: SHOUTS[Math.floor(Math.random() * SHOUTS.length)]! });
        }
      }
      let x = pose.x;
      let z = pose.z;
      let y = 0;
      if (t.dodge) {
        const k = (time - t.dodge.at) / DODGE_SECONDS;
        // Out quickly, then drift back to where they should be.
        const out = k < 0.3 ? k / 0.3 : 1 - (k - 0.3) / 0.7;
        x += t.dodge.x * 1.8 * out;
        z += t.dodge.z * 1.8 * out;
        y = k < 0.3 ? Math.sin((k / 0.3) * Math.PI) * 0.6 : 0;
      }
      root.position.set(x, y, z);
      root.rotation.y = pose.rotY;
      t.rig.animate(time, pose.speed);
    }
  }

  private run(rig: CharacterRig, way: { x: number; z: number }, time: number, dt: number): void {
    const { root } = rig;
    const { x, z } = root.position;
    const at = stepMovement(CASINO_FLOOR, x, z, way.x * RUN * dt, way.z * RUN * dt);
    if (at.level === 0) root.position.set(at.x, 0, at.z);
    root.rotation.y = Math.atan2(way.x, way.z);
    rig.animate(time, RUN);
  }

  private runOn(time: number, dt: number): void {
    for (const r of [...this.runners]) {
      const since = time - r.since;
      if (since < RUNNER_SECONDS) this.run(r.rig, since < 1.3 ? r.first : r.then, time, dt);
      else {
        this.scene.remove(r.rig.root);
        this.runners.splice(this.runners.indexOf(r), 1);
      }
    }
  }

  /** Trouble here: everyone near enough runs from it. */
  scare(at: { x: number; z: number }, reach: number, time: number, except?: string): void {
    for (const t of this.folk) {
      const { x, z } = t.rig.root.position;
      const d = Math.hypot(x - at.x, z - at.z);
      if (d < reach && t.p.id !== except) this.flee(t, at, time, any(FRIGHTS));
    }
  }

  private flee(t: Townie, from: { x: number; z: number }, time: number, cry: string): void {
    if (!t.rig.root.visible || t.knocked || t.away) return;
    const { x, z } = t.rig.root.position;
    // (Not all in a line.)
    const way = Math.atan2(x - from.x, z - from.z) + (Math.random() - 0.5) * 0.8;
    const until = time + RUN_SECONDS * (0.8 + Math.random() * 0.5);
    t.away = { x: Math.sin(way), z: Math.cos(way), until };
    t.rig.setMood('scared');
    t.dodge = null;
    if (t.activity === 'read') t.rig.setSitting(false);
    t.paper.visible = false;
    // (They'll need sitting back down, if that's what they were doing.)
    t.activity = null;
    showBubble(t.rig.root, { text: cry });
  }

  /** A horn, close by: they jump out of their skins. */
  startle(at: { x: number; z: number }, time: number): void {
    for (const t of this.folk) {
      const { x, z } = t.rig.root.position;
      if (!t.rig.root.visible || t.knocked || t.away || t.dodge || t.activity === 'read') continue;
      if (Math.hypot(x - at.x, z - at.z) > 9) continue;
      const way = Math.atan2(x - at.x, z - at.z);
      t.dodge = { x: Math.sin(way) * 0.4, z: Math.cos(way) * 0.4, at: time };
      showBubble(t.rig.root, { text: any(SHOUTS) });
    }
  }

  /** Somebody waved, or cheered: so do the ones beside them. */
  answer(at: { x: number; z: number }, emote: Emote, time: number): void {
    const near = this.folk.filter((t) => {
      const { x, z } = t.rig.root.position;
      const up = t.rig.root.visible && !t.knocked && !t.away && t.activity !== 'read';
      return up && Math.hypot(x - at.x, z - at.z) < 7;
    });
    const back = emote === 'angry' ? 'cry' : emote;
    for (const [i, t] of near.slice(0, 3).entries()) {
      t.rig.playEmote(back, time + 0.5 + i * 0.25);
      showBubble(t.rig.root, { emote: back });
    }
  }

  /** You, on foot: a hello as you go by, or a wide berth if you're wanted. */
  meet(you: { x: number; z: number }, stars: number, night: boolean, time: number): void {
    if (time < this.helloAt) return;
    for (const t of this.folk) {
      const { x, z } = t.rig.root.position;
      const d = Math.hypot(x - you.x, z - you.z);
      if (d > (stars ? WARY : HELLO) || time < t.greetAt) continue;
      if (!t.rig.root.visible || t.knocked || t.away || t.dodge) continue;
      t.greetAt = time + 60;
      this.helloAt = time + (stars ? 0.5 : 5);
      if (stars) return this.flee(t, you, time, any(SPOTTED));
      const lines = this.rain > 0.25 ? RAINY : night ? EVENINGS : HELLOS;
      showBubble(t.rig.root, { text: any(lines) });
      if (t.activity !== 'read') t.rig.playEmote('wave', time);
      return;
    }
  }

  /** Thrown out of their car, by its door: off they run. */
  thrownOut(
    look: Avatar,
    at: { x: number; z: number },
    car: { x: number; z: number; rotY: number },
    time: number,
  ): void {
    const rig = buildCharacter(look);
    rig.root.position.set(at.x, 0, at.z);
    this.scene.add(rig.root);
    const side = Math.atan2(at.x - car.x, at.z - car.z);
    this.runners.push({
      rig,
      first: { x: Math.sin(side), z: Math.cos(side) },
      then: { x: -Math.sin(car.rotY), z: -Math.cos(car.rotY) },
      since: time,
    });
    showBubble(rig.root, { text: any(ROBBED) });
  }

  /** Slapped (the server said so): hand them to the knockout animation until `until`. */
  knock(id: string, to: { x: number; z: number }, until: number): CharacterRig | undefined {
    const t = this.folk.find((f) => f.p.id === id);
    if (!t) return undefined;
    t.knocked = { ...to, until };
    t.umbrella.visible = false;
    t.dodge = null;
    t.away = null;
    t.rig.root.visible = true;
    if (t.activity === 'read') t.rig.setSitting(false);
    return t.rig;
  }

  /** The nearest townsperson on their feet and in reach (not sitting, not down). */
  nearest(x: number, z: number, reach: number): { id: string; name: string; d: number } | null {
    let best: { id: string; name: string; d: number } | null = null;
    for (const t of this.folk) {
      if (!t.rig.root.visible || t.knocked || t.away || t.activity === 'read') continue;
      const p = t.rig.root.position;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d <= reach && (!best || d < best.d)) best = { id: t.p.id, name: t.p.name, d };
    }
    return best;
  }

  /** Everyone out on their feet, running away or not. */
  standing(): Array<{ id: string; x: number; y: number; z: number }> {
    return this.folk
      .filter((t) => t.rig.root.visible && !t.knocked && t.activity !== 'read')
      .map((t) => {
        const { x, y, z } = t.rig.root.position;
        return { id: t.p.id, x, y, z };
      });
  }

  /** The ones lying flat right now (the knockout animation draws them). */
  downIds(): string[] {
    return this.folk.filter((f) => f.knocked && !f.knocked.from).map((f) => f.p.id);
  }

  /** A townsperson's rig and name, by id. */
  find(id: string): { rig: CharacterRig; name: string } | undefined {
    const t = this.folk.find((f) => f.p.id === id);
    return t && { rig: t.rig, name: t.p.name };
  }

  /** Where the townsfolk are drawn now (for the doors that open as people come near). */
  positions(): Array<{ x: number; z: number }> {
    return this.folk.filter((t) => t.rig.root.visible).map((t) => t.rig.root.position);
  }

  dispose(): void {
    for (const { rig } of [...this.folk, ...this.runners]) this.scene.remove(rig.root);
  }
}
