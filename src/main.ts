import * as THREE from "three";
import { CSS2DObject, CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GROUND_Y, project } from "./geo";
import { buildMap, namedSummits } from "./scene/map";
import { buildPeak, type PeakObject } from "./scene/peak";
import { buildRoute, buildTrain, type RouteObject } from "./scene/routes";
import { buildZurich } from "./scene/zurich";
import { inSeason, SPOTS, type Mode, type Spot } from "./spots";
import {
  closeDetail, els, markListHover, nextSaturday, renderDetail, renderList, renderMarquee, scrollListTo,
} from "./ui";
import "./style.css";

// ---------------------------------------------------------------- renderer
const host = document.querySelector<HTMLDivElement>("#scene")!;
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
host.appendChild(renderer.domElement);

const labels = new CSS2DRenderer();
labels.domElement.style.cssText = "position:absolute;inset:0;pointer-events:none";
host.appendChild(labels.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xf3d9ae, 600, 1300);

const camera = new THREE.PerspectiveCamera(36, 1, 1, 4000);
/** Centre of Switzerland's bounding box (Zürich = origin, km). */
const HOME_TARGET = new THREE.Vector3(-24, 0, 66);
const HOME_DIR = new THREE.Vector3(0, 0.8, 0.6).normalize();
/** Recomputed on resize so the whole country fits next to the panels. */
const HOME_OFFSET = HOME_DIR.clone().multiplyScalar(500);
camera.position.copy(HOME_TARGET).add(HOME_OFFSET);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(HOME_TARGET);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.maxPolarAngle = 1.2;
controls.minDistance = 45;
controls.maxDistance = 900;
controls.screenSpacePanning = false;

// Warm late-afternoon light.
scene.add(new THREE.HemisphereLight(0xfff1d6, 0xb98a5a, 1.5));
const sun = new THREE.DirectionalLight(0xffe2b8, 2.4);
sun.position.set(-160, 260, 140);
sun.target.position.copy(HOME_TARGET);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -260, right: 260, top: 220, bottom: -220, near: 10, far: 800 });
sun.shadow.bias = -0.0005;
scene.add(sun, sun.target);

/**
 * CSS2DRenderer centres each element on its anchor with an inline transform.
 * Wrap in a zero-size box so the inner element can position its own tip.
 */
const anchored = (inner: HTMLElement) => {
  const box = document.createElement("div");
  box.className = "anchor";
  box.appendChild(inner);
  return new CSS2DObject(box);
};

// ---------------------------------------------------------------- world
const spotPositions = SPOTS.map((s) => project(s.lat, s.lon));
const map = buildMap(spotPositions);
scene.add(map.group);

const zurich = buildZurich();
scene.add(zurich.group);
const homeEl = document.createElement("div");
homeEl.className = "home-pin";
homeEl.textContent = "Zürich HB";
const homeLabel = anchored(homeEl);
homeLabel.position.copy(zurich.labelAnchor).add(new THREE.Vector3(-14, 4, 0));
scene.add(homeLabel);

const REGIONS: [string, number, number][] = [
  ["Berner Oberland", 46.5, 7.55], ["Valais", 46.2, 7.35], ["Graubünden", 46.68, 9.75],
  ["Ticino", 46.25, 8.85], ["Zentralschweiz", 46.9, 8.6], ["Mittelland", 47.08, 7.55],
  ["Jura", 47.28, 7.05], ["Ostschweiz", 47.36, 9.25], ["Romandie", 46.62, 6.65],
];
for (const [name, lat, lon] of REGIONS) {
  const el = document.createElement("div");
  el.className = "region-label";
  el.textContent = name;
  const obj = new CSS2DObject(el);
  const { x, z } = project(lat, lon);
  obj.position.set(x, GROUND_Y + 0.5, z);
  scene.add(obj);
}

