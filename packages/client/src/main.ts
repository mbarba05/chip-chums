import { GAME_NAME } from '@chip-chums/shared';
import * as THREE from 'three';
import { createRenderer } from './engine/renderer';

document.title = GAME_NAME;
const { renderer, scene, camera } = createRenderer(document.getElementById('game')!);

// Placeholder scene until the casino is built from the layout.
scene.add(new THREE.HemisphereLight('#ffe9c7', '#5a2f7a', 2));
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(20, 20),
  new THREE.MeshStandardMaterial({ color: '#6a2658' }),
);
floor.rotation.x = -Math.PI / 2;
scene.add(floor);
camera.position.set(0, 8, 14);
camera.lookAt(0, 0, 0);

renderer.setAnimationLoop(() => renderer.render(scene, camera));
