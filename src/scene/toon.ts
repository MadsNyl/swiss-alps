import * as THREE from "three";

let gradient: THREE.DataTexture | undefined;

/** Three-step ramp → flat, cel-shaded look. */
const gradientMap = () => {
  if (gradient) return gradient;
  const data = new Uint8Array([90, 90, 90, 255, 170, 170, 170, 255, 255, 255, 255, 255]);
  gradient = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  gradient.minFilter = THREE.NearestFilter;
  gradient.magFilter = THREE.NearestFilter;
  gradient.needsUpdate = true;
  return gradient;
};

export const toon = (color: THREE.ColorRepresentation, extra: THREE.MeshToonMaterialParameters = {}) =>
  new THREE.MeshToonMaterial({ color, gradientMap: gradientMap(), ...extra });

/** Split shared vertices so every face gets its own normal → crisp low-poly facets. */
export const facet = <T extends THREE.BufferGeometry>(geometry: T) => {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.computeVertexNormals();
  return g;
};

const OUTLINE = new THREE.MeshBasicMaterial({ color: 0x102c40, side: THREE.BackSide });

/** Inverted-hull outline: a slightly fattened back-face copy of the mesh. */
export const withOutline = (mesh: THREE.Mesh, thickness = 0.35) => {
  const hull = new THREE.Mesh(mesh.geometry, OUTLINE);
  hull.userData.isOutline = true;
  hull.raycast = () => {};
  mesh.geometry.computeBoundingSphere();
  const r = mesh.geometry.boundingSphere?.radius || 1;
  hull.scale.setScalar(1 + thickness / r);
  mesh.add(hull);
  return mesh;
};

/** Warm vintage poster-map palette (cream land, olive greens, deep teal water). */
export const PALETTE = {
  ink: 0x102c40,
  grass: 0xf1e3bd, // cream lowland
  grassDark: 0x9aa860, // olive meadow
  olive: 0x7f9450,
  cliff: 0xe6cf9f,
  cliffDark: 0xc49a5c,
  water: 0x2f7ea6,
  rock: 0xb39a7c,
  rockLight: 0xd2bea0,
  snow: 0xfff4e7,
  forest: 0x6f8a45,
  neighbour: 0xe9cf9e,
  ski: 0xb84436,
  hike: 0xff843d,
  zurich: 0xb84436,
  gold: 0xf6bc49,
};
