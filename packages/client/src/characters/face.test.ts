import { SPECIES, TOPS } from '@chip-chums/shared';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildCharacter } from './character';
import { bottomsFor } from './clothes';
import { skullShape } from './face';

const look = { species: 'cat', fur: '#ff9f3a', outfit: '#3cc6c0' } as const;
/** A second of standing about, so a change of mood has settled. */
const settle = (rig: ReturnType<typeof buildCharacter>, from = 0) => {
  for (let t = from; t < from + 1; t += 1 / 60) rig.animate(t, 0);
};

describe('faces', () => {
  it.each(SPECIES)('gives a %s eyes, lids, brows, a mouth and a jaw', (species) => {
    const { head } = buildCharacter({ ...look, species });
    const count = (name: string) => head.children.filter((o) => o.name === name).length;
    expect(count('iris')).toBe(2);
    expect(count('lid')).toBe(3); // an upper each, and both the lower ones
    expect(count('brow')).toBe(2);
    expect(count('lip')).toBe(2); // smiling and not
    expect(count('jaw')).toBe(1);
  });

  it('keeps its pupils from far off, as long as the whites of its eyes', () => {
    const irises = buildCharacter(look).head.children.filter((o) => o.name === 'iris');
    expect(irises).toHaveLength(2);
    for (const iris of irises) {
      expect(iris.userData.small).toBeUndefined();
      expect(iris.userData.sizeAs).toBeGreaterThan(0.2);
    }
  });

  it('has its face on before it’s ever animated', () => {
    const { head } = buildCharacter(look);
    const lips = head.children.filter((o) => o.name === 'lip');
    expect(lips.map((l) => l.visible)).toEqual([true, false]);
  });

  it('opens its mouth to talk, and shuts it after', () => {
    const rig = buildCharacter(look);
    const jaw = rig.head.getObjectByName('jaw')!;
    settle(rig);
    expect(jaw.rotation.x).toBeCloseTo(0, 2);
    rig.root.userData.say = 1; // (as showBubble does)
    let widest = 0;
    for (let t = 1; t < 2; t += 1 / 60) {
      rig.animate(t, 0);
      widest = Math.max(widest, jaw.rotation.x);
    }
    expect(widest).toBeGreaterThan(0.1);
    settle(rig, 2.1);
    expect(jaw.rotation.x).toBeCloseTo(0, 2);
  });

  it('scowls when angry, and shows only one mouth at a time', () => {
    const rig = buildCharacter(look);
    const [left, right] = rig.head.children.filter((o) => o.name === 'brow');
    const lips = rig.head.children.filter((o) => o.name === 'lip');
    settle(rig);
    const calm = right!.rotation.z;
    expect(lips.map((l) => l.visible)).toEqual([true, false]);
    rig.setMood('angry');
    settle(rig, 1);
    // The inner ends pulled down: the outer ones are nearer the ears on each side.
    expect(right!.rotation.z).toBeGreaterThan(calm + 0.1);
    expect(left!.rotation.z).toBeCloseTo(-right!.rotation.z);
    expect(lips.map((l) => l.visible)).toEqual([false, true]);
  });

  it('shuts its eyes to sleep', () => {
    const rig = buildCharacter(look);
    const lid = rig.head.children.find((o) => o.name === 'lid')!;
    settle(rig);
    rig.setDrunk(100, true);
    rig.animate(1.01, 0);
    expect(lid.rotation.x).toBeGreaterThan(0.5);
  });

  it('keeps the head round where hats and hair sit', () => {
    const p = skullShape(0.86).getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(p, i);
      expect(Number.isFinite(v.length())).toBe(true);
      if (v.y > 0.45) expect(v.length()).toBeCloseTo(0.58, 1);
      expect(v.length()).toBeLessThan(0.63);
    }
  });
});

describe('hands and trousers', () => {
  it('makes a fist to throw a punch, and opens it again', () => {
    const rig = buildCharacter(look);
    const open = () => rig.elbows.map((e) => e.children.map((o) => o.visible));
    rig.animate(1, 0);
    const before = open();
    rig.gesture('jab', 1);
    rig.animate(1.1, 0);
    expect(open()).not.toEqual(before);
    rig.animate(2, 0);
    expect(open()).toEqual(before);
  });

  it('holds the wheel to drive, with its tail out of the way, and lets go to get out', () => {
    const rig = buildCharacter(look);
    rig.setSitting(true, 0);
    rig.drive(new THREE.Vector3(0, 1, 0.45));
    rig.animate(1, 0);
    rig.root.updateMatrixWorld(true);
    rig.elbows.forEach((elbow, i) => {
      const paw = elbow.localToWorld(new THREE.Vector3(0, -0.29, 0));
      expect(paw.distanceTo(new THREE.Vector3(i ? 0.2 : -0.2, 1, 0.39))).toBeLessThan(0.12);
    });
    const hidden = () => rig.root.children[0]!.children.filter((o) => !o.visible).length;
    expect(hidden()).toBe(1);
    rig.setSitting(false);
    expect(hidden()).toBe(0);
  });

  it('dresses everyone for their top, the same way every time', () => {
    for (const top of TOPS) {
      const b = bottomsFor(top, '#3cc6c0', 'cat#ff9f3a');
      expect(bottomsFor(top, '#3cc6c0', 'cat#ff9f3a')).toEqual(b);
      expect(b.color).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(bottomsFor('suit', '#26262e', 'x').shoe).toBe('oxford');
    const cuts = new Set([...'abcdefghijkl'].map((w) => bottomsFor('tee', '#3cc6c0', w).cut));
    expect(cuts.size).toBeGreaterThan(1);
  });
});
