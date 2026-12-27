import * as THREE from "three";
import { GROUND_Y } from "../geo";
import { PALETTE, toon, withOutline } from "./toon";

/** Home base: a tiny cluster of houses, the Grossmünster towers and a big pin. */
export const buildZurich = () => {
  const group = new THREE.Group();
  group.position.y = GROUND_Y;

  const wall = toon(0xfff4e7);
  const roof = toon(0xb84436);
  const houses: [number, number, number][] = [
    [-3, -2, 1.6], [-1, -3.4, 1.2], [1.6, -2.4, 1.8], [3.2, -0.2, 1.3],
    [-3.6, 0.8, 1.4], [2.2, 2.4, 1.1], [-1.4, 2.8, 1.5], [0.4, 4.2, 1.2],
  ];
  for (const [x, z, hgt] of houses) {
    const body = withOutline(new THREE.Mesh(new THREE.BoxGeometry(1.6, hgt, 1.6), wall), 0.12);
    body.position.set(x, hgt / 2, z);
    const top = new THREE.Mesh(new THREE.ConeGeometry(1.35, 1, 4), roof);
    top.rotation.y = Math.PI / 4;
    top.position.set(x, hgt + 0.5, z);
    body.castShadow = top.castShadow = true;
    group.add(body, top);
  }
  // Grossmünster twin towers.
  for (const dx of [-0.55, 0.55]) {
    const tower = withOutline(new THREE.Mesh(new THREE.BoxGeometry(0.9, 4.2, 0.9), wall), 0.1);
    tower.position.set(dx, 2.1, 0);
    const dome = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.2, 8), toon(0x2f5a73));
    dome.position.set(dx, 4.8, 0);
    tower.castShadow = true;
    group.add(tower, dome);
  }

  // Map pin hovering above.
  const pin = new THREE.Group();
  const head = withOutline(new THREE.Mesh(new THREE.SphereGeometry(2, 20, 14), toon(PALETTE.zurich)), 0.25);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(1.55, 3.4, 20), toon(PALETTE.zurich));
  tip.rotation.x = Math.PI;
  tip.position.y = -2.4;
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.8, 12, 8), toon(0xfff4e7));
  dot.position.set(0, 0.3, 1.5);
  pin.add(head, tip, dot);
  pin.position.y = 12;
  group.add(pin);

  const pulse = new THREE.Mesh(
    new THREE.RingGeometry(4, 5, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: PALETTE.zurich, transparent: true, opacity: 0.6 }),
  );
  pulse.position.y = 0.15;
  group.add(pulse);

  const tick = (t: number) => {
    pin.position.y = 12 + Math.sin(t * 2) * 0.8;
    pin.rotation.y = t * 0.8;
    const k = (t * 0.6) % 1;
    pulse.scale.setScalar(1 + k * 2.2);
    (pulse.material as THREE.MeshBasicMaterial).opacity = 0.6 * (1 - k);
  };

  return { group, tick, labelAnchor: new THREE.Vector3(0, GROUND_Y + 18, 0) };
};
