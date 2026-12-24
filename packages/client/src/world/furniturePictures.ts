/** Pictures of the furniture for the catalogue, taken of the real models the first time it opens. */
import { FURNITURE_IDS, type FurnitureId } from '@chip-chums/shared';
import * as THREE from 'three';
import { plainStuffs } from '../style/kit';
import { furnitureModel } from './homeRoom';

const WIDE = 144;
const HIGH = 112;

let taken: ReadonlyMap<FurnitureId, string> | null = null;

export function furniturePictures(): ReadonlyMap<FurnitureId, string> {
  if (taken) return taken;
  const pictures = new Map<FurnitureId, string>();
  taken = pictures;
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  } catch {
    return pictures; // no second canvas to be had: the catalogue shows its icons
  }
  renderer.setSize(WIDE, HIGH, false);
  const stuffs = plainStuffs();
  const screen = new THREE.MeshBasicMaterial({ color: '#4b8bff' });
  const water = new THREE.MeshBasicMaterial({ color: '#58c4e0', transparent: true, opacity: 0.6 });
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight('#fff4e0', 2.6);
  sun.position.set(2, 4, 3);
  scene.add(sun, new THREE.HemisphereLight('#ffffff', '#b9a6c8', 2.2));
  const camera = new THREE.PerspectiveCamera(28, WIDE / HIGH, 0.1, 50);
  const ball = new THREE.Sphere();
  for (const item of FURNITURE_IDS) {
    const model = furnitureModel(item, stuffs, screen, water);
    scene.add(model);
    new THREE.Box3().setFromObject(model).getBoundingSphere(ball);
    const back = (ball.radius / Math.sin(THREE.MathUtils.degToRad(14))) * 0.95;
    camera.position.set(0.55, 0.5, 1).normalize().multiplyScalar(back).add(ball.center);
    camera.lookAt(ball.center);
    renderer.render(scene, camera);
    pictures.set(item, renderer.domElement.toDataURL());
    scene.remove(model);
    model.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  }
  for (const m of [...Object.values(stuffs), screen, water]) m.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
  return pictures;
}
