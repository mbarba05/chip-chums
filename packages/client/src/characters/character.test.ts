import { HAIRSTYLES, SPECIES, TOPS } from '@chip-chums/shared';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildCharacter } from './character';
import { SPECIES_PARTS, bellyColor } from './parts';

describe('character parts', () => {
  it('marks every critter as an animal, whatever it gets called later', () => {
    // The realistic look finds them by this; dealers and townsfolk have names of their own.
    const rig = buildCharacter({ species: 'fox', fur: '#d9652a', outfit: '#3cc6c0' });
    expect(rig.root.userData.animal).toBe(true);
  });

  it('defines default parts for every species', () => {
    for (const s of SPECIES) expect(SPECIES_PARTS[s]).toBeDefined();
  });

  it('gives every species its own silhouette, not just different ears', () => {
    const shape = (s: (typeof SPECIES)[number]) => {
      const p = SPECIES_PARTS[s];
      return JSON.stringify([p.snout, p.tail, p.build, p.head]);
    };
    expect(new Set(SPECIES.map(shape)).size).toBe(SPECIES.length);
    expect(new Set(SPECIES.map((s) => SPECIES_PARTS[s].snout)).size).toBe(SPECIES.length);
    // The bear is the big one.
    expect(SPECIES_PARTS.bear.build.width).toBe(
      Math.max(...SPECIES.map((s) => SPECIES_PARTS[s].build.width)),
    );
  });

  it('derives a lighter belly color from the fur', () => {
    expect(bellyColor('#000000')).toBe('#b8b8b8');
    expect(bellyColor('#ffffff')).toBe('#ffffff');
    expect(bellyColor('#ff0000')).toMatch(/^#ff[0-9a-f]{4}$/);
  });
});

describe('the wardrobe', () => {
  /** Box3s of a top's details: what's on the body besides the plain torso. */
  const details = (top: (typeof TOPS)[number]) => {
    const rig = buildCharacter({ species: 'bear', fur: '#a0703a', outfit: '#4b8bff', top });
    rig.root.updateMatrixWorld(true);
    const headBottom = new THREE.Box3().setFromObject(rig.head).min.y;
    const body = rig.root.getObjectByName('body')!;
    const boxes: THREE.Box3[] = [];
    for (const child of body.children)
      if (child instanceof THREE.Mesh) boxes.push(new THREE.Box3().setFromObject(child));
    return { boxes, headBottom };
  };

  it.each(TOPS.filter((t) => t !== 'tank'))(
    'gives a %s something on the front you can see below the head',
    (top) => {
      const { boxes, headBottom } = details(top);
      // In front (z > 0.3) and below the head's bottom: not hidden under the chin.
      const shown = boxes.filter((b) => b.max.z > 0.3 && b.min.y < headBottom - 0.1);
      expect(shown.length).toBeGreaterThan(1);
    },
  );

  it('builds a beard from many separate locks, not one smooth shell', () => {
    const bearded = buildCharacter({
      species: 'cat',
      fur: '#ff9f3a',
      outfit: '#3cc6c0',
      facial: 'beard',
    });
    const beard = bearded.head.getObjectByName('facial-hair') as THREE.Mesh;
    expect(beard.geometry.userData.locks).toBeGreaterThan(100);
  });

  it.each(HAIRSTYLES.filter((h) => h !== 'none'))(
    'grows %s out of the head, clear of the eyes',
    (hair) => {
      const rig = buildCharacter({ species: 'cat', fur: '#ff9f3a', outfit: '#3cc6c0', hair });
      const p = (rig.head.getObjectByName('hair') as THREE.Mesh).geometry.getAttribute('position');
      let inEyes = 0;
      for (let i = 0; i < p.count; i++) {
        const [x, y, z] = [Math.abs(p.getX(i)), p.getY(i), p.getZ(i)];
        expect(Number.isFinite(x + y + z)).toBe(true);
        if (z > 0.5 && Math.hypot(x - 0.21, y - 0.1) < 0.1) inEyes++;
      }
      expect(inEyes).toBe(0);
    },
  );
});

describe('buildCharacter', () => {
  it.each(SPECIES)('builds a %s with a head and animates without errors', (species) => {
    const rig = buildCharacter({ species, fur: '#ff9f3a', outfit: '#3cc6c0' });
    expect(rig.root.getObjectByName('head')).toBe(rig.head);
    expect(() => rig.animate(1.5, 6)).not.toThrow();
    // Dealer gestures play on top of the idle pose without errors.
    for (const g of ['deal', 'spin', 'collect'] as const) {
      rig.gesture(g, 2);
      expect(() => rig.animate(2.4, 0)).not.toThrow();
    }
  });

  it('stands about 2.6 units tall with its feet at the origin', () => {
    const rig = buildCharacter({ species: 'cat', fur: '#ff9f3a', outfit: '#3cc6c0' });
    rig.root.updateMatrixWorld(true);
    let minY = Infinity;
    let maxY = -Infinity;
    rig.root.traverse((o) => {
      const p = o.getWorldPosition(o.position.clone());
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    });
    expect(minY).toBeGreaterThanOrEqual(0);
    expect(maxY).toBeGreaterThan(2);
    expect(maxY).toBeLessThan(3.2);
  });

  it('sits and stands without drifting', () => {
    const rig = buildCharacter({ species: 'bear', fur: '#a0703a', outfit: '#4b8bff' });
    const headY = () => rig.head.getWorldPosition(rig.head.position.clone()).y;
    rig.root.updateMatrixWorld(true);
    const standing = headY();
    rig.setSitting(true);
    rig.root.updateMatrixWorld(true);
    expect(headY()).not.toBeCloseTo(standing);
    rig.setSitting(false);
    rig.root.updateMatrixWorld(true);
    expect(headY()).toBeCloseTo(standing);
  });

  it('plays every emote and returns to its normal pose', async () => {
    const { EMOTES } = await import('@chip-chums/shared');
    const rig = buildCharacter({ species: 'fox', fur: '#ff9f3a', outfit: '#3cc6c0' });
    for (const emote of EMOTES) {
      rig.playEmote(emote, 10);
      for (let t = 10; t < 12; t += 0.1) rig.animate(t, 0);
      expect(rig.head.rotation.z).toBe(0);
      expect(rig.head.rotation.x).toBe(0);
    }
  });

  it('adds accessories only when requested', () => {
    const plain = buildCharacter({ species: 'raccoon', fur: '#9aa0b5', outfit: '#d9344a' });
    const dealer = buildCharacter({
      species: 'raccoon',
      fur: '#9aa0b5',
      outfit: '#d9344a',
      accessories: ['dealerVisor', 'bowTie'],
    });
    const count = (r: typeof plain) => {
      let n = 0;
      r.root.traverse(() => n++);
      return n;
    };
    expect(count(dealer)).toBeGreaterThan(count(plain));
  });
});
