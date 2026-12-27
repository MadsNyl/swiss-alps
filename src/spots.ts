import hikeRaw from "./data/hike.json";
import skiRaw from "./data/ski.json";

export type Mode = "ski" | "hike";

export interface Season {
  start: string; // ISO date or "year-round"
  end: string;
  approx: boolean;
}

export interface PriceLine {
  label: string;
  regular: string;
  ga: string;
  note?: string;
}

export interface Spot {
  id: string;
  mode: Mode;
  name: string;
  region: string;
  lat: number;
  lon: number;
  station: string;
  /** Exact stop name for the timetable API, when `station` is descriptive. */
  sbbStation: string;
  travelMinutes: number;
  changes: number;
  route: string;
  season: Season;
  hours: string;
  topAltitude: number;
  baseAltitude?: number;
  highlight: string;
  sources: string[];
  prices: PriceLine[];
  /** Cheapest realistic day cost with GA (CHF) — used for sorting. */
  gaDayCost: number;
  facts: { label: string; value: string }[];
}

/** "−20% 1–17 Dec, up to −50% Jan–Feb" → "up to −50%" */
const maxDiscount = (text: string) => {
  const pcts = [...text.matchAll(/−(\d+)%/g)].map((m) => Number(m[1]));
  return pcts.length ? `up to −${Math.max(...pcts)}%` : "see note";
};

type SkiRaw = (typeof skiRaw)[number];
type HikeRaw = (typeof hikeRaw)[number];

const chf = (n: number) => (n === 0 ? "Free" : `CHF ${Number.isInteger(n) ? n : n.toFixed(2)}`);
const range = (r: { min: number; max: number }) => `CHF ${r.min}–${r.max}`;

const TRAIN_LINE = (s: { station: string }): PriceLine => ({
  label: `Train Zürich HB ⇄ ${s.station}`,
  regular: "Full SBB fare",
  ga: "Free",
  note: "Covered by GA",
});

const FINAL_LEG: Record<string, string> = {
  included: "Access train/lift to the slopes is covered by GA",
  "50%": "Access railway/cable car is 50% off with GA",
  none: "Access lift only covered by the ski pass",
  "n/a": "Lifts start at the station/bus stop",
};

const fromSki = (s: SkiRaw): Spot => ({
  id: `ski-${s.id}`,
  mode: "ski",
  name: s.name,
  region: s.region,
  lat: s.lat,
  lon: s.lon,
  station: s.station,
  sbbStation: s.station,
  travelMinutes: s.travelMinutes,
  changes: s.changes,
  route: s.route,
  season: s.season,
  hours: s.liftHours,
  topAltitude: s.altitude.top,
  baseAltitude: s.altitude.base,
  highlight: s.highlight,
  sources: s.sources,
  gaDayCost: s.skiPassAdultCHF.min,
  prices: [
    TRAIN_LINE(s),
    {
      label: "Ski day pass (adult)",
      regular: range(s.skiPassAdultCHF),
      ga: range(s.skiPassAdultCHF),
      note: s.gaSkiDiscount,
    },
    ...(s.snowNRail
      ? [{
          label: "SBB Snow'n'Rail",
          regular: "—",
          ga: maxDiscount(s.snowNRail),
          note: `${s.snowNRail.replace(/^Snow'n'Rail:?\s*/, "")}. Combined train + pass via SBB; GA holders buy only the ski-pass part`,
        }]
      : []),
  ],
  facts: [
    { label: "Pistes", value: `${s.pistesKm} km` },
    { label: "Altitude", value: `${s.altitude.base}–${s.altitude.top} m` },
    { label: "Final leg", value: FINAL_LEG[s.finalLegGA] ?? s.finalLegGA },
  ],
});

const fromHike = (s: HikeRaw): Spot => ({
  id: `hike-${s.id}`,
  mode: "hike",
  name: s.name,
  region: s.region,
  lat: s.lat,
  lon: s.lon,
  station: s.station,
  sbbStation: ("sbbStation" in s && s.sbbStation) || s.station,
  travelMinutes: s.travelMinutes,
  changes: s.changes,
  route: s.route,
  season: s.season,
  hours: s.hours,
  topAltitude: s.topAltitude,
  highlight: s.highlight,
  sources: s.sources,
  gaDayCost: s.lift.gaPriceCHF,
  prices: [
    TRAIN_LINE(s),
    {
      label: s.lift.name,
      regular: chf(s.lift.adultReturnCHF) + " return",
      ga: chf(s.lift.gaPriceCHF),
      note: s.lift.gaNote,
    },
  ],
  facts: [
    { label: "Classic hike", value: s.hike.name },
    { label: "Distance", value: `${s.hike.km} km · ${s.hike.hours} h · ↑${s.hike.ascentM} m` },
    { label: "Difficulty", value: `${s.hike.difficulty} (SAC scale)` },
    { label: "Summit", value: `${s.topAltitude} m` },
  ],
});

export const SPOTS: Spot[] = [...skiRaw.map(fromSki), ...hikeRaw.map(fromHike)];

export const ZURICH = { lat: 47.3779, lon: 8.5403, name: "Zürich HB" };

/**
 * Is the spot's season running on `date`? Seasons are published for one
 * specific year, so compare month-day only — winter seasons wrap the new year.
 */
export const inSeason = (s: Spot, date: Date): boolean => {
  if (s.season.start === "year-round") return true;
  const md = (iso: string) => iso.slice(5, 10);
  const [a, b, c] = [md(s.season.start), md(s.season.end), md(date.toISOString())];
  return a <= b ? c >= a && c <= b : c >= a || c <= b;
};

export const seasonLabel = (s: Spot) => {
  if (s.season.start === "year-round") return "Year-round";
  const fmt = (iso: string) =>
    new Date(iso + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  return `${fmt(s.season.start)} – ${fmt(s.season.end)}${s.season.approx ? " (approx)" : ""}`;
};

export const formatDuration = (min: number) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h}h${m ? ` ${String(m).padStart(2, "0")}` : ""}` : `${m} min`;
};
