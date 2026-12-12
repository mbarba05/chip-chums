import { CASINO_FLOOR, GAME_NAME } from '@chip-chums/shared';
import * as THREE from 'three';
import { buildCharacter } from './characters/character';
import { Input } from './engine/input';
import { OrbitCamera } from './engine/orbitCamera';
import { createRenderer } from './engine/renderer';
import { PlayerController } from './player/playerController';
import { createOutlineEffect } from './style/toon';
import { buildCasino } from './world/casino';

document.title = GAME_NAME;
const container = document.getElementById('game')!;
const { renderer, scene, camera } = createRenderer(container);
const outline = createOutlineEffect(renderer);
scene.fog = new THREE.Fog('#1a1026', 35, 70);

const casino = buildCasino(CASINO_FLOOR);
scene.add(casino.root);

const input = new Input(renderer.domElement);
const player = new PlayerController(
  buildCharacter({ species: 'cat', fur: '#ff9f3a', outfit: '#3cc6c0' }),
  CASINO_FLOOR,
);
scene.add(player.rig.root);
const orbit = new OrbitCamera(camera, casino.cameraBlockers);

const hint = document.createElement('div');
hint.className = 'hint';
hint.textContent = 'WASD to walk · drag to look around · scroll to zoom';
document.getElementById('ui')!.append(hint);

const clock = new THREE.Clock();
const focus = new THREE.Vector3();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = clock.elapsedTime;
  const look = input.consumeLook();
  orbit.look(look.dx, look.dy, look.wheel);
  player.update(input, orbit.state.yaw, time, dt);
  focus.set(player.x, 2.2, player.z);
  orbit.update(focus, dt);
  casino.update(time, dt);
  outline.render(scene, camera);
});