// ---------------------------------------------------------------- summit names
// Names fade in as you zoom: the higher the summit, the further out it shows.
const summits = namedSummits().sort((a, b) => b.ele - a.ele);
const summitReach = (ele: number) => 40 + ((ele - 1200) / 1000) ** 2 * 48;
const summitPool = Array.from({ length: 48 }, () => {
  const el = document.createElement("div");
  el.className = "summit-label";
  const obj = anchored(el);
  obj.visible = false;
  scene.add(obj);
  return { el, obj };
});
const frustum = new THREE.Frustum();
const projScreen = new THREE.Matrix4();
const ndc = new THREE.Vector3();

interface Rect { left: number; right: number; top: number; bottom: number }
const hits = (a: Rect, b: Rect) => !(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom);

const updateSummitLabels = () => {
  projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  frustum.setFromProjectionMatrix(projScreen);
  const box = renderer.domElement.getBoundingClientRect();
  const taken: Rect[] = [];
  for (const e of entries.values()) {
    if (!e.label.visible) continue;
    taken.push(e.el.querySelector(".pin-drop")!.getBoundingClientRect());
    if (!e.el.classList.contains("hidden-name")) taken.push(e.el.querySelector(".pin-name")!.getBoundingClientRect());
  }
  let n = 0;
  for (const s of summits) {
    if (n >= summitPool.length) break;
    if (camera.position.distanceTo(s.top) > summitReach(s.ele) || !frustum.containsPoint(s.top)) continue;
    ndc.copy(s.top).project(camera);
    const x = box.left + ((ndc.x + 1) / 2) * box.width;
    const y = box.top + ((1 - ndc.y) / 2) * box.height;
    const r = { left: x - 6, right: x + s.name.length * 7 + 46, top: y - 20, bottom: y + 2 };
    if (taken.some((t) => hits(r, t))) continue;
    taken.push(r);
    const slot = summitPool[n++];
    slot.el.innerHTML = `<b>${s.name}</b><span>${s.ele.toLocaleString("de-CH")}</span>`;
    slot.obj.position.copy(s.top);
    slot.obj.visible = true;
  }
  for (; n < summitPool.length; n++) summitPool[n].obj.visible = false;
};

interface Entry {
  spot: Spot;
  peak: PeakObject;
  route: RouteObject;
  label: CSS2DObject;
  el: HTMLDivElement;
}

const entries = new Map<string, Entry>();
const hitTargets: THREE.Object3D[] = [];
for (const spot of SPOTS) {
  const peak = buildPeak(spot);
  const route = buildRoute(spot);
  const el = document.createElement("div");
  el.className = "pin";
  el.innerHTML = `<div class="pin-drop"><span></span></div><div class="pin-name"></div>`;
  const label = anchored(el);
  label.position.copy(peak.top);
  scene.add(peak.group, route.mesh, label);
  hitTargets.push(...peak.hit);
  el.addEventListener("click", (e) => { e.stopPropagation(); select(spot.id); });
  el.addEventListener("mouseenter", () => hover(spot.id));
  el.addEventListener("mouseleave", () => hover(null));
  entries.set(spot.id, { spot, peak, route, label, el });
}

const train = buildTrain();
scene.add(train);

// ---------------------------------------------------------------- state
const state = {
  mode: "ski" as Mode,
  selected: null as string | null,
  hovered: null as string | null,
  date: nextSaturday(),
  time: "07:30",
  maxTime: 210,
  sort: "time" as "time" | "price" | "altitude",
  onlyOpen: false,
  touring: true,
};

/** Pin numbers: rank by travel time within each mode — stable across filters. */
const rank = new Map<string, number>();
for (const mode of ["ski", "hike"] as Mode[]) {
  SPOTS.filter((s) => s.mode === mode)
    .sort((a, b) => a.travelMinutes - b.travelMinutes)
    .forEach((s, i) => rank.set(s.id, i + 1));
}

const tripDate = () => new Date(state.date + "T12:00:00");

