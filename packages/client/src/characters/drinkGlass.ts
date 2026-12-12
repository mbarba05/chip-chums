/**
 * A drink in a glass, sized to sit in a critter's paw. The liquid level drops
 * as you sip (`setFill`), so everyone can see how far along you are.
 */
import { DRINKS, type DrinkId } from '@chip-chums/shared';
import * as THREE from 'three';
import { addMesh, noOutline, toon } from '../style/toon';

export interface DrinkGlass {
  group: THREE.Group;
  drink: DrinkId;
  /** 0 = empty, 1 = full. */
  setFill(fill: number): void;
}

const glassMaterial = () =>
  noOutline(
    new THREE.MeshToonMaterial({
      color: '#dff4ff',
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    }),
  );

export function buildGlass(id: DrinkId): DrinkGlass {
  const drink = DRINKS[id];
  const group = new THREE.Group();
  group.name = `drink-${id}`;
  const liquidMat = toon(drink.color);
  const glass = glassMaterial();

  // Every glass: an outer shell, and a liquid column we scale from its base.
  let liquid: THREE.Mesh;
  let height: number;
  let base: number;
  switch (drink.glass) {
    case 'mug': {
      height = 0.3;
      base = 0;
      addMesh(group, new THREE.CylinderGeometry(0.11, 0.1, 0.34, 14, 1, true), glass, { y: 0.17 });
      addMesh(group, new THREE.TorusGeometry(0.07, 0.022, 6, 12, Math.PI), glass, {
        x: 0.12,
        y: 0.17,
      }).rotation.z = -Math.PI / 2;
      liquid = addMesh(group, new THREE.CylinderGeometry(0.1, 0.095, 1, 14), liquidMat);
      // A frothy head on top
      addMesh(liquid, new THREE.CylinderGeometry(0.105, 0.105, 0.06, 14), toon('#fff8e6'), {
        y: 0.5,
      });
      break;
    }
    case 'wine': {
      height = 0.13;
      base = 0.17;
      addMesh(group, new THREE.CylinderGeometry(0.07, 0.07, 0.015, 14), glass, { y: 0.008 });
      addMesh(group, new THREE.CylinderGeometry(0.012, 0.012, 0.16, 6), glass, { y: 0.09 });
      addMesh(
        group,
        new THREE.SphereGeometry(0.1, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
        glass,
        {
          y: 0.27,
        },
      ).rotation.x = Math.PI;
      liquid = addMesh(group, new THREE.CylinderGeometry(0.085, 0.05, 1, 14), liquidMat);
      break;
    }
    case 'cocktail': {
      height = 0.13;
      base = 0.16;
      addMesh(group, new THREE.CylinderGeometry(0.07, 0.07, 0.015, 14), glass, { y: 0.008 });
      addMesh(group, new THREE.CylinderGeometry(0.012, 0.012, 0.16, 6), glass, { y: 0.09 });
      addMesh(group, new THREE.ConeGeometry(0.15, 0.15, 16, 1, true), glass, {
        y: 0.24,
      }).rotation.x = Math.PI;
      liquid = addMesh(group, new THREE.CylinderGeometry(0.13, 0.02, 1, 16), liquidMat);
      // A little umbrella and a cherry
      const umbrella = addMesh(group, new THREE.ConeGeometry(0.09, 0.05, 8), toon('#ffd84d'), {
        x: 0.06,
        y: 0.38,
      });
      umbrella.rotation.z = -0.4;
      addMesh(group, new THREE.CylinderGeometry(0.005, 0.005, 0.18, 4), toon('#ffffff'), {
        x: 0.04,
        y: 0.31,
      }).rotation.z = -0.4;
      addMesh(group, new THREE.SphereGeometry(0.025, 8, 6), toon('#e8414b'), { x: -0.05, y: 0.31 });
      break;
    }
    case 'shot': {
      height = 0.1;
      base = 0.01;
      addMesh(group, new THREE.CylinderGeometry(0.06, 0.05, 0.13, 10, 1, true), glass, {
        y: 0.065,
      });
      liquid = addMesh(group, new THREE.CylinderGeometry(0.055, 0.048, 1, 10), liquidMat);
      break;
    }
    default: {
      height = 0.2;
      base = 0.01;
      addMesh(group, new THREE.CylinderGeometry(0.09, 0.08, 0.24, 12, 1, true), glass, { y: 0.12 });
      liquid = addMesh(group, new THREE.CylinderGeometry(0.085, 0.075, 1, 12), liquidMat);
      // Ice cubes
      for (const [x, y] of [
        [-0.02, 0.15],
        [0.03, 0.11],
      ] as const)
        addMesh(
          group,
          new THREE.BoxGeometry(0.06, 0.06, 0.06),
          toon('#ffffff', { transparent: true, opacity: 0.7 }),
          { x, y },
        ).rotation.set(0.4, 0.6, 0);
    }
  }
  liquid.castShadow = false;

  const setFill = (fill: number) => {
    const f = THREE.MathUtils.clamp(fill, 0, 1);
    liquid.visible = f > 0.01;
    liquid.scale.y = Math.max(f * height, 0.001);
    liquid.position.y = base + (f * height) / 2;
  };
  setFill(1);
  // A bit bigger than life, so you can read it from the usual camera distance.
  group.scale.setScalar(1.5);
  return { group, drink: id, setFill };
}
