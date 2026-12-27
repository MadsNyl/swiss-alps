import * as THREE from "three";
import { GROUND_Y, project } from "../geo";
import type { Spot } from "../spots";

/** Travel-time colour: gold ≤ 1h30, orange ≤ 2h30, brick red beyond. */
export const timeColor = (min: number) =>
  min <= 90 ? "#f6bc49" : min <= 150 ? "#ff843d" : "#b84436";

export const timeClass = (min: number) => (min <= 90 ? "t-near" : min <= 150 ? "t-mid" : "t-far");

export interface RouteObject {
  spot: Spot;
  mesh: THREE.Mesh;
  curve: THREE.QuadraticBezierCurve3;
  setState: (state: "idle" | "hover" | "selected" | "dim") => void;
}

export const buildRoute = (spot: Spot): RouteObject => {
  const { x, z } = project(spot.lat, spot.lon);
  const start = new THREE.Vector3(0, GROUND_Y + 1, 0);
  const end = new THREE.Vector3(x, GROUND_Y + 1, z);
  const dist = start.distanceTo(end);
  const mid = start.clone().lerp(end, 0.5).setY(GROUND_Y + 6 + dist * 0.22);
  const curve = new THREE.QuadraticBezierCurve3(start, mid, end);

  const mat = new THREE.MeshBasicMaterial({
    color: timeColor(spot.travelMinutes),
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 64, 0.55, 6), mat);
  mesh.raycast = () => {};
  const casingMat = new THREE.MeshBasicMaterial({ color: 0x6f302d, transparent: true, opacity: 0.25, depthWrite: false, side: THREE.BackSide });
  const casing = new THREE.Mesh(new THREE.TubeGeometry(curve, 64, 0.85, 6), casingMat);
  casing.raycast = () => {};
  mesh.add(casing);

  const setState: RouteObject["setState"] = (state) => {
    mat.opacity = { idle: 0.45, hover: 0.85, selected: 1, dim: 0.08 }[state];
    casingMat.opacity = { idle: 0.2, hover: 0.5, selected: 0.75, dim: 0 }[state];
  };
  return { spot, mesh, curve, setState };
};

/** A little train that rides the selected route. */
export const buildTrain = () => {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.9, 2.2, 4, 10).rotateZ(Math.PI / 2),
    new THREE.MeshToonMaterial({ color: 0xb84436 }),
  );
  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 0.35, 1.9),
    new THREE.MeshBasicMaterial({ color: 0xfff4e7 }),
  );
  group.add(body, stripe);
  group.visible = false;
  return group;
};
