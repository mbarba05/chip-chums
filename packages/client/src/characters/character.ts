/**
 * Builds an animated cartoon critter from an avatar description.
 *
 * Origin is at the feet, facing +z. Body parts hang off pivots so walking,
 * idling and (later) sitting are just rotations; no skeletal animation or
 * external model files needed.
 */
import type { Avatar, Emote } from '@chip-chums/shared';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE, addMesh, noOutline, toon } from '../style/toon';
import { finish } from '../style/finish';
import { trimShadows } from '../style/detail';
import { mergePieces } from '../style/merge';
import { ARM_OUT, ELBOW_REST, HIP, SHIN, THIGH, cadence, mannerOf, strideAt } from './gait';
import { addFacialHair, addHair, baldUnderHair } from './hair';
import { SPECIES_PARTS, bellyColor, type AccessoryId, type SpeciesParts } from './parts';
import {
  FIT_SCALE,
  addEyewear,
  addHat,
  addTopDetails,
  torsoShape,
  naturalHair,
  shade,
  sleevesOf,
} from './wardrobe';

export interface CharacterLook extends Avatar {
  accessories?: AccessoryId[];
}

export interface CharacterRig {
  root: THREE.Group;
  head: THREE.Group;
  /** Shoulder and hip pivots (left, right), for a ragdoll to throw about. */
  arms: THREE.Group[];
  legs: THREE.Group[];
  /** The joints below them. Elbows bend with a negative x, knees with a positive one. */
  elbows: THREE.Group[];
  knees: THREE.Group[];
  /** Advance the walk/idle animation. `speed` is in world units per second. */
  animate(time: number, speed: number): void;
  /** Switch between the standing and seated pose. */
  /** Sit down (legs forward, body raised by `lift`; table chairs use the default). */
  setSitting(sitting: boolean, lift?: number): void;
  /** Play a short emote animation starting at `time` (seconds, same clock as animate). */
  playEmote(emote: Emote, time: number): void;
  /** Put something in the right paw (a drink), or empty it with null. */
  hold(item: THREE.Object3D | null): void;
  /** Raise the held drink for a sip. */
  sip(time: number): void;
  /** How drunk this critter looks (0–100), and whether it's nodded off. */
  setDrunk(level: number, asleep: boolean): void;
  /**
   * Paintball's stance: how far down in a crouch (0 standing, 1 kneeling; eased toward), and
   * whether the blaster's up at the shoulder in both paws.
   */
  setStance(crouch: number, aim: boolean): void;
  /** A dealer's arm motion: flick out cards, spin the wheel, or sweep in chips. */
  gesture(kind: Gesture, time: number): void;
}

export type Gesture = 'deal' | 'spin' | 'collect' | 'slap' | 'jab' | 'cross' | 'flinch';
const { lerp } = THREE.MathUtils;
const DOWN = new THREE.Vector3(0, -1, 0);
const ACROSS = new THREE.Vector3(1, 0, 0);
const GESTURE_SECONDS: Record<Gesture, number> = {
  deal: 1.1,
  spin: 0.9,
  collect: 1.0,
  slap: 0.45,
  jab: 0.32,
  cross: 0.36,
  flinch: 0.4,
};

function heartShape(): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0, -0.12);
  s.bezierCurveTo(-0.26, 0.04, -0.22, 0.26, -0.08, 0.24);
  s.bezierCurveTo(-0.03, 0.23, 0, 0.18, 0, 0.14);
  s.bezierCurveTo(0, 0.18, 0.03, 0.23, 0.08, 0.24);
  s.bezierCurveTo(0.22, 0.26, 0.26, 0.04, 0, -0.12);
  return s;
}

/** A paw: a palm with three stubby fingers and a thumb. */
function pawShape(side: number): THREE.BufferGeometry {
  const ball = (r: number, x: number, y: number, z: number) =>
    new THREE.SphereGeometry(r, 12, 10).translate(x, y, z);
  return mergeGeometries([
    new THREE.SphereGeometry(0.14, 16, 12),
    ...[-1, 0, 1].map((i) => ball(0.057, i * 0.066, -0.105 + Math.abs(i) * 0.02, 0.045)),
    ball(0.052, -side * 0.115, -0.03, 0.06),
  ]);
}

/** A limb's bone, from its joint at the origin down to the next, with a cuff at the end if any. */
function limbShape(
  length: number,
  radius: number,
  { cuff = 0, ball = radius }: { cuff?: number; ball?: number } = {},
): THREE.BufferGeometry {
  const pieces: THREE.BufferGeometry[] = [
    new THREE.CapsuleGeometry(radius, length, 5, 16).translate(0, -length / 2, 0),
  ];
  if (ball > radius) pieces.push(new THREE.SphereGeometry(ball, 16, 12));
  if (cuff)
    pieces.push(
      new THREE.CylinderGeometry(radius * 1.04, radius * 1.13, 0.08, 18).translate(0, -cuff, 0),
    );
  return mergeGeometries(pieces);
}

