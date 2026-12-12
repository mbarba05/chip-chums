import { CASINO_FLOOR, GAME_NAME } from '@chip-chums/shared';
import * as THREE from 'three';
import { buildCharacter } from './characters/character';
import { Input } from './engine/input';
import { OrbitCamera } from './engine/orbitCamera';
import { createRenderer } from './engine/renderer';
import { PlayerController } from './player/playerController';
import { InteractPrompt, toast } from './ui/prompt';
import { createOutlineEffect } from './style/toon';
import { buildCasino } from './world/casino';
import { findNearest, tableInteractions, type InteractionPoint } from './world/interactions';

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

const ui = document.getElementById('ui')!;
const interactions = tableInteractions(CASINO_FLOOR);
const prompt = new InteractPrompt(ui);
const onInteract = (point: InteractionPoint) => toast(ui, `Connect to a lobby to ${point.label}`);

const hint = document.createElement('div');
hint.className = 'hint';
hint.textContent = 'WASD to walk · drag to look around · scroll to zoom';
ui.append(hint);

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

  const near = player.frozen ? undefined : findNearest(interactions, player.x, player.z);
  prompt.show(near);
  if (near && input.wasPressed('KeyE')) onInteract(near);

  casino.update(time, dt);
  outline.render(scene, camera);
});
