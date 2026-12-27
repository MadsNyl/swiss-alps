import * as THREE from "three";
import geo from "../data/geo.json";
import peaks from "../data/peaks.json";
import { ALT_SCALE, alpineFactor, GROUND_Y, insideRing, project } from "../geo";
import { facet, PALETTE, toon } from "./toon";

const BEVEL = 0.8;

/** Seeded RNG so the decorative landscape is identical on every load. */
const rng = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

const toShape = (ring: number[][]) => {
  const shape = new THREE.Shape();
  ring.forEach(([lon, lat], i) => {
    const { x, z } = project(lat, lon);
    // Shape lives in XY; after rotateX(-90°) shape-Y becomes world -Z.
    i === 0 ? shape.moveTo(x, -z) : shape.lineTo(x, -z);
  });
  return shape;
};

const flat = (geometry: THREE.BufferGeometry) => {
  geometry.rotateX(-Math.PI / 2);
  return geometry;
};

export interface MapBuild {
  group: THREE.Group;
  /** The country slab — the only surface clicks should land on. */
  ground: THREE.Mesh;
}

export const buildMap = (avoid: { x: number; z: number }[]): MapBuild => {
  const group = new THREE.Group();
  const border = geo.border as number[][];

  // Neighbouring countries: a soft, pale plate the slab sits on.
  const centre = project(46.8, 8.23);
  const plate = new THREE.Mesh(flat(new THREE.CircleGeometry(900, 96)), toon(PALETTE.neighbour));
  plate.position.set(centre.x, -0.01, centre.z);
  plate.receiveShadow = true;
  group.add(plate);

  // Switzerland: an extruded, bevelled cookie of a country.
  const slabGeom = flat(
    new THREE.ExtrudeGeometry(toShape(border), {
      depth: GROUND_Y - BEVEL * 2,
      bevelEnabled: true,
      bevelThickness: BEVEL,
      bevelSize: BEVEL,
      bevelSegments: 2,
      curveSegments: 1,
    }),
  );
  slabGeom.translate(0, BEVEL, 0);
  const ground = new THREE.Mesh(slabGeom, [toon(PALETTE.grass), toon(PALETTE.cliff)]);
  ground.receiveShadow = true;
  group.add(ground);

  // Lakes, slightly proud of the grass.
  const waterMat = toon(PALETTE.water);
  for (const lake of geo.lakes) {
    const mesh = new THREE.Mesh(flat(new THREE.ShapeGeometry(toShape(lake.ring))), waterMat);
    mesh.position.y = GROUND_Y + 0.06;
    mesh.receiveShadow = true;
    mesh.raycast = () => {};
    group.add(mesh);
  }

  group.add(scatterLandscape(border, avoid));
  return { group, ground };
};

export interface Summit {
  name: string;
  ele: number;
  top: THREE.Vector3;
}

/** Real summit height above the slab, in world units. */
export const summitHeight = (ele: number) => Math.max(1.2, (ele - 450) * ALT_SCALE);

/** Every real summit (OSM) as a low-poly cone, plus lowland forests. */
const scatterLandscape = (border: number[][], avoid: { x: number; z: number }[]) => {
  const rand = rng(42);
  const group = new THREE.Group();
  const near = (x: number, z: number, r: number) =>
    avoid.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < r * r);

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const c = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);
  const olive = new THREE.Color(PALETTE.olive);
  const rock = new THREE.Color(0xa48c68);

  type Cone = { x: number; z: number; h: number; r: number; ele: number; spin: number };
  const cones: Cone[] = [];
  for (const [lon, lat, ele] of peaks as [number, number, number, string][]) {
    const { x, z } = project(lat, lon);
    if (near(x, z, 5)) continue; // the spot's own massif stands here
    const h = summitHeight(ele);
    cones.push({ x, z, h, r: h * 0.62 + 2.2, ele, spin: rand() * Math.PI });
  }

  const coneGeom = facet(new THREE.ConeGeometry(1, 1, 6, 1));
  coneGeom.translate(0, 0.5, 0);
  const rocks = new THREE.InstancedMesh(coneGeom, toon(0xffffff), cones.length);
  const snowy = cones.filter((k) => k.ele > 2600);
  const caps = new THREE.InstancedMesh(coneGeom, toon(0xf3e9d6), snowy.length);
  cones.forEach((k, i) => {
    q.setFromAxisAngle(up, k.spin);
    m.compose(p.set(k.x, GROUND_Y - 0.2, k.z), q, s.set(k.r, k.h, k.r));
    rocks.setMatrixAt(i, m);
    // Meadow-olive low down, warm rock up high.
    rocks.setColorAt(i, c.copy(olive).lerp(rock, THREE.MathUtils.clamp((k.ele - 1400) / 1300, 0, 1)));
  });
  snowy.forEach((k, i) => {
    const f = THREE.MathUtils.clamp(0.18 + (k.ele - 2600) / 4500, 0.18, 0.5);
    q.setFromAxisAngle(up, k.spin);
    m.compose(p.set(k.x, GROUND_Y - 0.2 + k.h * (1 - f) + 0.02, k.z), q, s.set(k.r * f * 1.04, k.h * f, k.r * f * 1.04));
    caps.setMatrixAt(i, m);
  });
  for (const mesh of [rocks, caps]) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.raycast = () => {};
    group.add(mesh);
  }

  // Forests dotted over the Mittelland and Jura foothills.
  const trees: { x: number; z: number; s: number }[] = [];
  for (let lat = 45.82; lat < 47.81; lat += 0.045) {
    for (let lon = 5.95; lon < 10.5; lon += 0.065) {
      const la = lat + (rand() - 0.5) * 0.04;
      const lo = lon + (rand() - 0.5) * 0.06;
      if (alpineFactor(la, lo) > 0.3 || rand() > 0.17 || !insideRing(border, lo, la)) continue;
      const { x, z } = project(la, lo);
      if (near(x, z, 4)) continue;
      for (let k = 0; k < 3 + rand() * 4; k++) {
        trees.push({ x: x + (rand() - 0.5) * 4, z: z + (rand() - 0.5) * 4, s: 0.7 + rand() * 0.6 });
      }
    }
  }
  const treeGeom = facet(new THREE.ConeGeometry(0.9, 2.6, 5));
  treeGeom.translate(0, 1.3, 0);
  const treeMesh = new THREE.InstancedMesh(treeGeom, toon(PALETTE.forest), trees.length);
  trees.forEach((t, i) => {
    m.compose(p.set(t.x, GROUND_Y, t.z), q.identity(), s.setScalar(t.s));
    treeMesh.setMatrixAt(i, m);
  });
  treeMesh.raycast = () => {};
  treeMesh.castShadow = true;
  group.add(treeMesh);

  return group;
};

/** Named summits with their world-space tip, for zoom-dependent labels. */
export const namedSummits = (): Summit[] =>
  (peaks as [number, number, number, string][])
    .filter(([, , , name]) => name)
    .map(([lon, lat, ele, name]) => {
      const { x, z } = project(lat, lon);
      return { name, ele, top: new THREE.Vector3(x, GROUND_Y + summitHeight(ele) + 1.5, z) };
    });