/** A sneaker: the shoe, and its sole. */
const shoeShape = () => ({
  upper: mergeGeometries([
    new THREE.SphereGeometry(0.17, 18, 12).scale(1, 0.62, 1.4).translate(0, 0.04, 0.07),
    new THREE.CylinderGeometry(0.135, 0.15, 0.13, 16).translate(0, 0.09, 0),
  ]),
  sole: new THREE.CylinderGeometry(0.18, 0.18, 0.055, 24)
    .scale(1, 1, 1.4)
    .translate(0, -0.05, 0.07),
});

/** Where a raccoon's mask covers the head, the head grows no fur of its own (see critter.ts). */
function baldUnderMask(head: THREE.BufferGeometry): void {
  const p = head.getAttribute('position');
  const bald = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const across = Math.hypot(p.getX(i), p.getZ(i)) / 0.585;
    if (Math.hypot(across, (p.getY(i) - 0.1) / 0.1755) < 1.04) bald[i] = 1;
  }
  head.setAttribute('bald', new THREE.BufferAttribute(bald, 1));
}

export function buildCharacter(look: CharacterLook): CharacterRig {
  const parts = SPECIES_PARTS[look.species];
  const accessories = new Set(look.accessories ?? []);
  const fur = finish(toon(look.fur), 'fur');
  const belly = finish(toon(bellyColor(look.fur)), 'fur');
  const outfit = finish(toon(look.outfit), 'cloth');
  const dark = finish(toon(PALETTE.ink), 'fur');
  const top = look.top ?? 'tee';
  const fit = FIT_SCALE[look.fit ?? 'regular'];
  const cut = sleevesOf(top);
  const shirt = finish(toon('#f7f4ee'), 'cloth');
  const sleeve = { top: outfit, short: outfit, fur, shirt }[cut];
  const bare = cut === 'short' || cut === 'fur';
  const eyewear = look.eyewear ?? 'none';

  const root = new THREE.Group();
  root.name = `character-${look.species}`; // whoever adds it may call it something else
  root.userData.animal = true;
  // Everything visible hangs off `pose`, so animations can lift or tilt the
  // whole body while the controller owns root's position.
  const pose = new THREE.Group();
  root.add(pose);

  const trousers = finish(toon('#3a2a55'), 'cloth');
  const shoe = toon(shade(look.outfit, 0.45));
  const sole = toon('#f3efe6');

  // Legs: a hip, a knee and an ankle each.
  const knees: THREE.Group[] = [];
  const ankles: THREE.Group[] = [];
  const joint = (parent: THREE.Object3D, y: number) => {
    const j = new THREE.Group();
    j.position.y = y;
    parent.add(j);
    return j;
  };
  const legs = [-0.2, 0.2].map((x) => {
    const hip = joint(pose, HIP);
    hip.position.x = x;
    const knee = joint(hip, -THIGH);
    const ankle = joint(knee, -SHIN);
    knees.push(knee);
    ankles.push(ankle);
    addMesh(hip, limbShape(THIGH, 0.158), trousers).scale.set(parts.legs, 1, parts.legs);
    addMesh(knee, limbShape(SHIN - 0.08, 0.145, { cuff: SHIN - 0.1 }), trousers).scale.set(
      parts.legs,
      1,
      parts.legs,
    );
    if (parts.bigFeet) {
      // Big bunny feet, sticking out in front.
      addMesh(ankle, new THREE.SphereGeometry(0.16, 12, 10), fur, { z: 0.12 }).scale.set(
        1,
        0.5,
        1.7,
      );
    } else {
      const { upper, sole: under } = shoeShape();
      for (const [shape, material] of [
        [upper, shoe],
        [under, sole],
      ] as const) {
        const piece = addMesh(ankle, shape, material);
        piece.scale.set(parts.legs, 1, parts.legs);
        piece.castShadow = false;
      }
    }
    return hip;
  });
  const { width, height } = parts.build;

  const body = new THREE.Group();
  body.name = 'body';
  pose.add(body);
  const depth = 0.95 * (0.3 + 0.7 * width);
  const torso = {
    y: 1.05 * height,
    top: 1.7 * height,
    bottom: 0.4 * height + HIP - 0.55,
    front: 0.44 * depth * fit,
    half: 0.44 * 1.05 * width * fit,
  };
  addMesh(body, torsoShape(torso), outfit);
  addTopDetails(body, top, look.outfit, torso);
  // The seat of the trousers, under the hem.
  addMesh(pose, new THREE.SphereGeometry(1, 24, 14), trousers, { y: HIP - 0.02 }).scale.set(
    torso.half * 0.84,
    0.2,
    torso.front * 0.84,
  );
  // A fur bib peeks out of a tank top's neckline; any other top covers it.
  if (parts.chest && top === 'tank') {
    addMesh(body, new THREE.SphereGeometry(0.22, 14, 10), belly, {
      y: 1.42 * height,
      z: 0.3 * (0.3 + 0.7 * width),
    }).scale.set(0.9, 1.2, 0.45);
  }

  const elbows: THREE.Group[] = [];
  const UPPER_ARM = 0.27;
  const FOREARM = 0.28;
  const arms = [-1, 1].map((side) => {
    const shoulder = joint(body, 1.32 * height);
    shoulder.position.x = side * 0.47 * width * (1 + (fit - 1) * 0.7);
    shoulder.rotation.z = side * ARM_OUT;
    const elbow = joint(shoulder, -UPPER_ARM);
    elbow.rotation.x = ELBOW_REST;
    elbows.push(elbow);
    const wide = bare ? 1 : fit;
    // A short sleeve is looser than the arm that comes out of it.
    const upper =
      cut === 'short'
        ? limbShape(UPPER_ARM - 0.12, 0.14, { cuff: UPPER_ARM - 0.08, ball: 0.148 })
        : limbShape(UPPER_ARM, 0.13, { ball: 0.142 });
    addMesh(shoulder, upper, sleeve).scale.set(fit, 1, fit);
    addMesh(
      elbow,
      bare
        ? limbShape(FOREARM - 0.06, 0.112)
        : limbShape(FOREARM - 0.08, 0.122, { cuff: FOREARM - 0.1 }),
      bare ? fur : sleeve,
    ).scale.set(wide, 1, wide);
    addMesh(elbow, pawShape(side), fur, { y: -FOREARM });
    return shoulder;
  });
  // The right paw holds things (drinks); it counter-rotates to keep them upright.
  const hand = new THREE.Group();
  hand.position.set(0, -FOREARM - 0.08, 0.06);
  elbows[1]!.add(hand);
  /** Eye whites and pupils, squashed when drowsy and closed when asleep. */
  const eyes: THREE.Object3D[] = [];

  const head = new THREE.Group();
  head.name = 'head';
  // The head sits on the shoulders, whatever the build; a bigger head rides a little higher.
  head.position.y = 1.95 * height + (parts.head - 1) * 0.5;
  head.scale.setScalar(parts.head);
  body.add(head);
  const skull = new THREE.SphereGeometry(0.58, 40, 28);
  if (parts.marking === 'mask') baldUnderMask(skull);
  baldUnderHair(skull, look.hair ?? 'none');
  addMesh(head, skull, fur);
  addSnout(head, parts, belly);
  if (parts.marking === 'mask') {
    addMesh(head, new THREE.SphereGeometry(0.585, 40, 16), dark, { y: 0.1 }).scale.set(1, 0.3, 1);
  }

  for (const side of [-1, 1]) {
    // Eyes (hidden behind shades if worn)
    if (accessories.has('heartShades')) {
      addMesh(
        head,
        new THREE.ExtrudeGeometry(heartShape(), { depth: 0.05, bevelEnabled: false }),
        toon('#4b1f63'),
        {
          x: side * 0.21,
          y: 0.1,
          z: 0.55,
        },
      ).scale.setScalar(1.05);
    } else {
      eyes.push(
        addMesh(head, new THREE.SphereGeometry(0.13, 20, 14), finish(toon('#ffffff'), 'gloss'), {
          x: side * 0.21,
          y: 0.1,
          z: 0.5,
        }),
      );
      const pupil = addMesh(head, new THREE.SphereGeometry(0.07, 18, 12), pupilOf(parts.iris), {
        x: side * 0.21,
        y: 0.09,
        z: 0.61,
      });
      eyes.push(pupil);
      addMesh(
        pupil,
        new THREE.SphereGeometry(0.022, 8, 6),
        noOutline(new THREE.MeshBasicMaterial({ color: '#ffffff' })),
        {
          x: 0.025,
          y: 0.03,
          z: 0.05,
        },
      );
    }
    // Blush
    addMesh(
      head,
      new THREE.SphereGeometry(0.09, 10, 8),
      noOutline(toon(parts.accent, { transparent: true, opacity: 0.6 })),
      {
        x: side * 0.36,
        y: -0.12,
        z: 0.43,
      },
    ).scale.set(1, 0.6, 0.4);
    // Ears
    if (parts.ears === 'pointy') {
      const k = parts.earSize;
      const ear = addMesh(head, new THREE.ConeGeometry(0.2 * k, 0.4 * k, 12), fur, {
        x: side * 0.33,
        y: 0.45 + 0.05 * k,
      });
      ear.rotation.z = -side * 0.4;
      ear.name = 'ear';
      // No ear casts a shadow: with the sun low, they fall on the head and look like eyes.
      ear.castShadow = false;
      // Pink inside, and dark tips on a fox.
      addMesh(ear, new THREE.ConeGeometry(0.11 * k, 0.26 * k, 10), noOutline(toon(parts.accent)), {
        y: -0.03 * k,
        z: 0.07 * k,
      }).castShadow = false;
      if (parts.earTips) {
        addMesh(
          ear,
          new THREE.ConeGeometry(0.125 * k, 0.2 * k, 12),
          finish(toon(parts.earTips), 'fur'),
          {
            y: 0.135 * k,
          },
        ).castShadow = false;
      }
    } else if (parts.ears === 'long') {
      const ear = addMesh(head, new THREE.CapsuleGeometry(0.12, 0.55, 4, 10), fur, {
        x: side * 0.2,
        y: 0.8,
        z: -0.05,
      });
      ear.rotation.z = -side * 0.15;
      ear.castShadow = false;
      addMesh(ear, new THREE.CapsuleGeometry(0.06, 0.45, 4, 8), noOutline(toon(parts.accent)), {
        z: 0.07,
      }).castShadow = false;
    } else {
      const ear = addMesh(
        head,
        new THREE.SphereGeometry(0.19, 14, 10),
        parts.marking === 'mask' ? dark : fur,
        {
          x: side * 0.4,
          y: 0.45,
        },
      );
      ear.scale.set(parts.earSize, parts.earSize, 0.55 * parts.earSize);
      ear.name = 'ear';
      ear.castShadow = false;
    }
  }

  if (accessories.has('heartShades'))
    addMesh(head, new THREE.BoxGeometry(0.12, 0.03, 0.03), toon('#4b1f63'), { y: 0.15, z: 0.58 });
  if (accessories.has('dealerVisor')) {
    const visor = addMesh(
      head,
      new THREE.CylinderGeometry(0.62, 0.62, 0.1, 24, 1, true, -1.0, 2.0),
      noOutline(toon('#2fbf71', { transparent: true, opacity: 0.85, side: THREE.DoubleSide })),
      { y: 0.3 },
    );
    visor.rotation.x = -0.25;
  }
  if (accessories.has('bowTie')) {
    for (const side of [-1, 1]) {
      const wing = addMesh(body, new THREE.ConeGeometry(0.1, 0.18, 4), toon(PALETTE.gold), {
        x: side * 0.09,
        y: 1.48,
        z: 0.42,
      });
      wing.rotation.z = side * (Math.PI / 2);
    }
  }

  // From the shops in town: hair first, so a hat can sit on top of it.
  const hair = look.hair ?? 'none';
  const hairColor = look.hairColor ?? naturalHair(look.fur);
  addHair(head, hair, hairColor, look.hat);
  addFacialHair(head, look.facial ?? 'none', hairColor, parts.snout);
  addEyewear(head, eyewear, look.eyewearColor);
  addHat(head, look.hat ?? 'none', look.hatColor, hair);

  const tail = buildTail(pose, parts, fur, belly, dark);

  const phase = Math.random() * 10;
  let sitting = false;
  let sitLift = 0;
  /** Where in the stride it is, and when it last took part of one. */
  let step = phase;
  const manner = mannerOf(`${look.species}|${look.fur}|${look.outfit}|${look.hair ?? ''}`);
  let steppedAt = 0;
  const tip = new THREE.Quaternion();
  const aim = new THREE.Vector3();
  let emote: { kind: Emote; start: number } | null = null;
  // Seated: legs forward, body raised to chair height.
  const SIT_LIFT = 0.22;
  const SEAT_DROP = HIP - 0.55;
  const EMOTE_SECONDS = 1.6;
  const SIP_SECONDS = 0.7;
  let held: THREE.Object3D | null = null;
  let sipStart = -Infinity;
  let drunk = 0;
  let asleep = false;
  let gesture: { kind: Gesture; start: number } | null = null;
  const stance = { want: 0, crouch: 0, aim: false, at: 0 };

  /** Lean forward from the hips. */
  const lean = (angle: number) => {
    body.rotation.x = angle;
    body.position.z = -HIP * Math.sin(angle);
  };
  /** Knees over the edge of the seat (less so the lower it is), paws in the lap. */
  const sit = () => {
    const bend = THREE.MathUtils.clamp(0.6 + sitLift * 1.6, 0.6, 1.25);
    for (const leg of legs) leg.rotation.x = -1.45;
    for (const knee of knees) knee.rotation.x = bend;
    for (const ankle of ankles) ankle.rotation.x = 0.1;
    arms.forEach((arm, i) => arm.rotation.set(-0.75, 0, (i ? 1 : -1) * ARM_OUT));
    for (const elbow of elbows) elbow.rotation.set(-0.55, 0, 0);
    body.position.set(0, 0, 0);
    body.rotation.set(0, 0, 0);
  };

  /** Put a paw at a spot (in the root's space), or as near as the arm can get. */
  const reachFor = (i: 0 | 1, x: number, y: number, z: number) => {
    const way = aim
      .set(x, y, z)
      .sub(body.position)
      .applyQuaternion(tip.copy(body.quaternion).invert())
      .sub(arms[i]!.position);
    const bend = Math.acos(Math.min(1, way.length() / (UPPER_ARM + FOREARM)));
    elbows[i]!.rotation.set(-2 * bend, 0, 0);
    arms[i]!.quaternion.setFromUnitVectors(DOWN, way.normalize()).multiply(
      tip.setFromAxisAngle(ACROSS, bend),
    );
  };

  /** Holding a drink and sipping it, drunk wobble, and napping, on top of any pose. */
  const overlay = (time: number) => {
    const sipT = (time - sipStart) / SIP_SECONDS;
    const sipping = held && sipT >= 0 && sipT < 1 ? Math.sin(sipT * Math.PI) : 0;
    if (held) {
      if (stance.aim && !sitting) {
        // A blaster: side on to it, one paw on the grip and the other under the barrel.
        body.rotation.y = 0.45;
        head.rotation.y = -0.45;
        const y = 1.2 * height;
        const front = torso.front;
        if (held.userData.gun) {
          // A gun: out past the shoulder, so it can be seen from behind.
          reachFor(1, 0.5, y + 0.12, front + 0.12);
          reachFor(0, 0.42, y + 0.08, front + 0.36);
        } else {
          reachFor(1, 0.17, y, front + 0.04);
          reachFor(0, 0.13, y - 0.02, front + 0.3);
        }
      } else {
        // Held in front with the elbow bent.
        arms[1]!.rotation.set(lerp(-0.4, -2.2, sipping), 0, lerp(ARM_OUT, -0.3, sipping));
        elbows[1]!.rotation.set(lerp(-0.95, -0.45, sipping), 0, 0);
      }
      // Keep the glass upright, then tip it toward the mouth mid-sip.
      hand.quaternion
        .copy(body.quaternion)
        .multiply(arms[1]!.quaternion)
        .multiply(elbows[1]!.quaternion)
        .invert()
        .multiply(tip.setFromAxisAngle(ACROSS, -1.3 * sipping));
      head.rotation.x -= 0.25 * sipping;
    }
    const k = Math.min(1, drunk / 100);
    if (asleep) {
      // Nodded off on the spot: slumped, eyes shut, slow breathing.
      pose.rotation.x = 0.28;
      head.rotation.x = 0.55 + Math.sin(time * 1.4) * 0.04;
      head.rotation.z = 0.25;
      for (const e of eyes) e.scale.y = 0.12;
      return;
    }
    if (k > 0.05) {
      pose.rotation.z = Math.sin(time * 1.6 + phase) * 0.13 * k;
      pose.rotation.x = Math.sin(time * 1.1 + phase) * 0.05 * k;
      head.rotation.z += Math.sin(time * 1.3 + phase) * 0.22 * k;
    }
    // Heavy eyelids as the drinks add up.
    const droop = THREE.MathUtils.smoothstep(k, 0.3, 1) * 0.6;
    for (const e of eyes) e.scale.y = 1 - droop;
  };

  trimShadows(root);
  mergePieces(body);
  mergePieces(head, eyes);
  return {
    root,
    head,
    arms,
    legs,
    elbows,
    knees,
    setSitting(value, lift = SIT_LIFT) {
      // Sat down, the body's as low on the seat as its legs are short.
      pose.position.y = value ? lift - SEAT_DROP : 0;
      if (value) sitLift = lift;
      if (value === sitting) return;
      sitting = value;
      head.rotation.y = 0;
      if (value) sit();
      else {
        for (const joint of [...legs, ...knees, ...ankles]) joint.rotation.x = 0;
        for (const arm of arms) arm.rotation.x = 0;
        for (const elbow of elbows) elbow.rotation.x = ELBOW_REST;
      }
    },
    playEmote(kind, time) {
      emote = { kind, start: time };
    },
    hold(item) {
      if (held) hand.remove(held);
      held = item;
      if (item) hand.add(item);
      if (!item) {
        hand.rotation.set(0, 0, 0);
        arms[1]!.rotation.z = ARM_OUT;
      }
    },
    sip(time) {
      sipStart = time;
    },
    setDrunk(level, isAsleep) {
      drunk = level;
      asleep = isAsleep;
    },
    gesture(kind, time) {
      gesture = { kind, start: time };
    },
    setStance(crouch, aim) {
      stance.want = crouch;
      stance.aim = aim;
    },
    animate(time, speed) {
      tail.rotation.y = Math.sin(time * 3 + phase) * 0.3;
      pose.rotation.set(0, 0, 0);
      const e = emote && time - emote.start < EMOTE_SECONDS ? emote : null;
      if (!e) emote = null;
      if (sitting) {
        sit();
        head.rotation.z = Math.sin(time * 1.5 + phase) * 0.05;
        head.rotation.x = 0;
        if (e) {
          arms[1]!.rotation.x = -2.5;
          elbows[1]!.rotation.set(-0.35, 0, Math.sin(time * 14) * 0.45);
        }
        overlay(time);
        return;
      }
      if (speed > 0.05) {
        // Only moving uses up time here, as some callers pose the body twice in a frame.
        step += cadence(speed, manner) * Math.min(0.1, Math.max(0, time - steppedAt));
        steppedAt = time;
      }
      const stride = strideAt(step, speed, manner);
      stride.legs.forEach((l, i) => {
        legs[i]!.rotation.x = l.hip;
        knees[i]!.rotation.x = l.knee;
        ankles[i]!.rotation.x = l.ankle;
      });
      // Standing about: breathing, and shifting from foot to foot.
      const idle = 1 - Math.min(speed, 1);
      const breath = Math.sin(time * 2 + phase) * idle;
      const hang = ARM_OUT * lerp(manner.wide, 1, idle);
      arms.forEach((arm, i) => {
        const side = i ? 1 : -1;
        arm.rotation.set(stride.arms[i]! + 0.03 * breath, 0, side * (hang + 0.015 * breath));
        elbows[i]!.rotation.set(stride.elbows[i]!, 0, 0);
      });
      body.position.set(stride.sway, 0.012 * breath + stride.bounce, 0);
      body.rotation.set(0, stride.twist, Math.sin(time * 0.7 + phase) * 0.02 * idle + stride.roll);
      lean(stride.lean);

      // Emotes play on top of the walk/idle pose, then everything resets.
      pose.position.y = stride.lift;
      // Looking where it's going, whatever the shoulders are doing.
      head.rotation.set(
        0 + stride.nod - stride.lean * 0.6,
        0 - stride.twist,
        0 - stride.roll * 0.7,
      );
      const g = gesture && time - gesture.start < GESTURE_SECONDS[gesture.kind] ? gesture : null;
      if (g) {
        const t = (time - g.start) / GESTURE_SECONDS[g.kind];
        const ease = Math.sin(t * Math.PI); // in and back out
        if (g.kind === 'deal') {
          // Three quick flicks of the right paw toward the players.
          const flick = Math.abs(Math.sin(t * Math.PI * 3));
          arms[1]!.rotation.x = -0.95 * ease - flick * 0.4;
          arms[1]!.rotation.z = ARM_OUT - 0.4 * Math.sin(t * Math.PI * 3) * ease;
          elbows[1]!.rotation.x = ELBOW_REST - 0.9 * ease * (1 - flick);
        } else if (g.kind === 'slap') {
          // Wind up, then a big open-paw swipe across, the whole body turning into it.
          const swing = t < 0.35 ? -t / 0.35 : (t - 0.35) / 0.65;
          arms[1]!.rotation.x = -1.5 * ease;
          arms[1]!.rotation.z = ARM_OUT + 1.4 * swing * ease;
          pose.rotation.y = -0.6 * swing * ease;
        } else if (g.kind === 'jab' || g.kind === 'cross') {
          // Fists up, and one of them straight out, the shoulder going with it.
          const i = g.kind === 'jab' ? 0 : 1;
          const side = i ? 1 : -1;
          const out = Math.sin(Math.min(1, t * 1.6) * Math.PI);
          arms[1 - i]!.rotation.set(-0.9 * ease, 0, -side * ARM_OUT);
          elbows[1 - i]!.rotation.x = lerp(ELBOW_REST, -1.9, ease);
          arms[i]!.rotation.set(-1.5 * ease, 0, side * ARM_OUT * (1 - out));
          elbows[i]!.rotation.x = lerp(-1.6 * ease, -0.05, out);
          pose.rotation.y = side * 0.45 * out;
          pose.rotation.x = 0.12 * out;
        } else if (g.kind === 'flinch') {
          // Rocked back, head snapping round.
          pose.rotation.x = -0.3 * ease;
          head.rotation.x = -0.35 * ease;
          head.rotation.y = 0.5 * ease;
          arms[0]!.rotation.z = -ARM_OUT - 0.5 * ease;
          arms[1]!.rotation.z = ARM_OUT + 0.5 * ease;
        } else if (g.kind === 'spin') {
          // One big sweep, as if setting the wheel going.
          arms[1]!.rotation.x = -1.3 * ease;
          arms[1]!.rotation.z = ARM_OUT - 1.2 * Math.sin(t * Math.PI * 2) * ease;
          head.rotation.y = -0.4 * ease;
        } else {
          // Both paws reach out and rake the chips in.
          arms[0]!.rotation.x = arms[1]!.rotation.x = -1.4 * ease;
          arms[0]!.rotation.z = -ARM_OUT - 0.6 * ease * (1 - t);
          arms[1]!.rotation.z = ARM_OUT + 0.6 * ease * (1 - t);
          // Reaching out straight, then drawing the paws back.
          for (const elbow of elbows) elbow.rotation.x = ELBOW_REST - 0.9 * ease * t;
          pose.rotation.x = 0.12 * ease;
        }
      } else gesture = null;
      // Paintball: down on one knee, and/or the blaster up at the shoulder.
      const dt = Math.min(0.1, Math.max(0, time - stance.at));
      stance.at = time;
      stance.crouch += (stance.want - stance.crouch) * Math.min(1, dt * 12);
      const c = stance.crouch;
      if (c > 0.01) {
        // The front leg out ahead, the back knee down, a lean forward; a shuffle if moving.
        const shuffle = Math.sin(step) * 0.2 * Math.min(speed / 2, 1);
        const kneel = [
          { hip: -1.35 + shuffle, knee: 1.35 - shuffle, ankle: 0 },
          { hip: 0.12 - shuffle, knee: 1.4, ankle: 0.1 },
        ];
        for (const [i, k] of kneel.entries()) {
          for (const [joint, angle] of [
            [legs[i]!, k.hip],
            [knees[i]!, k.knee],
            [ankles[i]!, k.ankle],
          ] as const)
            joint.rotation.x = lerp(joint.rotation.x, angle, c);
        }
        pose.position.y = lerp(pose.position.y, -0.25, c);
        lean(Math.max(stride.lean, 0.2 * c));
      }
      if (stance.aim && !g) {
        // Both paws on the blaster, held out in front.
        arms[0]!.rotation.set(-1.2, 0, 0.5);
        arms[1]!.rotation.set(-1.3, 0, -0.1);
        for (const elbow of elbows) elbow.rotation.x = -0.25;
      }
      if (!e) return overlay(time);
      const t = (time - e.start) / EMOTE_SECONDS; // 0 → 1
      switch (e.kind) {
        case 'wave':
          arms[1]!.rotation.x = -2.6;
          arms[1]!.rotation.z = 0.35;
          elbows[1]!.rotation.set(-0.3, 0, Math.sin(time * 14) * 0.55);
          break;
        case 'cheer':
        case 'heart':
          // Two happy hops with both arms up.
          pose.position.y = Math.abs(Math.sin(t * Math.PI * 2)) * 0.45;
          // Legs tucked up at the top of each hop.
          legs.forEach((l) => (l.rotation.x = -pose.position.y * 1.1));
          knees.forEach((k) => (k.rotation.x = pose.position.y * 2.4));
          arms[0]!.rotation.x = arms[1]!.rotation.x = -2.8;
          break;
        case 'laugh':
          head.rotation.z = Math.sin(time * 20) * 0.15;
          pose.position.y = Math.abs(Math.sin(time * 20)) * 0.06;
          break;
        case 'cry':
          head.rotation.x = 0.35;
          // Paws up to the eyes.
          arms[0]!.rotation.set(-2.05, 0, 0.1);
          arms[1]!.rotation.set(-2.05, 0, -0.1);
          for (const elbow of elbows) elbow.rotation.x = -0.6 + Math.sin(time * 12) * 0.08;
          break;
        case 'angry':
          pose.position.y = Math.abs(Math.sin(time * 25)) * 0.08;
          arms[0]!.rotation.z = -1.1;
          arms[1]!.rotation.z = 1.1;
          // Fists on hips.
          elbows[0]!.rotation.set(-0.3, 0, 1.6);
          elbows[1]!.rotation.set(-0.3, 0, -1.6);
          break;
      }
      overlay(time);
    },
  };
}

