/** Where to go next: a gold arrow bouncing over the spot, and the spot lit up on the ground. */
import * as THREE from 'three';
import { noOutline, toon } from '../style/toon';

export function buildMarker(scene: THREE.Scene): {
  arrow: THREE.Group;
  spot: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
} {
  const gold = noOutline(toon('#ffd84d', { emissive: '#ffb000', emissiveIntensity: 0.5 }));
  const arrow = new THREE.Group();
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.9, 4), gold);
  head.rotation.x = Math.PI; // pointing down
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.8, 0.3), gold);
  shaft.position.y = 0.8;
  arrow.add(head, shaft);

  const spot = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({
      color: '#ffd84d',
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
    }),
  );
  spot.rotation.x = -Math.PI / 2;
  spot.position.y = 0.03;
  arrow.visible = spot.visible = false;
  scene.add(arrow, spot);
  return { arrow, spot };
}
