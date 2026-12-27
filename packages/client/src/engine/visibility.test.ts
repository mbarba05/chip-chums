import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { OUTSIDE, Visibility, passes, roomOf, seenBetween, type Building } from './visibility';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const box = (a: THREE.Vector3, b: THREE.Vector3) => new THREE.Box3(a, b);

/** One room, 20 across, with a door in its front wall (at z = 10). */
const building: Building = {
  rooms: [{ id: 'room', inside: box(v(-10, -2, -10), v(10, 6, 10)) }],
  shell: [box(v(-10.5, -2, -10.5), v(10.5, 6.5, 10.5))],
  openings: [{ between: ['room', OUTSIDE], box: box(v(-1, 0, 10), v(1, 3, 10.5)) }],
};

describe('which room something is in', () => {
  it('tells indoors from out, and is not sure about the walls', () => {
    expect(roomOf(building, box(v(0, 0, 0), v(1, 1, 1)))).toBe('room');
    expect(roomOf(building, box(v(0, 0, 20), v(1, 1, 21)))).toBe(OUTSIDE);
    expect(roomOf(building, box(v(9, 0, 0), v(12, 1, 1)))).toBeNull();
  });
});

describe('lines of sight', () => {
  const door = building.openings[0]!.box;

  it('pass through the door, or near enough for something big', () => {
    expect(passes(v(0, 1, 0), v(0, 1, 20), door, 0)).toBe(true);
    expect(passes(v(5, 1, 0), v(5, 1, 20), door, 0)).toBe(false);
    expect(passes(v(5, 1, 0), v(5, 1, 20), door, 4.5)).toBe(true);
    expect(passes(v(0, 9, 0), v(0, 9, 20), door, 0)).toBe(false);
  });

  it('stop at the end', () => {
    expect(passes(v(0, 1, 0), v(0, 1, 5), door, 0)).toBe(false);
  });

  it('go anywhere within a room, but only by the door between two', () => {
    expect(seenBetween(building, v(9, 1, 0), 'room', v(-9, 1, 0), 'room', 0)).toBe(true);
    expect(seenBetween(building, v(0, 1, 0), 'room', v(0, 1, 20), OUTSIDE, 0)).toBe(true);
    expect(seenBetween(building, v(8, 1, 0), 'room', v(8, 1, 20), OUTSIDE, 0)).toBe(false);
  });
});

describe('leaving out what cannot be seen', () => {
  const ball = (at: THREE.Vector3, r = 0.5) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(r));
    mesh.position.copy(at);
    mesh.castShadow = true;
    return mesh;
  };
  const build = () => {
    const scene = new THREE.Scene();
    const things = {
      near: ball(v(8, 1, 2)),
      byDoor: ball(v(0, 1, 20)),
      behindWall: ball(v(9, 1, 20)),
      speck: ball(v(-8, 1, 0), 0.01),
      critter: new THREE.Group(),
    };
    things.critter.userData.animal = true;
    things.critter.position.set(14, 0, 25);
    things.critter.add(ball(v(0, 1, 0)));
    scene.add(...Object.values(things));
    const sight = new Visibility(scene, building);
    /** What's drawn, looking from `eye`. */
    const drawn = (eye: THREE.Vector3, { speck = 0, walls = true } = {}, time = 0) => {
      let names: string[] = [];
      sight.draw(time, eye, { speck, walls }, () => {
        names = Object.entries(things)
          .filter(([, o]) => o.visible && o.layers.mask !== 0)
          .map(([name]) => name);
      });
      return names;
    };
    return { scene, things, sight, drawn };
  };
  const eye = v(8, 1, 0);

  it('skips what is behind the walls, but not what shows through the door', () => {
    const { drawn } = build();
    expect(drawn(v(0, 1, 0))).toEqual(['near', 'byDoor', 'speck']);
    expect(drawn(eye)).toEqual(['near', 'speck']);
  });

  it('draws everything while a wall has faded away', () => {
    const { drawn, things } = build();
    expect(drawn(eye, { walls: false })).toEqual(Object.keys(things));
  });

  it('skips specks only when asked to', () => {
    const { drawn } = build();
    expect(drawn(eye, { speck: 0.004 })).toEqual(['near']);
  });

  it('keeps a little thing as long as what it belongs with (or eyes would lose their pupils)', () => {
    const { things, drawn } = build();
    things.speck.userData.sizeAs = 0.5;
    expect(drawn(eye, { speck: 0.004 })).toEqual(['near', 'speck']);
  });

  it('puts everything back afterwards, even if drawing goes wrong', () => {
    const { sight, things, scene } = build();
    const bad = () => {
      throw new Error('no picture');
    };
    expect(() => sight.draw(0, eye, { speck: 0.004, walls: true }, bad)).toThrow('no picture');
    for (const o of Object.values(things)) {
      expect(o.visible).toBe(true);
      expect(o.layers.mask).toBe(1);
    }
    expect(things.behindWall.castShadow).toBe(true);
    expect(scene.matrixWorldAutoUpdate).toBe(true);
  });

  it('leaves hidden what something else had hidden', () => {
    const { things, drawn } = build();
    things.near.visible = false;
    expect(drawn(eye)).toEqual(['speck']);
    expect(things.near.visible).toBe(false);
  });

  it('follows critters as they walk, and things as they are moved', () => {
    const { things, drawn } = build();
    expect(drawn(eye)).not.toContain('critter');
    things.critter.position.set(5, 0, 5);
    expect(drawn(eye, {}, 0.01)).toContain('critter');
    things.behindWall.position.set(0, 1, 0);
    expect(drawn(eye, {}, 1)).toContain('behindWall');
  });
});