/** Black in the cartoon look; an iris of this color round the pupil in the realistic one. */
function pupilOf(iris: string): THREE.Material {
  const m = finish(noOutline(new THREE.MeshBasicMaterial({ color: PALETTE.ink })), 'iris');
  m.userData.iris = iris;
  return m;
}

/** The muzzle, nose and any whiskers or teeth: the quickest way to tell species apart. */
function addSnout(head: THREE.Object3D, parts: SpeciesParts, belly: THREE.Material): void {
  const pink = finish(toon('#ff6f9a'), 'gloss');
  const dark = finish(toon(PALETTE.ink), 'gloss');
  switch (parts.snout) {
    case 'long': {
      // A fox's pointed snout, pale underneath, with a black nose on the tip.
      const snout = addMesh(head, new THREE.ConeGeometry(0.2, 0.5, 16), belly, {
        y: -0.14,
        z: 0.62,
      });
      snout.rotation.x = Math.PI / 2;
      snout.scale.set(1.2, 1, 0.85);
      addMesh(head, new THREE.SphereGeometry(0.07, 12, 8), dark, { y: -0.13, z: 0.88 });
      break;
    }
    case 'pointed': {
      // A raccoon's shorter, sharper nose.
      const snout = addMesh(head, new THREE.ConeGeometry(0.17, 0.36, 14), belly, {
        y: -0.15,
        z: 0.6,
      });
      snout.rotation.x = Math.PI / 2;
      addMesh(head, new THREE.SphereGeometry(0.065, 12, 8), dark, { y: -0.15, z: 0.79 });
      break;
    }
    case 'round':
      // A bear's big round muzzle and big dark nose.
      addMesh(head, new THREE.SphereGeometry(0.31, 20, 14), belly, { y: -0.17, z: 0.43 }).scale.set(
        1.25,
        0.9,
        0.85,
      );
      addMesh(head, new THREE.SphereGeometry(0.11, 14, 10), dark, { y: -0.06, z: 0.7 }).scale.set(
        1.3,
        0.85,
        0.8,
      );
      break;
    default:
      // Cats and bunnies: a small soft muzzle and a little pink nose.
      addMesh(head, new THREE.SphereGeometry(0.25, 20, 14), belly, { y: -0.17, z: 0.43 }).scale.set(
        1.25,
        0.82,
        0.8,
      );
      if (parts.snout === 'button') {
        // A small upside-down triangle nose.
        const nose = addMesh(head, new THREE.ConeGeometry(0.07, 0.08, 3), pink, {
          y: -0.07,
          z: 0.64,
        });
        nose.rotation.set(Math.PI / 2, 0, Math.PI);
      } else {
        addMesh(head, new THREE.SphereGeometry(0.06, 12, 8), pink, { y: -0.08, z: 0.64 });
      }
  }
  if (parts.teeth) {
    for (const side of [-1, 1]) {
      addMesh(head, new THREE.BoxGeometry(0.07, 0.1, 0.03), toon('#ffffff'), {
        x: side * 0.038,
        y: -0.27,
        z: 0.6,
      });
    }
  }
  if (parts.whiskers) {
    const line = noOutline(new THREE.MeshBasicMaterial({ color: PALETTE.ink }));
    for (const side of [-1, 1]) {
      for (const tilt of [-0.18, 0, 0.18]) {
        const w = addMesh(head, new THREE.CylinderGeometry(0.005, 0.005, 0.42, 4), line, {
          x: side * 0.42,
          y: -0.15 + tilt * 0.35,
          z: 0.5,
        });
        w.rotation.z = Math.PI / 2 + side * tilt;
        w.rotation.y = side * 0.35;
        w.castShadow = false;
      }
    }
  }
}