const visibleSpots = () => {
  const d = tripDate();
  const list = SPOTS.filter(
    (s) => s.mode === state.mode && s.travelMinutes <= state.maxTime && (!state.onlyOpen || inSeason(s, d)),
  );
  const key = {
    time: (s: Spot) => s.travelMinutes,
    price: (s: Spot) => s.gaDayCost,
    altitude: (s: Spot) => -s.topAltitude,
  }[state.sort];
  return list.sort((a, b) => key(a) - key(b) || a.travelMinutes - b.travelMinutes);
};

const refresh = () => {
  document.body.classList.toggle("ski", state.mode === "ski");
  document.body.classList.toggle("hike", state.mode === "hike");
  els.modes.forEach((b) => b.classList.toggle("active", b.dataset.mode === state.mode));
  els.maxTimeOut.textContent = state.maxTime >= 210 ? "any" : `≤ ${Math.floor(state.maxTime / 60)}h${String(state.maxTime % 60).padStart(2, "0")}`;

  const visible = visibleSpots();
  const visibleIds = new Set(visible.map((s) => s.id));
  if (state.selected && !visibleIds.has(state.selected)) deselect(false);

  for (const e of entries.values()) {
    const show = visibleIds.has(e.spot.id);
    const inMode = e.spot.mode === state.mode;
    e.peak.group.visible = inMode;
    e.route.mesh.visible = show;
    e.label.visible = show;
    const st =
      e.spot.id === state.selected ? "selected"
      : e.spot.id === state.hovered ? "hover"
      : !show || (state.selected && state.selected !== e.spot.id) ? "dim"
      : "idle";
    e.peak.setState(st);
    e.route.setState(st);
    e.el.classList.toggle("selected", st === "selected");
    e.el.classList.toggle("hover", st === "hover");
    e.el.classList.toggle("dim", show && st === "dim");
    e.el.querySelector("span")!.textContent = String(rank.get(e.spot.id));
    e.el.querySelector(".pin-name")!.innerHTML = `${e.spot.name}<em>${fmt(e.spot.travelMinutes)}</em>`;
  }

  renderList(visible, rank, tripDate(), state.selected, { select, hover });
  renderMarquee(visible, select);
};

const fmt = (m: number) => `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`;

// ---------------------------------------------------------------- camera flights
let flight: { from: THREE.Vector3; to: THREE.Vector3; tFrom: THREE.Vector3; tTo: THREE.Vector3; start: number } | null = null;
const flyTo = (target: THREE.Vector3, distance: number) => {
  const dir = camera.position.clone().sub(controls.target).normalize();
  // Keep a pleasant 45-55° look-down angle.
  dir.y = Math.max(dir.y, 0.62);
  dir.normalize();
  flight = {
    from: camera.position.clone(),
    to: target.clone().add(dir.multiplyScalar(distance)),
    tFrom: controls.target.clone(),
    tTo: target.clone(),
    start: performance.now(),
  };
};

// ---------------------------------------------------------------- selection
function select(id: string) {
  const e = entries.get(id);
  if (!e) return;
  if (e.spot.mode !== state.mode) state.mode = e.spot.mode;
  state.selected = id;
  refresh();
  scrollListTo(id);
  const visible = visibleSpots();
  const i = visible.findIndex((s) => s.id === id);
  const t = e.peak.group.position.clone().setY(GROUND_Y + 6);
  flyTo(t, 150);
  renderDetail(e.spot, rank.get(id)!, state.date, state.time, {
    close: () => deselect(true),
    prev: i > 0 ? () => select(visible[i - 1].id) : undefined,
    next: i < visible.length - 1 ? () => select(visible[i + 1].id) : undefined,
  });
  train.visible = true;
  trainT = 0;
  history.replaceState(null, "", `#${id}`);
}

function deselect(fly: boolean) {
  state.selected = null;
  train.visible = false;
  closeDetail();
  history.replaceState(null, "", location.pathname + location.search);
  if (fly) {
    flyTo(HOME_TARGET, HOME_OFFSET.length());
    refresh();
  }
}

