import { CASINO_FLOOR, GAME_NAME } from '@chip-chums/shared';
import * as THREE from 'three';
import { createRenderer } from './engine/renderer';
import { createOutlineEffect } from './style/toon';
import { buildCasino } from './world/casino';

document.title = GAME_NAME;
const { renderer, scene, camera } = createRenderer(document.getElementById('game')!);
const outline = createOutlineEffect(renderer);
scene.fog = new THREE.Fog('#1a1026', 35, 70);

const casino = buildCasino(CASINO_FLOOR);
scene.add(casino.root);
camera.position.set(0, 14, 24);
camera.lookAt(0, 0, 0);

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  casino.update(clock.elapsedTime, dt);
  outline.render(scene, camera);
});