/** Tails: an S-curl (cat), a big brush with a pale tip (fox), a ringed brush (raccoon), a puff or a stub. */
function buildTail(
  pose: THREE.Object3D,
  parts: SpeciesParts,
  fur: THREE.Material,
  belly: THREE.Material,
  dark: THREE.Material,
): THREE.Object3D {
  if (parts.tail === 'puff')
    return addMesh(pose, new THREE.SphereGeometry(0.17, 12, 10), belly, { y: 0.85, z: -0.42 });
  if (parts.tail === 'stub')
    return addMesh(pose, new THREE.SphereGeometry(0.13, 12, 10), fur, { y: 0.8, z: -0.42 });
  const points =
    parts.tail === 'curl'
      ? [
          [0, 0.8, -0.35],
          [0, 0.82, -0.72],
          [0.1, 1.2, -0.85],
          [-0.05, 1.5, -0.7],
          [0.08, 1.7, -0.82],
        ]
      : [
          [0, 0.8, -0.35],
          [0, 0.85, -0.78],
          [0, 1.25, -0.95],
          [0.1, 1.6, -0.8],
        ];
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const radius = parts.tail === 'curl' ? 0.07 : parts.tail === 'bushy' ? 0.17 : 0.14;
  const tail = addMesh(pose, new THREE.TubeGeometry(curve, 28, radius, 14), fur);
  const end = curve.getPoint(1);
  // Round off the end (in the tip color for a fox).
  addMesh(
    tail,
    new THREE.SphereGeometry(radius * 1.15, 12, 10),
    parts.tailTip ? finish(toon(parts.tailTip), 'fur') : fur,
    {
      x: end.x,
      y: end.y,
      z: end.z,
    },
  );
  if (parts.tail === 'ringed') {
    // Dark rings along a raccoon's tail.
    for (const t of [0.3, 0.55, 0.8]) {
      const p = curve.getPoint(t);
      const ring = addMesh(
        tail,
        new THREE.TorusGeometry(radius * 1.02, radius * 0.35, 8, 16),
        dark,
        {
          x: p.x,
          y: p.y,
          z: p.z,
        },
      );
      ring.lookAt(ring.position.clone().add(curve.getTangent(t)));
    }
  }
  return tail;
}