function hover(id: string | null) {
  if (state.hovered === id) return;
  state.hovered = id;
  markListHover(id);
  renderer.domElement.style.cursor = id ? "pointer" : "";
  for (const e of entries.values()) {
    const st =
      e.spot.id === state.selected ? "selected"
      : e.spot.id === id ? "hover"
      : state.selected || !e.label.visible ? "dim"
      : "idle";
    e.peak.setState(st);
    e.route.setState(e.route.mesh.visible ? st : "dim");
    e.el.classList.toggle("hover", e.spot.id === id);
  }
}

// ---------------------------------------------------------------- input
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const pick = (ev: PointerEvent) => {
  const r = renderer.domElement.getBoundingClientRect();
  pointer.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObjects(hitTargets.filter((o) => o.parent?.visible), false)[0];
  return (hit?.object.userData.spotId as string | undefined) ?? null;
};

let downAt = { x: 0, y: 0 };
renderer.domElement.addEventListener("pointermove", (ev) => hover(pick(ev)));
renderer.domElement.addEventListener("pointerdown", (ev) => { downAt = { x: ev.clientX, y: ev.clientY }; stopTour(); });
renderer.domElement.addEventListener("pointerup", (ev) => {
  if (Math.hypot(ev.clientX - downAt.x, ev.clientY - downAt.y) > 5) return; // was a drag
  const id = pick(ev);
  if (id) select(id);
});
renderer.domElement.addEventListener("wheel", stopTour, { passive: true });
addEventListener("keydown", (ev) => {
  stopTour();
  if (ev.key === "Escape" && state.selected) deselect(true);
});

els.modes.forEach((b) =>
  b.addEventListener("click", () => {
    stopTour();
    state.mode = b.dataset.mode as Mode;
    deselect(true);
  }),
);
els.date.value = state.date;
els.date.addEventListener("change", () => { state.date = els.date.value || nextSaturday(); onFilter(); });
els.time.addEventListener("change", () => { state.time = els.time.value || "07:30"; onFilter(); });
els.maxTime.addEventListener("input", () => { state.maxTime = Number(els.maxTime.value); refresh(); });
els.sort.addEventListener("change", () => { state.sort = els.sort.value as typeof state.sort; refresh(); });
els.onlyOpen.addEventListener("change", () => { state.onlyOpen = els.onlyOpen.checked; refresh(); });
document.querySelector("#sidebar")!.addEventListener("pointerdown", stopTour);

function onFilter() {
  stopTour();
  refresh();
  if (state.selected) select(state.selected); // re-render detail for the new date/time
}

// ---------------------------------------------------------------- intro tour
// Like a guided preview: hop through the closest spots until the user takes over.
let tourTimer = 0;
function stopTour() {
  if (!state.touring) return;
  state.touring = false;
  clearInterval(tourTimer);
}
const startTour = () => {
  let i = 0;
  const step = () => {
    const list = visibleSpots().slice(0, 5);
    if (!state.touring || !list.length) return;
    hover(list[i % list.length].id);
    i++;
  };
  setTimeout(step, 1200);
  tourTimer = window.setInterval(step, 2600);
};

// ---------------------------------------------------------------- loop
/** Screen space taken by the side panels, so the map centres in what's left. */
const panelInsets = () => {
  const wide = innerWidth > 960;
  return { left: wide ? 370 : 0, right: wide ? (state.selected ? 450 : 110) : 0 };
};
let viewShift = 0;

