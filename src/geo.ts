import { ZURICH } from "./spots";

/** 1 world unit = 1 km. Zürich HB sits at the origin. */
const KM_PER_DEG_LAT = 110.57;
const KM_PER_DEG_LON = 111.32 * Math.cos((46.8 * Math.PI) / 180);

/** Height of the country slab's top surface. */
export const GROUND_Y = 4;

/** Vertical exaggeration: metres of altitude → world units. */
export const ALT_SCALE = 0.0085;

export const project = (lat: number, lon: number): { x: number; z: number } => ({
  x: (lon - ZURICH.lon) * KM_PER_DEG_LON,
  z: -(lat - ZURICH.lat) * KM_PER_DEG_LAT,
});

/** Point-in-polygon on [lon, lat] rings (ray casting). */
export const insideRing = (ring: number[][], lon: number, lat: number): boolean => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};

/**
 * Rough northern edge of the Alps (lon → lat). South of it is alpine;
 * 0 at the edge, 1 deep in the range.
 */
const ALPS_EDGE: [number, number][] = [
  [5.9, 46.25], [6.8, 46.45], [7.4, 46.68], [8.0, 46.85], [8.6, 46.98],
  [9.2, 47.08], [9.7, 47.12], [10.6, 46.95],
];

export const alpineFactor = (lat: number, lon: number): number => {
  let edge = ALPS_EDGE[0][1];
  for (let i = 1; i < ALPS_EDGE.length; i++) {
    const [x0, y0] = ALPS_EDGE[i - 1];
    const [x1, y1] = ALPS_EDGE[i];
    if (lon <= x1) {
      edge = y0 + ((lon - x0) / (x1 - x0)) * (y1 - y0);
      break;
    }
    edge = y1;
  }
  return Math.max(0, Math.min(1, (edge - lat) / 0.35));
};
