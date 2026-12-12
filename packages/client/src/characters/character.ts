/**
 * Builds an animated cartoon critter from an avatar description.
 *
 * Origin is at the feet, facing +z. Body parts hang off pivots so walking,
 * idling and (later) sitting are just rotations; no skeletal animation or
 * external model files needed.
 */
import type { Avatar, Emote } from '@chip-chums/shared';
import * as THREE from 'three';
import { PALETTE, addMesh, noOutline, toon } from '../style/toon';
import { SPECIES_PARTS, bellyColor, type AccessoryId } from './parts';

export interface CharacterLook extends Avatar {
  accessories?: AccessoryId[];
}

export interface CharacterRig {
  root: THREE.Group;
  head: THREE.Group;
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
}

function heartShape(): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0, -0.12);
  s.bezierCurveTo(-0.26, 0.04, -0.22, 0.26, -0.08, 0.24);
  s.bezierCurveTo(-0.03, 0.23, 0, 0.18, 0, 0.14);
  s.bezierCurveTo(0, 0.18, 0.03, 0.23, 0.08, 0.24);
  s.bezierCurveTo(0.22, 0.26, 0.26, 0.04, 0, -0.12);
  return s;
}

export function buildCharacter(look: CharacterLook): CharacterRig {
  const parts = SPECIES_PARTS[look.species];
  const accessories = new Set(look.accessories ?? []);
  const fur = toon(look.fur);
  const belly = toon(bellyColor(look.fur));
  const outfit = toon(look.outfit);
  const dark = toon(PALETTE.ink);

  const root = new THREE.Group();
  root.name = `character-${look.species}`;
  // Everything visible hangs off `pose`, so animations can lift or tilt the
  // whole body while the controller owns root's position.
  const pose = new THREE.Group();
  root.add(pose);

  // Legs on hip pivots.
  const legs = [-0.2, 0.2].map((x) => {
    const hip = new THREE.Group();
    hip.position.set(x, 0.55, 0);
    pose.add(hip);
    addMesh(hip, new THREE.CapsuleGeometry(0.15, 0.3, 4, 10), toon('#3a2a55'), { y: -0.28 });
    return hip;
  });

  const body = new THREE.Group();
  body.name = 'body';
  pose.add(body);
  addMesh(body, new THREE.CapsuleGeometry(0.44, 0.42, 6, 16), outfit, { y: 1.05 }).scale.set(
    1.05,
    1,
    0.95,
  );

  const arms = [-1, 1].map((side) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.48, 1.3, 0);
    shoulder.rotation.z = side * 0.35;
    body.add(shoulder);
    addMesh(shoulder, new THREE.CapsuleGeometry(0.13, 0.36, 4, 10), outfit, { y: -0.25 });
    addMesh(shoulder, new THREE.SphereGeometry(0.15, 12, 10), fur, { y: -0.52 });
    return shoulder;
  });
  // The right paw holds things (drinks); it counter-rotates to keep them upright.
  const hand = new THREE.Group();
  hand.position.set(0, -0.6, 0.06);
  arms[1]!.add(hand);
  /** Eye whites and pupils, squashed when drowsy and closed when asleep. */
  const eyes: THREE.Object3D[] = [];

  const head = new THREE.Group();
  head.name = 'head';
  head.position.y = 1.95;
  body.add(head);
  addMesh(head, new THREE.SphereGeometry(0.58, 28, 20), fur);
  addMesh(head, new THREE.SphereGeometry(0.27, 20, 14), belly, { y: -0.16, z: 0.42 }).scale.set(
    1.25,
    0.85,
    0.8,
  );
  addMesh(head, new THREE.SphereGeometry(0.075, 12, 8), toon('#ff6f9a'), { y: -0.07, z: 0.64 });
  if (parts.marking === 'mask') {
    addMesh(head, new THREE.SphereGeometry(0.585, 28, 12), dark, { y: 0.1 }).scale.set(1, 0.3, 1);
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
        addMesh(head, new THREE.SphereGeometry(0.13, 16, 12), toon('#ffffff'), {
          x: side * 0.21,
          y: 0.1,
          z: 0.5,
        }),
      );
      const pupil = addMesh(
        head,
        new THREE.SphereGeometry(0.07, 12, 8),
        noOutline(new THREE.MeshBasicMaterial({ color: PALETTE.ink })),
        {
          x: side * 0.21,
          y: 0.09,
          z: 0.61,
        },
      );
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
      const ear = addMesh(head, new THREE.ConeGeometry(0.2, 0.4, 12), fur, {
        x: side * 0.33,
        y: 0.5,
      });
      ear.rotation.z = -side * 0.4;
    } else if (parts.ears === 'long') {
      const ear = addMesh(head, new THREE.CapsuleGeometry(0.12, 0.55, 4, 10), fur, {
        x: side * 0.2,
        y: 0.8,
        z: -0.05,
      });
      ear.rotation.z = -side * 0.15;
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
      ear.scale.z = 0.55;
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

  let tail: THREE.Object3D;
  if (parts.tail === 'curl' || parts.tail === 'bushy') {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.8, -0.35),
      new THREE.Vector3(0, 0.85, -0.75),
      new THREE.Vector3(0, 1.25, -0.9),
      new THREE.Vector3(0.1, 1.6, -0.75),
    ]);
    tail = addMesh(
      pose,
      new THREE.TubeGeometry(curve, 20, parts.tail === 'bushy' ? 0.13 : 0.08, 8),
      fur,
    );
  } else {
    tail = addMesh(pose, new THREE.SphereGeometry(0.17, 12, 10), belly, { y: 0.85, z: -0.42 });
  }

  const phase = Math.random() * 10;
  let sitting = false;
  let emote: { kind: Emote; start: number } | null = null;
  // Seated: legs forward, body raised to chair height.
  const SIT_LIFT = 0.22;
  const EMOTE_SECONDS = 1.6;
  const SIP_SECONDS = 0.7;
  let held: THREE.Object3D | null = null;
  let sipStart = -Infinity;
  let drunk = 0;
  let asleep = false;

  /** Holding a drink and sipping it, drunk wobble, and napping, on top of any pose. */
  const overlay = (time: number) => {
    const sipT = (time - sipStart) / SIP_SECONDS;
    const sipping = held && sipT >= 0 && sipT < 1 ? Math.sin(sipT * Math.PI) : 0;
    if (held) {
      const rest = sitting ? -0.9 : -1.1;
      arms[1]!.rotation.x = rest + (-2.5 - rest) * sipping;
      arms[1]!.rotation.z = 0.35 - 0.6 * sipping;
      // Keep the glass upright, then tip it toward the mouth mid-sip.
      hand.rotation.x = -arms[1]!.rotation.x - 1.3 * sipping;
      hand.rotation.z = -arms[1]!.rotation.z;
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

  return {
    root,
    head,
    setSitting(value, lift = SIT_LIFT) {
      pose.position.y = value ? lift : 0;
      if (value === sitting) return;
      sitting = value;
      for (const leg of legs) leg.rotation.x = value ? -Math.PI / 2 : 0;
      for (const arm of arms) arm.rotation.x = value ? -0.9 : 0;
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
        arms[1]!.rotation.z = 0.35;
      }
    },
    sip(time) {
      sipStart = time;
    },
    setDrunk(level, isAsleep) {
      drunk = level;
      asleep = isAsleep;
    },
    animate(time, speed) {
      tail.rotation.y = Math.sin(time * 3 + phase) * 0.3;
      pose.rotation.set(0, 0, 0);
      const e = emote && time - emote.start < EMOTE_SECONDS ? emote : null;
      if (!e) emote = null;
      if (sitting) {
        head.rotation.z = Math.sin(time * 1.5 + phase) * 0.05;
        head.rotation.x = 0;
        arms[1]!.rotation.x = e ? -2.4 + Math.sin(time * 14) * 0.25 : -0.9;
        overlay(time);
        return;
      }
      const walk = Math.min(speed / 6, 1);
      const s = Math.sin(time * 11 + phase);
      legs[0]!.rotation.x = s * 0.7 * walk;
      legs[1]!.rotation.x = -s * 0.7 * walk;
      arms[0]!.rotation.x = -s * 0.6 * walk;
      arms[1]!.rotation.x = s * 0.6 * walk;
      body.position.y = Math.abs(s) * 0.09 * walk + Math.sin(time * 2 + phase) * 0.025 * (1 - walk);

      // Emotes play on top of the walk/idle pose, then everything resets.
      pose.position.y = 0;
      head.rotation.set(0, 0, 0);
      arms[0]!.rotation.z = -0.35;
      arms[1]!.rotation.z = 0.35;
      if (!e) return overlay(time);
      const t = (time - e.start) / EMOTE_SECONDS; // 0 → 1
      switch (e.kind) {
        case 'wave':
          arms[1]!.rotation.x = -2.6;
          arms[1]!.rotation.z = 0.35 + Math.sin(time * 14) * 0.4;
          break;
        case 'cheer':
        case 'heart':
          // Two happy hops with both arms up.
          pose.position.y = Math.abs(Math.sin(t * Math.PI * 2)) * 0.45;
          arms[0]!.rotation.x = arms[1]!.rotation.x = -2.8;
          break;
        case 'laugh':
          head.rotation.z = Math.sin(time * 20) * 0.15;
          pose.position.y = Math.abs(Math.sin(time * 20)) * 0.06;
          break;
        case 'cry':
          head.rotation.x = 0.35;
          arms[0]!.rotation.x = arms[1]!.rotation.x = -2.0;
          break;
        case 'angry':
          pose.position.y = Math.abs(Math.sin(time * 25)) * 0.08;
          arms[0]!.rotation.z = -1.1;
          arms[1]!.rotation.z = 1.1;
          break;
      }
      overlay(time);
    },
  };
}