const resize = () => {
  const w = host.clientWidth;
  const h = host.clientHeight;
  renderer.setSize(w, h);
  labels.setSize(w, h);
  camera.aspect = w / h;
  // Fit Switzerland (~350 × 220 km) into the free area.
  const { left, right } = panelInsets();
  const free = Math.max(320, w - left - Math.min(right, 110) - 40);
  const vHalf = THREE.MathUtils.degToRad(camera.fov / 2);
  const hHalf = Math.atan(Math.tan(vHalf) * camera.aspect);
  const byWidth = (360 / 2) * (w / free) / Math.tan(hHalf);
  const byDepth = (240 / 2) * HOME_DIR.y / Math.tan(vHalf) * (h / Math.max(300, h - 200));
  HOME_OFFSET.copy(HOME_DIR).multiplyScalar(Math.max(byWidth, byDepth));
  applyViewShift();
};
const applyViewShift = () => {
  const w = host.clientWidth;
  const h = host.clientHeight;
  camera.setViewOffset(w, h, -viewShift, 0, w, h);
  camera.updateProjectionMatrix();
};
addEventListener("resize", resize);
resize();

/** Hide pin names that collide with a pin or a higher-priority name. */
const declutter = () => {
  const visible = [...entries.values()].filter((e) => e.label.visible);
  const pins = new Map(visible.map((e) => [e, e.el.querySelector<HTMLElement>(".pin-drop")!.getBoundingClientRect()]));
  const overlaps = (a: DOMRect, b: DOMRect) =>
    !(a.right < b.left - 4 || a.left > b.right + 4 || a.bottom < b.top - 2 || a.top > b.bottom + 2);
  const placed: DOMRect[] = [];
  for (const e of visible.sort((a, b) => prio(a) - prio(b))) {
    const r = e.el.querySelector<HTMLElement>(".pin-name")!.getBoundingClientRect();
    const clash =
      placed.some((p) => overlaps(r, p)) ||
      [...pins].some(([other, p]) => other !== e && prio(other) < prio(e) && overlaps(r, p));
    e.el.classList.toggle("hidden-name", clash);
    if (!clash) placed.push(r);
  }
};
const prio = (e: Entry) =>
  e.spot.id === state.selected ? -2 : e.spot.id === state.hovered ? -1 : rank.get(e.spot.id)!;

let trainT = 0;
let frame = 0;
const clock = new THREE.Clock();
const tick = () => {
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  if (flight) {
    const p = Math.min(1, (performance.now() - flight.start) / 1300);
    const k = 1 - Math.pow(1 - p, 3);
    camera.position.lerpVectors(flight.from, flight.to, k);
    controls.target.lerpVectors(flight.tFrom, flight.tTo, k);
    if (p >= 1) flight = null;
  } else if (state.touring) {
    // Gentle sway while touring: ±3° around the home view.
    const off = HOME_OFFSET.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.sin(t * 0.25) * 0.05);
    camera.position.copy(controls.target).add(off);
  }
  controls.update();

  const { left, right } = panelInsets();
  const shiftTarget = (left - right) / 2;
  if (Math.abs(viewShift - shiftTarget) > 0.5) {
    viewShift = THREE.MathUtils.lerp(viewShift, shiftTarget, 0.12);
    applyViewShift();
  }

  zurich.tick(t);
  for (const e of entries.values()) {
    const g = e.peak.group;
    const target = (g.userData.targetScale as number) ?? 1;
    g.scale.setScalar(THREE.MathUtils.lerp(g.scale.x, target, 0.15));
  }

  if (train.visible && state.selected) {
    const curve = entries.get(state.selected)!.route.curve;
    trainT = (trainT + dt / 4) % 1;
    const p = curve.getPointAt(trainT);
    train.position.copy(p).setY(p.y + 0.9);
    train.lookAt(curve.getPointAt(Math.min(1, trainT + 0.01)).setY(p.y + 0.9));
    train.rotateY(Math.PI / 2);
  }

  renderer.render(scene, camera);
  labels.render(scene, camera);
  if (frame % 6 === 0) declutter();
  if (frame++ % 6 === 3) updateSummitLabels();
  requestAnimationFrame(tick);
};

refresh();
const linked = location.hash.slice(1);
if (entries.has(linked)) {
  stopTour();
  select(linked);
} else {
  startTour();
}
tick();
