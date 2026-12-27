import * as THREE from "three";
import { ALT_SCALE, GROUND_Y, project } from "../geo";
import type { Spot } from "../spots";
import { facet, PALETTE, toon } from "./toon";

export interface PeakObject {
  spot: Spot;
  group: THREE.Group;
  /** Meshes that respond to hover/click. */
  hit: THREE.Object3D[];
  /** World-space top of the main peak (label anchor). */
  top: THREE.Vector3;
  ring: THREE.Mesh;
  setState: (state: "idle" | "hover" | "selected" | "dim") => void;
}

const coneGeom = (segments: number) => {
  const g = new THREE.ConeGeometry(1, 1, segments, 1);
  g.translate(0, 0.5, 0);
  return facet(g);
};
const CONE6 = coneGeom(6);
const CONE7 = coneGeom(7);

/** A chunky cartoon massif: one main summit, two shoulders, snow caps and a flag. */
export const buildPeak = (spot: Spot): PeakObject => {
  const group = new THREE.Group();
  const { x, z } = project(spot.lat, spot.lon);
  group.position.set(x, GROUND_Y, z);

  // Same scale as the real summits around it, nudged up so the spot reads as the hero.
  const h = Math.max(10, (spot.topAltitude - 450) * ALT_SCALE * 1.15);
  const r = h * 0.5 + 3;
  const isSki = spot.mode === "ski";
  const rockColor = isSki || spot.topAltitude > 2300 ? 0x8d9aa3 : 0x8ea15a;
  const snowFraction = isSki ? 0.55 : spot.topAltitude > 2400 ? 0.3 : spot.topAltitude > 1900 ? 0.15 : 0;

  const rockMat = toon(rockColor);
  const snowMat = toon(0xffffff);
  const hit: THREE.Object3D[] = [];

  const summit = (dx: number, dz: number, height: number, radius: number, geom: THREE.BufferGeometry) => {
    const rock = new THREE.Mesh(geom, rockMat);
    rock.scale.set(radius, height, radius);
    rock.position.set(dx, 0, dz);
    rock.rotation.y = (spot.lat * 1000 + dx) % Math.PI;
    rock.castShadow = true;
    rock.receiveShadow = true;
    group.add(rock);
    hit.push(rock);
    if (snowFraction > 0) {
      const cap = new THREE.Mesh(geom, snowMat);
      cap.scale.set(radius * snowFraction * 1.05, height * snowFraction, radius * snowFraction * 1.05);
      cap.position.set(dx, height * (1 - snowFraction) + 0.03, dz);
      cap.rotation.y = rock.rotation.y;
      cap.castShadow = true;
      group.add(cap);
      hit.push(cap);
    }
  };

  summit(0, 0, h, r, CONE7);
  summit(r * 0.62, r * 0.25, h * 0.62, r * 0.7, CONE6);
  summit(-r * 0.55, r * 0.35, h * 0.5, r * 0.62, CONE6);

  // Flag on the summit: blue for ski, orange for hiking.
  const flagColor = isSki ? PALETTE.ski : PALETTE.hike;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 4.5, 6), toon(0x3d3d3d));
  pole.position.set(0, h + 2.1, 0);
  const flagShape = new THREE.Shape().moveTo(0, 0).lineTo(2.8, -0.8).lineTo(0, -1.6).lineTo(0, 0);
  const flag = new THREE.Mesh(new THREE.ShapeGeometry(flagShape), toon(flagColor, { side: THREE.DoubleSide }));
  flag.position.set(0.1, h + 4.3, 0);
  group.add(pole, flag);
  hit.push(flag);

  // Selection ring on the ground.
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(r * 1.25, r * 1.25 + 1.2, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: flagColor, transparent: true, opacity: 0 }),
  );
  ring.position.y = 0.12;
  ring.raycast = () => {};
  group.add(ring);

  for (const o of hit) o.userData.spotId = spot.id;

  const baseColor = new THREE.Color(rockColor);
  const setState: PeakObject["setState"] = (state) => {
    const ringMat = ring.material as THREE.MeshBasicMaterial;
    ringMat.opacity = state === "selected" ? 0.9 : state === "hover" ? 0.5 : 0;
    const target = state === "hover" || state === "selected" ? 1.12 : 1;
    group.userData.targetScale = target;
    rockMat.color.copy(baseColor);
    if (state === "dim") rockMat.color.lerp(new THREE.Color(0xefe5d2), 0.6);
  };

  return { spot, group, hit, top: new THREE.Vector3(x, GROUND_Y + h + 6.5, z), ring, setState };
};
